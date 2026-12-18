import Foundation
import UIKit
import AVFoundation
import CoreImage
import WebKit
import Capacitor

/// The recorder's camera in the iPhone app, at the phone's highest frame rate (240 fps on iPhone 8 and newer).
/// WebKit's own camera stops at 60 fps, so in the app the camera runs here and the page keeps its screen:
///  - the picture is a native layer behind the web view, which turns see-through while the camera is on and
///    puts the layer exactly under the page's stage (layout);
///  - every frame is written to one-second MP4 pieces in a ring on disk (the last 20 s are kept);
///  - about 30 times a second a small grey copy of the detection box goes to the page ("frame" event), which
///    finds swings with the same detector as the web camera (src/engine/swingdetect.js);
///  - clip({from, to}) joins the pieces that cover [from, to] into one MP4, without re-encoding, and returns
///    its path; the page reads it with Capacitor.convertFileSrc and keeps it in the Library.
/// Times are seconds on the capture clock (the frames' presentation times), the same in every call and event.
/// JavaScript: window.Capacitor.Plugins.SwingCamera (see src/native/swingcam.js).
@objc(SwingCameraPlugin)
public class SwingCameraPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SwingCameraPlugin"
    public let jsName = "SwingCamera"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "formats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "layout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBox", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mark", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clip", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    private var cam: SwingCamera?
    private var preview: SwingPreviewView?
    private var webLook: (opaque: Bool, bg: UIColor?, scrollBg: UIColor?)?
    private var openCount = 0

    /// The frame rates each picture size can film at with the camera on that side, e.g. q720: [30, 60, 120, 240].
    @objc func formats(_ call: CAPPluginCall) {
        let facing = call.getString("facing") ?? "environment"
        guard let device = SwingCamera.device(facing) else { return call.resolve(["available": false]) }
        call.resolve([
            "available": true,
            "q720": SwingCamera.rates(device, width: 1280, height: 720),
            "q1080": SwingCamera.rates(device, width: 1920, height: 1080),
        ])
    }

    /// Opens the camera: facing ("environment" | "user"), fps (asked for; the phone's nearest below is used),
    /// quality ("720" | "1080"), x, y, w, h (the stage on screen, in CSS pixels). Resolves with what it films:
    /// fps, width and height of the upright picture, quality.
    @objc func start(_ call: CAPPluginCall) {
        let facing = call.getString("facing") ?? "environment"
        let fps = max(1, call.getInt("fps") ?? 240)
        let quality = call.getString("quality") ?? "720"
        let rect = Self.rect(call)
        SwingCamera.askAccess { ok in
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                guard ok else { return call.reject("Lowpoint is not allowed to use the camera.", "denied") }
                self.closeCamera()
                self.openCount += 1
                let mine = self.openCount
                let cam = SwingCamera()
                let view = SwingPreviewView()
                view.previewLayer.videoGravity = .resizeAspectFill
                view.previewLayer.session = cam.session
                view.backgroundColor = .black
                cam.onFrame = { [weak self] t, w, h, gray in
                    let b64 = gray.base64EncodedString()
                    DispatchQueue.main.async { self?.notifyListeners("frame", data: ["t": t, "w": w, "h": h, "g": b64]) }
                }
                self.cam = cam
                self.preview = view
                self.place(view, rect)
                self.clearWeb(true)
                cam.configure(facing: facing, fps: fps, quality: quality) { [weak self] err in
                    guard let self = self, self.openCount == mine, self.cam === cam else { return call.reject("The camera was closed.") }
                    if let err = err { self.closeCamera(); return call.reject(err) }
                    let ui = self.bridge?.webView?.window?.windowScene?.interfaceOrientation ?? .portrait
                    let rotation = SwingCamera.rotation(for: ui)
                    view.turn(ui: ui, cam: cam)
                    cam.run(rotation: rotation) { info in call.resolve(info) }
                }
            }
        }
    }

    /// Moves the picture under the page's stage after the page changed size (x, y, w, h in CSS pixels).
    @objc func layout(_ call: CAPPluginCall) {
        let rect = Self.rect(call)
        DispatchQueue.main.async { [weak self] in
            if let v = self?.preview { self?.place(v, rect) }
            call.resolve()
        }
    }

    /// The detection box, as parts of the upright picture: x, y, w, h from 0 to 1.
    @objc func setBox(_ call: CAPPluginCall) {
        let r = CGRect(x: call.getDouble("x") ?? 0.15, y: call.getDouble("y") ?? 0.11, width: call.getDouble("w") ?? 0.7, height: call.getDouble("h") ?? 0.78)
        DispatchQueue.main.async { [weak self] in
            self?.cam?.setBox(r)
            call.resolve()
        }
    }

    /// Start of a clip filmed with the button: keeps everything from now until the clip is cut. Resolves { t }.
    @objc func mark(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let cam = self?.cam else { return call.reject("The camera is off.") }
            cam.mark { t in call.resolve(["t": t]) }
        }
    }

    /// Cuts a clip: from, to (capture clock seconds). Resolves when it is saved: path, start and end of what it
    /// holds (it starts and ends on whole one-second pieces, so a little before from and after to), fps,
    /// width, height.
    @objc func clip(_ call: CAPPluginCall) {
        guard let from = call.getDouble("from"), let to = call.getDouble("to"), to > from else { return call.reject("from and to are required") }
        DispatchQueue.main.async { [weak self] in
            guard let cam = self?.cam else { return call.reject("The camera is off.") }
            cam.clip(from: from, to: to) { info, err in
                if let info = info { call.resolve(info) } else { call.reject(err ?? "The clip could not be saved.") }
            }
        }
    }

    /// Deletes a clip file once the page has read it.
    @objc func discard(_ call: CAPPluginCall) {
        if let path = call.getString("path") {
            let url = URL(fileURLWithPath: path).standardizedFileURL
            if url.path.hasPrefix(SwingCamera.clipsDir().standardizedFileURL.path + "/") { try? FileManager.default.removeItem(at: url) }
        }
        call.resolve()
    }

    /// A small upright JPEG of the next frame, for the body model. Resolves { data } (a data: URL) or {}.
    @objc func snapshot(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let cam = self?.cam else { return call.resolve() }
            cam.snapshot { url in
                if let url = url { call.resolve(["data": url]) } else { call.resolve() }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.closeCamera()
            call.resolve()
        }
    }

    // MARK: on the main thread

    private func closeCamera() {
        cam?.shutdown()
        cam = nil
        preview?.previewLayer.session = nil
        preview?.removeFromSuperview()
        preview = nil
        clearWeb(false)
    }

    /// The picture goes right under the web view, so the page's stage (see-through) shows it.
    private func place(_ v: UIView, _ rect: CGRect) {
        guard let web = bridge?.webView else { return }
        if let sup = web.superview {
            if v.superview !== sup {
                v.removeFromSuperview()
                sup.insertSubview(v, belowSubview: web)
            }
            v.frame = web.convert(rect, to: sup)
        } else {
            if v.superview !== web {
                v.removeFromSuperview()
                web.insertSubview(v, at: 0)
            }
            v.frame = rect
        }
    }

    private func clearWeb(_ on: Bool) {
        guard let web = bridge?.webView else { return }
        if on {
            if webLook == nil { webLook = (web.isOpaque, web.backgroundColor, web.scrollView.backgroundColor) }
            web.isOpaque = false
            web.backgroundColor = .clear
            web.scrollView.backgroundColor = .clear
        } else if let look = webLook {
            web.isOpaque = look.opaque
            web.backgroundColor = look.bg
            web.scrollView.backgroundColor = look.scrollBg
            webLook = nil
        }
    }

    private static func rect(_ call: CAPPluginCall) -> CGRect {
        CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("w") ?? 0, height: call.getDouble("h") ?? 0)
    }
}

// MARK: - The picture on screen

final class SwingPreviewView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    private var coordinator: AnyObject?

    /// Turns the picture upright for the screen as it is held now.
    func turn(ui: UIInterfaceOrientation, cam: SwingCamera) {
        guard let conn = previewLayer.connection else { return }
        if #available(iOS 17.0, *), let device = cam.device {
            let rc = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: previewLayer)
            coordinator = rc
            let a = rc.videoRotationAngleForHorizonLevelPreview
            if conn.isVideoRotationAngleSupported(a) { conn.videoRotationAngle = a }
        } else if conn.isVideoOrientationSupported {
            switch ui {
            case .landscapeLeft: conn.videoOrientation = .landscapeLeft
            case .landscapeRight: conn.videoOrientation = .landscapeRight
            case .portraitUpsideDown: conn.videoOrientation = .portraitUpsideDown
            default: conn.videoOrientation = .portrait
            }
        }
    }
}

// MARK: - Camera, ring of pieces, clips

final class SwingCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    static let ringSeconds = 20.0
    static let pieceSeconds = 1.0
    static let sampleEvery = 1.0 / 30.0
    static let sampleW = 60
    static let ci = CIContext(options: nil)

    let session = AVCaptureSession()
    private(set) var device: AVCaptureDevice?
    /// Called on the frame queue about 30 times a second: time, width, height, grey bytes of the box.
    var onFrame: ((Double, Int, Int, Data) -> Void)?

    private let sessionQ = DispatchQueue(label: "app.lowpoint.swingcam.session")
    private let q = DispatchQueue(label: "app.lowpoint.swingcam.frames", qos: .userInteractive)
    private let workQ = DispatchQueue(label: "app.lowpoint.swingcam.work", qos: .userInitiated)
    private let output = AVCaptureVideoDataOutput()

    // fixed once the camera runs
    private var fps = 30
    private var quality = "720"
    private var fullRange = true
    private var bufW = 0, bufH = 0
    private var rotation = 90

    // the frame queue's own
    private var running = false
    private var stopped = false
    private var box = CGRect(x: 0.15, y: 0.11, width: 0.7, height: 0.78)
    private var lastSample = -1.0
    private var lastT = 0.0
    private var lastPTS = CMTime.invalid
    private var dir: URL?
    private var serial = 0
    private var pieces: [Piece] = []
    private var cur: Writer?
    private var next: Writer?
    private var preparing = false
    private var cutSoon = false
    private var hold: Double?
    private var jobs: [Job] = []
    private var exporting = 0
    private var snapWaiters: [(String?) -> Void] = []
    private var bitrate = 8_000_000

    final class Piece {
        let url: URL
        let start: Double
        var end: Double
        var done = false
        var ok = false
        var users = 0
        init(url: URL, start: Double) { self.url = url; self.start = start; self.end = start }
    }

    final class Writer {
        let writer: AVAssetWriter
        let input: AVAssetWriterInput
        let url: URL
        var piece: Piece?
        var frames = 0
        init(writer: AVAssetWriter, input: AVAssetWriterInput, url: URL) { self.writer = writer; self.input = input; self.url = url }
    }

    struct Job {
        let from: Double
        let to: Double
        let done: ([String: Any]?, String?) -> Void
    }

    // MARK: devices and modes

    static func device(_ facing: String) -> AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: facing == "user" ? .front : .back)
    }

    static func askAccess(_ done: @escaping (Bool) -> Void) {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: done(true)
        case .notDetermined: AVCaptureDevice.requestAccess(for: .video) { done($0) }
        default: done(false)
        }
    }

    private static let standard = [240, 120, 60, 30]

    private static func isYUV(_ f: AVCaptureDevice.Format) -> Bool {
        let sub = CMFormatDescriptionGetMediaSubType(f.formatDescription)
        return sub == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange || sub == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
    }

    private static func supports(_ f: AVCaptureDevice.Format, _ rate: Int) -> Bool {
        f.videoSupportedFrameRateRanges.contains { Double(rate) >= $0.minFrameRate - 0.01 && Double(rate) <= $0.maxFrameRate + 0.01 }
    }

    private static func sized(_ f: AVCaptureDevice.Format, _ w: Int32, _ h: Int32) -> Bool {
        let d = CMVideoFormatDescriptionGetDimensions(f.formatDescription)
        return d.width == w && d.height == h
    }

    /// The usual frame rates the camera can film at this size, slowest first.
    static func rates(_ device: AVCaptureDevice, width: Int32, height: Int32) -> [Int] {
        let fs = device.formats.filter { isYUV($0) && sized($0, width, height) }
        return standard.filter { r in fs.contains { supports($0, r) } }.sorted()
    }

    /// The mode to film in: the frame rate asked for (or the nearest below it) at the size asked for. When that
    /// size cannot reach the rate and the other size can, the rate wins: it is what shows the club.
    private static func pick(_ device: AVCaptureDevice, fps want: Int, quality: String) -> (format: AVCaptureDevice.Format, fps: Int, quality: String)? {
        let sizes: [(String, Int32, Int32)] = quality == "1080" ? [("1080", 1920, 1080), ("720", 1280, 720)] : [("720", 1280, 720), ("1080", 1920, 1080)]
        var best: (format: AVCaptureDevice.Format, fps: Int, quality: String)?
        for (name, w, h) in sizes {
            let fs = device.formats.filter { isYUV($0) && sized($0, w, h) }
            guard let rate = standard.first(where: { r in r <= want && fs.contains { supports($0, r) } }) else { continue }
            let full = fs.filter { supports($0, rate) && CMFormatDescriptionGetMediaSubType($0.formatDescription) == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange }
            guard let f = (full.isEmpty ? fs.filter { supports($0, rate) } : full).first else { continue }
            if best == nil || rate > best!.fps { best = (f, rate, name) }
        }
        if best == nil, let any = device.formats.first(where: { isYUV($0) }) {
            let top = Int(any.videoSupportedFrameRateRanges.map { $0.maxFrameRate }.max() ?? 30)
            best = (any, max(1, min(top, want)), quality)
        }
        return best
    }

    /// Degrees to turn the camera's pictures clockwise so they stand upright on a screen held this way.
    static func rotation(for ui: UIInterfaceOrientation) -> Int {
        switch ui {
        case .landscapeRight: return 0
        case .landscapeLeft: return 180
        case .portraitUpsideDown: return 270
        default: return 90
        }
    }

    // MARK: start and stop

    /// Sets the camera up for the mode (on its own queue); done is called on the main thread with an error or nil.
    func configure(facing: String, fps want: Int, quality wantQ: String, done: @escaping (String?) -> Void) {
        sessionQ.async {
            let err = self.setUp(facing: facing, fps: want, quality: wantQ)
            DispatchQueue.main.async { done(err) }
        }
    }

    private func setUp(facing: String, fps want: Int, quality wantQ: String) -> String? {
        guard let device = Self.device(facing) else { return "This phone has no camera on that side." }
        guard let mode = Self.pick(device, fps: want, quality: wantQ) else { return "The camera has no video mode to film with." }
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        if session.canSetSessionPreset(.inputPriority) { session.sessionPreset = .inputPriority }
        guard let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else { return "The camera could not be opened." }
        session.addInput(input)
        let sub = CMFormatDescriptionGetMediaSubType(mode.format.formatDescription)
        fullRange = sub == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: fullRange ? kCVPixelFormatType_420YpCbCr8BiPlanarFullRange : kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
        // every frame goes into the clip: the work per frame is kept small instead
        output.alwaysDiscardsLateVideoFrames = false
        output.setSampleBufferDelegate(self, queue: q)
        guard session.canAddOutput(output) else { return "The camera could not be opened." }
        session.addOutput(output)
        if let conn = output.connection(with: .video), conn.isVideoStabilizationSupported { conn.preferredVideoStabilizationMode = .off }
        do {
            try device.lockForConfiguration()
            device.activeFormat = mode.format
            let d = CMTime(value: 1, timescale: CMTimeScale(mode.fps))
            device.activeVideoMinFrameDuration = d
            device.activeVideoMaxFrameDuration = d
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
            device.unlockForConfiguration()
        } catch {
            return "The camera could not be set to \(mode.fps) fps."
        }
        let dims = CMVideoFormatDescriptionGetDimensions(mode.format.formatDescription)
        self.device = device
        fps = mode.fps
        quality = mode.quality
        bufW = Int(dims.width)
        bufH = Int(dims.height)
        // about 0.07 bits a pixel at 120 fps and up (little changes from one frame to the next), more below
        let pixels = Double(bufW * bufH * fps)
        bitrate = Int(max(6_000_000, min(60_000_000, pixels * (fps >= 120 ? 0.07 : 0.12))))
        return nil
    }

    /// Starts filming; done is called on the main thread with what is filmed.
    func run(rotation: Int, done: @escaping ([String: Any]) -> Void) {
        q.async {
            self.rotation = rotation
            self.stopped = false
            self.running = true
            Self.purgeClips()
            let d = FileManager.default.temporaryDirectory.appendingPathComponent("swingcam/ring-\(UUID().uuidString)", isDirectory: true)
            try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
            self.dir = d
            self.prepareNext()
            let upright = rotation == 90 || rotation == 270
            let info: [String: Any] = [
                "fps": self.fps, "quality": self.quality,
                "width": upright ? self.bufH : self.bufW, "height": upright ? self.bufW : self.bufH,
            ]
            self.sessionQ.async {
                self.session.startRunning()
                // the frame rate can fall back to the mode's default when the session starts: set it again
                if let device = self.device {
                    do {
                        try device.lockForConfiguration()
                        let fd = CMTime(value: 1, timescale: CMTimeScale(self.fps))
                        device.activeVideoMinFrameDuration = fd
                        device.activeVideoMaxFrameDuration = fd
                        device.unlockForConfiguration()
                    } catch {}
                }
                DispatchQueue.main.async { done(info) }
            }
        }
    }

    /// Stops the camera. A clip already asked for is still cut and saved; the ring is deleted after it.
    func shutdown() {
        q.async {
            guard !self.stopped else { return }
            self.stopped = true
            self.running = false
            if let c = self.cur {
                let end = self.lastPTS.isValid ? CMTimeAdd(self.lastPTS, CMTime(value: 1, timescale: CMTimeScale(max(1, self.fps)))) : CMTime.zero
                self.close(c, at: end)
                self.cur = nil
            }
            self.next?.writer.cancelWriting()
            self.next = nil
            self.snapWaiters.forEach { $0(nil) }
            self.snapWaiters = []
            self.sessionQ.async { if self.session.isRunning { self.session.stopRunning() } }
            self.runReady()
            self.tidy()
        }
    }

    // MARK: calls from the page

    func setBox(_ r: CGRect) {
        q.async {
            let x = min(max(r.minX, 0), 1), y = min(max(r.minY, 0), 1)
            self.box = CGRect(x: x, y: y, width: min(max(r.width, 0.01), 1 - x), height: min(max(r.height, 0.01), 1 - y))
        }
    }

    func mark(_ done: @escaping (Double) -> Void) {
        q.async {
            self.hold = self.lastT
            done(self.lastT)
        }
    }

    func clip(from: Double, to: Double, done: @escaping ([String: Any]?, String?) -> Void) {
        q.async {
            self.jobs.append(Job(from: from, to: to, done: done))
            if let h = self.hold, from <= h + 1 { self.hold = nil }
            if let c = self.cur?.piece, c.start < to, self.lastT >= to { self.cutSoon = true }
            self.runReady()
        }
    }

    func snapshot(_ done: @escaping (String?) -> Void) {
        q.async {
            if !self.running { return done(nil) }
            self.snapWaiters.append(done)
        }
    }

    // MARK: frames (frame queue)

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard running, !stopped, let pb = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        let t = pts.seconds
        lastPTS = pts
        lastT = t
        write(sampleBuffer, pts: pts, t: t)
        if t - lastSample >= Self.sampleEvery - 0.002 {
            lastSample = t
            sample(pb, t: t)
            if !snapWaiters.isEmpty { snap(pb) }
        }
    }

    private func write(_ sb: CMSampleBuffer, pts: CMTime, t: Double) {
        if !jobs.isEmpty, let c = cur?.piece, jobs.contains(where: { c.start < $0.to && t >= $0.to }) { cutSoon = true }
        let due = cur == nil || cutSoon || t - (cur?.piece?.start ?? t) >= Self.pieceSeconds
        if due, let n = next {
            if let c = cur { close(c, at: pts) }
            n.writer.startSession(atSourceTime: pts)
            let p = Piece(url: n.url, start: t)
            n.piece = p
            pieces.append(p)
            cur = n
            next = nil
            cutSoon = false
            prepareNext()
        }
        guard let c = cur else { return prepareNext() }
        if c.input.isReadyForMoreMediaData, c.input.append(sb) {
            c.frames += 1
            c.piece?.end = t + 1 / Double(max(1, fps))
        }
    }

    /// The next piece's writer is made off the frame queue (starting one takes longer than a frame at 240 fps).
    private func prepareNext() {
        guard next == nil, !preparing, !stopped, let dir = dir, bufW > 0 else { return }
        preparing = true
        serial += 1
        let url = dir.appendingPathComponent(String(format: "p%06d.mp4", serial))
        let w = bufW, h = bufH, fps = self.fps, br = bitrate, rot = rotation
        workQ.async {
            let made = Self.makeWriter(url: url, width: w, height: h, fps: fps, bitrate: br, rotation: rot)
            self.q.async {
                self.preparing = false
                if self.stopped { made?.writer.cancelWriting(); return }
                self.next = made
            }
        }
    }

    private static func makeWriter(url: URL, width: Int, height: Int, fps: Int, bitrate: Int, rotation: Int) -> Writer? {
        try? FileManager.default.removeItem(at: url)
        guard let writer = try? AVAssetWriter(outputURL: url, fileType: .mp4) else { return nil }
        let compression: [String: Any] = [
            AVVideoAverageBitRateKey: bitrate,
            AVVideoExpectedSourceFrameRateKey: fps,
            AVVideoMaxKeyFrameIntervalKey: max(1, fps / 2),
            AVVideoAllowFrameReorderingKey: false,
            AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        ]
        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: compression,
        ]
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        input.expectsMediaDataInRealTime = true
        input.transform = CGAffineTransform(rotationAngle: CGFloat(rotation) * .pi / 180)
        guard writer.canAdd(input) else { return nil }
        writer.add(input)
        guard writer.startWriting() else { return nil }
        return Writer(writer: writer, input: input, url: url)
    }

    private func close(_ w: Writer, at end: CMTime) {
        guard let piece = w.piece else { w.writer.cancelWriting(); return }
        if w.frames == 0 || w.writer.status != .writing {
            w.writer.cancelWriting()
            piece.done = true
            piece.ok = false
            runReady()
            return
        }
        w.input.markAsFinished()
        w.writer.endSession(atSourceTime: end)
        piece.end = end.seconds
        w.writer.finishWriting {
            let ok = w.writer.status == .completed
            self.q.async {
                piece.done = true
                piece.ok = ok
                self.runReady()
                self.tidy()
            }
        }
    }

    /// The grey copy of the detection box: sampleW cells across, each the mean of 3 x 3 points.
    private func sample(_ pb: CVPixelBuffer, t: Double) {
        guard let onFrame = onFrame else { return }
        CVPixelBufferLockBaseAddress(pb, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
        let planar = CVPixelBufferIsPlanar(pb)
        guard let raw = planar ? CVPixelBufferGetBaseAddressOfPlane(pb, 0) : CVPixelBufferGetBaseAddress(pb) else { return }
        let bpr = planar ? CVPixelBufferGetBytesPerRowOfPlane(pb, 0) : CVPixelBufferGetBytesPerRow(pb)
        let bw = planar ? CVPixelBufferGetWidthOfPlane(pb, 0) : CVPixelBufferGetWidth(pb)
        let bh = planar ? CVPixelBufferGetHeightOfPlane(pb, 0) : CVPixelBufferGetHeight(pb)
        let upright = rotation == 90 || rotation == 270
        let pw = Double(upright ? bh : bw), ph = Double(upright ? bw : bh)
        let x0 = Double(box.minX) * pw, y0 = Double(box.minY) * ph
        let boxW = Double(box.width) * pw, boxH = Double(box.height) * ph
        guard boxW >= 8, boxH >= 8 else { return }
        let W = Self.sampleW
        let H = max(8, Int((Double(W) * boxH / boxW).rounded()))
        let src = raw.assumingMemoryBound(to: UInt8.self)
        let n = 3
        let rot = rotation, full = fullRange
        var gray = [UInt8](repeating: 0, count: W * H)
        for j in 0..<H {
            for i in 0..<W {
                var sum = 0
                for b in 0..<n {
                    let py = y0 + (Double(j) + (Double(b) + 0.5) / Double(n)) * boxH / Double(H)
                    for a in 0..<n {
                        let px = x0 + (Double(i) + (Double(a) + 0.5) / Double(n)) * boxW / Double(W)
                        var sx: Int, sy: Int
                        switch rot {
                        case 90: sx = Int(py); sy = bh - 1 - Int(px)
                        case 180: sx = bw - 1 - Int(px); sy = bh - 1 - Int(py)
                        case 270: sx = bw - 1 - Int(py); sy = Int(px)
                        default: sx = Int(px); sy = Int(py)
                        }
                        sx = min(max(sx, 0), bw - 1)
                        sy = min(max(sy, 0), bh - 1)
                        sum += Int(src[sy * bpr + sx])
                    }
                }
                var v = sum / (n * n)
                if !full { v = min(255, max(0, (v - 16) * 255 / 219)) }
                gray[j * W + i] = UInt8(v)
            }
        }
        onFrame(t, W, H, Data(gray))
    }

    private func snap(_ pb: CVPixelBuffer) {
        let waiters = snapWaiters
        snapWaiters = []
        let orient: CGImagePropertyOrientation
        switch rotation {
        case 90: orient = .right
        case 180: orient = .down
        case 270: orient = .left
        default: orient = .up
        }
        let upright = CIImage(cvPixelBuffer: pb).oriented(orient)
        let k = 360.0 / max(upright.extent.width, upright.extent.height)
        let img = upright.transformed(by: CGAffineTransform(scaleX: k, y: k))
        workQ.async {
            var url: String?
            if let cg = Self.ci.createCGImage(img, from: img.extent), let jpg = UIImage(cgImage: cg).jpegData(compressionQuality: 0.7) {
                url = "data:image/jpeg;base64," + jpg.base64EncodedString()
            }
            waiters.forEach { $0(url) }
        }
    }

    // MARK: clips (frame queue)

    /// Cuts every clip whose pieces are all on disk.
    private func runReady() {
        var waiting: [Job] = []
        for job in jobs {
            // a piece it needs is still being written (the open one is cut at the next frame once to has passed)
            let open = pieces.contains { !$0.done && $0.start < job.to }
            if open {
                waiting.append(job)
                continue
            }
            let parts = pieces.filter { $0.done && $0.ok && $0.end > job.from && $0.start < job.to }
            export(parts, job)
        }
        jobs = waiting
    }

    private func export(_ parts: [Piece], _ job: Job) {
        guard let first = parts.first, let last = parts.last else { return job.done(nil, "Nothing was filmed then.") }
        parts.forEach { $0.users += 1 }
        exporting += 1
        let out = Self.clipsDir().appendingPathComponent("swing-\(Int(Date().timeIntervalSince1970 * 1000))-\(serial).mp4")
        let info: [String: Any] = [
            "path": out.path, "start": first.start, "end": last.end, "fps": fps,
            "width": (rotation == 90 || rotation == 270) ? bufH : bufW, "height": (rotation == 90 || rotation == 270) ? bufW : bufH,
        ]
        let urls = parts.map { $0.url }
        workQ.async {
            Self.join(urls, to: out) { err in
                self.q.async {
                    parts.forEach { $0.users -= 1 }
                    self.exporting -= 1
                    if let err = err { job.done(nil, err) } else { job.done(info, nil) }
                    self.tidy()
                }
            }
        }
    }

    /// One MP4 from the pieces, as they are (no new encoding, so every frame and its time is kept).
    private static func join(_ urls: [URL], to out: URL, done: @escaping (String?) -> Void) {
        let comp = AVMutableComposition()
        guard let track = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { return done("The clip could not be put together.") }
        var at = CMTime.zero
        var turn = CGAffineTransform.identity
        for url in urls {
            let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
            guard let src = asset.tracks(withMediaType: .video).first else { continue }
            let range = src.timeRange
            guard range.duration > .zero else { continue }
            do { try track.insertTimeRange(range, of: src, at: at) } catch { continue }
            at = CMTimeAdd(at, range.duration)
            turn = src.preferredTransform
        }
        guard at > .zero else { return done("The clip could not be put together.") }
        track.preferredTransform = turn
        guard let ex = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetPassthrough) else { return done("The clip could not be saved.") }
        try? FileManager.default.removeItem(at: out)
        ex.outputURL = out
        ex.outputFileType = .mp4
        ex.shouldOptimizeForNetworkUse = true
        ex.exportAsynchronously {
            if ex.status == .completed { done(nil) } else { done(ex.error?.localizedDescription ?? "The clip could not be saved.") }
        }
    }

    /// Deletes pieces older than the ring that no clip still needs; the whole ring once the camera is off.
    private func tidy() {
        var keepFrom = lastT - Self.ringSeconds
        if let h = hold { keepFrom = min(keepFrom, h - 1) }
        for j in jobs { keepFrom = min(keepFrom, j.from - 1) }
        pieces.removeAll { p in
            guard p.done, p.users == 0, stopped ? jobs.isEmpty : (p.end < keepFrom || !p.ok) else { return false }
            try? FileManager.default.removeItem(at: p.url)
            return true
        }
        if stopped, pieces.isEmpty, jobs.isEmpty, exporting == 0, let d = dir {
            try? FileManager.default.removeItem(at: d)
            dir = nil
        }
    }

    static func clipsDir() -> URL {
        let d = FileManager.default.temporaryDirectory.appendingPathComponent("swingcam/clips", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    /// Clips the page never read back (the app was closed while saving) and rings left by a crash.
    static func purgeClips() {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("swingcam", isDirectory: true)
        let old = Date().addingTimeInterval(-15 * 60)
        for sub in ["clips"] {
            let d = root.appendingPathComponent(sub, isDirectory: true)
            for f in (try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] {
                let when = (try? f.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
                if when < old { try? fm.removeItem(at: f) }
            }
        }
        for f in (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: [.contentModificationDateKey])) ?? [] where f.lastPathComponent.hasPrefix("ring-") {
            let when = (try? f.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
            if when < old { try? fm.removeItem(at: f) }
        }
    }
}
