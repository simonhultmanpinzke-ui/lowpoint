import Foundation
import CoreBluetooth
import Network
import Capacitor

/// The line to a launch monitor: Bluetooth or Wi-Fi, one at a time. It carries bytes and knows nothing of what they mean;
/// that is the page's side (src/monitors, one reader for each brand).
///  - scan({names}) looks for Bluetooth devices whose name begins with one of names: a "found" event {id, name, rssi} for each,
///    until stopScan(). One that iOS is already connected to (through its maker's app) no longer calls out, so those with one of
///    `services` are named too;
///  - open({id, service, listen}) connects to one of them, switches on its messages and resolves when it can be spoken to;
///  - open({host, port}) or open({bonjour}) does the same over the local network;
///  - send({ch, hex}) writes; what arrives comes as "data" {ch, hex}; "gone" {why} when the line is lost.
/// Errors have a code: "denied" (not allowed), "off" (Bluetooth is off), "missing" (not there), "timeout".
/// JavaScript: window.Capacitor.Plugins.MonitorLink (see src/native/link.js).
@objc(MonitorLinkPlugin)
public class MonitorLinkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MonitorLinkPlugin"
    public let jsName = "MonitorLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopScan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
    ]

    private lazy var radio = BluetoothLine()
    private var net: NetworkLine?
    /// Counts the lines opened: an answer that belongs to an earlier one is not passed on.
    private var turn = 0

    private func fail(_ call: CAPPluginCall, _ e: LineError) { call.reject(e.words, e.rawValue) }

    @objc func scan(_ call: CAPPluginCall) {
        let names = (call.getArray("names") as? [String]) ?? []
        let services = ((call.getArray("services") as? [String]) ?? []).map { CBUUID(string: $0) }
        DispatchQueue.main.async {
            self.radio.scan(names: names, services: services, found: { [weak self] id, name, rssi in
                self?.notifyListeners("found", data: ["id": id, "name": name, "rssi": rssi])
            }, started: { e in
                if let e = e { self.fail(call, e) } else { call.resolve() }
            })
        }
    }

    @objc func stopScan(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.radio.stopScan(); call.resolve() }
    }

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.shut()
            self.turn += 1
            let mine = self.turn
            let data: (String, Data) -> Void = { [weak self] ch, d in
                guard let self = self, self.turn == mine else { return }
                self.notifyListeners("data", data: ["ch": ch, "hex": d.map { String(format: "%02x", $0) }.joined()])
            }
            let gone: (String) -> Void = { [weak self] why in
                guard let self = self, self.turn == mine else { return }
                self.notifyListeners("gone", data: ["why": why])
            }
            let ready: (LineError?) -> Void = { e in
                if let e = e { self.fail(call, e) } else { call.resolve() }
            }
            if let id = call.getString("id"), let uuid = UUID(uuidString: id), let service = call.getString("service") {
                let listen = ((call.getArray("listen") as? [String]) ?? []).map { CBUUID(string: $0) }
                self.radio.open(id: uuid, service: CBUUID(string: service), listen: listen, data: data, gone: gone, ready: ready)
            } else if let type = call.getString("bonjour") {
                let line = NetworkLine(data: data, gone: gone, ready: ready)
                self.net = line
                line.find(type)
            } else if let host = call.getString("host"), let port = NWEndpoint.Port(rawValue: UInt16(clamping: call.getInt("port") ?? 0)) {
                let line = NetworkLine(data: data, gone: gone, ready: ready)
                self.net = line
                line.connect(.hostPort(host: NWEndpoint.Host(host), port: port))
            } else {
                self.fail(call, .missing)
            }
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        let ch = call.getString("ch") ?? ""
        guard let d = Data(hex: call.getString("hex") ?? "") else { return call.reject("Not hex.") }
        DispatchQueue.main.async {
            if let net = self.net { net.send(d) } else { self.radio.send(d, to: ch) }
            call.resolve()
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.turn += 1; self.shut(); call.resolve() }
    }

    private func shut() {
        net?.close()
        net = nil
        radio.close()
    }
}

enum LineError: String {
    case denied, off, missing, timeout
    var words: String {
        switch self {
        case .denied: return "Lowpoint is not allowed to use Bluetooth."
        case .off: return "Bluetooth is off."
        case .missing: return "The launch monitor was not found."
        case .timeout: return "The launch monitor did not answer."
        }
    }
}

private extension Data {
    init?(hex: String) {
        let c = Array(hex.utf8)
        guard c.count % 2 == 0 else { return nil }
        var out = Data(capacity: c.count / 2)
        for i in stride(from: 0, to: c.count, by: 2) {
            guard let hi = Character(UnicodeScalar(c[i])).hexDigitValue, let lo = Character(UnicodeScalar(c[i + 1])).hexDigitValue else { return nil }
            out.append(UInt8(hi << 4 | lo))
        }
        self = out
    }
}

/// Bluetooth. Everything runs on the main queue.
private final class BluetoothLine: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private var central: CBCentralManager?
    private var waiting: [(LineError?) -> Void] = []
    private var seen: [UUID: CBPeripheral] = [:]
    private var names: [String] = []
    private var found: ((String, String, Int) -> Void)?

    private var device: CBPeripheral?
    private var service: CBUUID?
    private var listen: [CBUUID] = []
    private var chars: [CBUUID: CBCharacteristic] = [:]
    private var on: Set<CBUUID> = []
    private var data: ((String, Data) -> Void)?
    private var gone: ((String) -> Void)?
    private var ready: ((LineError?) -> Void)?
    private var timer: DispatchWorkItem?

    /// Calls back when Bluetooth is on, or with what stands in the way. The first time, iOS asks the user here.
    private func whenOn(_ then: @escaping (LineError?) -> Void) {
        if central == nil { central = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey: false]) }
        waiting.append(then)
        settle()
    }

    private func settle() {
        guard let state = central?.state else { return }
        let e: LineError?
        switch state {
        case .poweredOn: e = nil
        case .unauthorized: e = .denied
        case .poweredOff, .unsupported: e = .off
        default: return // (still starting, or the user is being asked)
        }
        let list = waiting
        waiting = []
        list.forEach { $0(e) }
    }

    func scan(names: [String], services: [CBUUID], found: @escaping (String, String, Int) -> Void, started: @escaping (LineError?) -> Void) {
        whenOn { [weak self] e in
            guard let self = self, let central = self.central else { return }
            if let e = e { return started(e) }
            self.names = names
            self.found = found
            if !services.isEmpty { central.retrieveConnectedPeripherals(withServices: services).forEach { self.saw($0, $0.name, 0) } }
            central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
            started(nil)
        }
    }

    func stopScan() {
        found = nil
        if central?.state == .poweredOn { central?.stopScan() }
    }

    private func saw(_ p: CBPeripheral, _ name: String?, _ rssi: Int) {
        guard let name = name, names.contains(where: { name.lowercased().hasPrefix($0.lowercased()) }) else { return }
        seen[p.identifier] = p
        found?(p.identifier.uuidString, name, rssi)
    }

    func open(id: UUID, service: CBUUID, listen: [CBUUID], data: @escaping (String, Data) -> Void, gone: @escaping (String) -> Void, ready: @escaping (LineError?) -> Void) {
        self.ready = ready
        whenOn { [weak self] e in
            guard let self = self, let central = self.central, self.ready != nil else { return }
            if let e = e { return self.finish(e) }
            guard let p = self.seen[id] ?? central.retrievePeripherals(withIdentifiers: [id]).first else { return self.finish(.missing) }
            self.device = p
            self.service = service
            self.listen = listen
            self.data = data
            self.gone = gone
            p.delegate = self
            central.connect(p)
            // (the first time, iOS asks whether to pair: that takes the user a while)
            let t = DispatchWorkItem { [weak self] in self?.finish(.timeout) }
            self.timer = t
            DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: t)
        }
    }

    /// Answers open(), once.
    private func finish(_ e: LineError?) {
        timer?.cancel()
        timer = nil
        let r = ready
        ready = nil
        if e != nil { close() }
        r?(e)
    }

    func send(_ d: Data, to ch: String) {
        guard let p = device, let c = chars.first(where: { $0.key == CBUUID(string: ch) })?.value else { return }
        p.writeValue(d, for: c, type: c.properties.contains(.write) ? .withResponse : .withoutResponse)
    }

    func close() {
        timer?.cancel()
        timer = nil
        let waitingFor = ready
        ready = nil
        let p = device
        device = nil
        data = nil
        gone = nil
        chars = [:]
        on = []
        if let p = p, central?.state == .poweredOn { central?.cancelPeripheralConnection(p) }
        waitingFor?(.missing)
    }

    private func lost(_ why: String) {
        if ready != nil { return finish(.missing) }
        let g = gone
        close()
        g?(why)
    }

    // MARK: what the phone tells us

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        settle()
        if central.state == .poweredOff, device != nil { lost("off") }
    }

    func centralManager(_ central: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any], rssi: NSNumber) {
        saw(p, (ad[CBAdvertisementDataLocalNameKey] as? String) ?? p.name, rssi.intValue)
    }

    func centralManager(_ central: CBCentralManager, didConnect p: CBPeripheral) {
        guard p === device, let service = service else { return }
        p.discoverServices([service])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if p === device { lost("refused") }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if p === device { lost("lost") }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard p === device else { return }
        guard let s = p.services?.first(where: { $0.uuid == service }) else { return finish(.missing) }
        p.discoverCharacteristics(nil, for: s)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        guard p === device else { return }
        for c in s.characteristics ?? [] { chars[c.uuid] = c }
        // (one of the channels may be missing on an older version: those that are there will do)
        listen = listen.filter { chars[$0] != nil }
        if listen.isEmpty { return finish(.missing) }
        for id in listen { if let c = chars[id] { p.setNotifyValue(true, for: c) } }
    }

    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard p === device else { return }
        if error != nil { return finish(.missing) }
        if c.isNotifying { on.insert(c.uuid) }
        if ready != nil, listen.allSatisfy({ on.contains($0) }) { finish(nil) }
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard p === device, error == nil, let v = c.value else { return }
        data?(c.uuid.uuidString.lowercased(), v)
    }
}

/// The local network. Everything runs on the main queue.
private final class NetworkLine {
    private let data: (String, Data) -> Void
    private let gone: (String) -> Void
    private var ready: ((LineError?) -> Void)?
    private var browser: NWBrowser?
    private var line: NWConnection?
    private var timer: DispatchWorkItem?

    init(data: @escaping (String, Data) -> Void, gone: @escaping (String) -> Void, ready: @escaping (LineError?) -> Void) {
        self.data = data
        self.gone = gone
        self.ready = ready
        let t = DispatchWorkItem { [weak self] in self?.finish(.timeout) }
        timer = t
        DispatchQueue.main.asyncAfter(deadline: .now() + 12, execute: t)
    }

    /// The first device on the network that offers this service.
    func find(_ type: String) {
        let b = NWBrowser(for: .bonjour(type: type, domain: nil), using: .tcp)
        browser = b
        b.browseResultsChangedHandler = { [weak self] results, _ in
            guard let self = self, self.line == nil, let first = results.first else { return }
            self.connect(first.endpoint)
        }
        b.start(queue: .main)
    }

    func connect(_ to: NWEndpoint) {
        browser?.cancel()
        browser = nil
        let how = NWParameters.tcp
        // (a launch monitor's own Wi-Fi has no internet: the phone must not go looking for it over the mobile network)
        how.requiredInterfaceType = .wifi
        let c = NWConnection(to: to, using: how)
        line = c
        c.stateUpdateHandler = { [weak self] state in
            guard let self = self, self.line === c else { return }
            switch state {
            case .ready: self.finish(nil); self.read(c)
            case .failed: self.lost()
            default: break // (.waiting: the network may still come, the timer decides)
            }
        }
        c.start(queue: .main)
    }

    private func read(_ c: NWConnection) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] d, _, done, error in
            guard let self = self, self.line === c else { return }
            if let d = d, !d.isEmpty { self.data("", d) }
            if done || error != nil { self.lost() } else { self.read(c) }
        }
    }

    func send(_ d: Data) {
        line?.send(content: d, completion: .contentProcessed { _ in })
    }

    private func lost() {
        if ready != nil { return finish(.missing) }
        close()
        gone("lost")
    }

    private func finish(_ e: LineError?) {
        timer?.cancel()
        timer = nil
        let r = ready
        ready = nil
        if e != nil { close() }
        r?(e)
    }

    func close() {
        timer?.cancel()
        timer = nil
        browser?.cancel()
        browser = nil
        let c = line
        line = nil
        c?.cancel()
        let r = ready
        ready = nil
        r?(.missing)
    }
}
