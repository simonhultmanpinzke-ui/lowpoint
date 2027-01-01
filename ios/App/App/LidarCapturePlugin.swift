import Foundation
import UIKit
import ARKit
import AVFoundation
import Accelerate
import Capacitor

/// LiDAR recorder, for iPhone 12 Pro and newer Pro models.
/// Films the swing through ARKit and saves the LiDAR depth map and its confidence for every second camera frame,
/// next to the video. The analysis puts the 3D golfer right with it (src/engine/lidar.js).
/// JavaScript: window.Capacitor.Plugins.LidarCapture (see src/native/lidar.js).
/// Reader on the analysis side: tools/lidar/read.mjs.
///
/// Each take is a folder in Documents/lidar/<take>/:
///   video.mp4  H.264, the camera frames as captured (sensor orientation, with a rotation flag for display)
///   depth.lpd  header "LPLD", u32 version (1), u32 imageWidth, u32 imageHeight, then one record per camera frame:
///              f64 t (seconds, same clock as the video), u8 flags (1 = frame went into the video, 2 = has depth),
///              u8 0, u16 depthWidth, u16 depthHeight, u16 0, u32 payloadBytes,
///              f32[9] camera intrinsics (column-major, for imageWidth x imageHeight),
///              f32[16] camera transform (column-major),
///              payload: DEFLATE (Apple's zlib) of f16[w*h] depth in metres then u8[w*h] confidence
///              (0 low, 1 medium, 2 high), row-major in sensor orientation. All little-endian.
///   meta.json  device, frame rate, orientation, counts.
@objc(LidarCapturePlugin)
public class LidarCapturePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LidarCapturePlugin"
    public let jsName = "LidarCapture"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "record", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": LidarTakeWriter.supported])
    }

    @objc func record(_ call: CAPPluginCall) {
        guard LidarTakeWriter.supported else { return call.reject("This device has no LiDAR scanner.") }
        DispatchQueue.main.async { [weak self] in
            guard let presenter = self?.bridge?.viewController else { return call.reject("Nothing to show the recorder on.") }
            let vc = LidarRecorderViewController()
            vc.modalPresentationStyle = .fullScreen
            vc.single = call.getBool("single") ?? false
            vc.onFinish = { take in call.resolve(take ?? ["cancelled": true]) }
            presenter.present(vc, animated: true)
        }
    }

    /// Zips a saved take and opens the share sheet, so the files can be sent for checking.
    @objc func share(_ call: CAPPluginCall) {
        guard let folder = call.getString("folder"), let root = try? LidarTakeWriter.takesRoot() else { return call.reject("folder is required") }
        let dir = URL(fileURLWithPath: folder).standardizedFileURL
        guard dir.path.hasPrefix(root.standardizedFileURL.path + "/"), FileManager.default.fileExists(atPath: dir.path) else {
            return call.reject("That take is no longer on this phone.")
        }
        DispatchQueue.global(qos: .userInitiated).async {
            guard let zip = LidarTakeWriter.zip(dir) else { return call.reject("Could not pack the files.") }
            DispatchQueue.main.async { [weak self] in
                guard let vc = self?.bridge?.viewController else { return call.reject("Nothing to show the share sheet on.") }
                let sheet = UIActivityViewController(activityItems: [zip], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = vc.view
                sheet.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
                sheet.completionWithItemsHandler = { _, completed, _, _ in call.resolve(["shared": completed]) }
                vc.present(sheet, animated: true)
            }
        }
    }
}

// MARK: - Screen

/// The recorder screen: camera picture, record button, status, share. Main thread only.
final class LidarRecorderViewController: UIViewController {
    /// Called once when the recorder closes, with the last saved take (nil if none was saved).
    var onFinish: (([String: Any]?) -> Void)?
    /// One swing for the analysis: the screen closes by itself once it is saved.
    var single = false

    private static let orange = UIColor(red: 1, green: 0x5A / 255.0, blue: 0x1F / 255.0, alpha: 1)
    private static let paper = UIColor(red: 0xF2 / 255.0, green: 0xED / 255.0, blue: 0xE3 / 255.0, alpha: 1)
    private static let ink = UIColor(red: 0x14 / 255.0, green: 0x14 / 255.0, blue: 0x14 / 255.0, alpha: 1)

    private static let howTo = "Phone still, 2 to 4 m from you, whole body in the picture. Stand still at setup for a second, and hold your finish."

    private let writer = LidarTakeWriter()
    private let sceneView = ARSCNView()
    private let statusLabel = UILabel()
    private let hintLabel = UILabel()
    private let recordButton = UIButton(type: .custom)
    private let recordDot = UIView()
    private let closeButton = UIButton(type: .system)
    private let shareButton = UIButton(type: .system)
    private var lastTake: [String: Any]?
    private var recording = false
    private var busy = false

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        sceneView.translatesAutoresizingMaskIntoConstraints = false
        sceneView.automaticallyUpdatesLighting = false
        view.addSubview(sceneView)

        for l in [statusLabel, hintLabel] {
            l.translatesAutoresizingMaskIntoConstraints = false
            l.textColor = Self.paper
            l.textAlignment = .center
            l.numberOfLines = 0
            l.layer.shadowColor = UIColor.black.cgColor
            l.layer.shadowOpacity = 0.8
            l.layer.shadowRadius = 3
            l.layer.shadowOffset = .zero
            view.addSubview(l)
        }
        statusLabel.font = .monospacedDigitSystemFont(ofSize: 15, weight: .semibold)
        hintLabel.font = .systemFont(ofSize: 13)
        statusLabel.text = "LiDAR"
        hintLabel.text = Self.howTo

        closeButton.translatesAutoresizingMaskIntoConstraints = false
        closeButton.setImage(UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .semibold)), for: .normal)
        closeButton.tintColor = Self.paper
        closeButton.backgroundColor = UIColor.black.withAlphaComponent(0.45)
        closeButton.layer.cornerRadius = 22
        closeButton.accessibilityLabel = "Close the LiDAR recorder"
        closeButton.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
        view.addSubview(closeButton)

        shareButton.translatesAutoresizingMaskIntoConstraints = false
        shareButton.setTitle("  Share test files  ", for: .normal)
        shareButton.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
        shareButton.tintColor = Self.ink
        shareButton.backgroundColor = Self.paper
        shareButton.layer.cornerRadius = 20
        shareButton.isHidden = true
        shareButton.addTarget(self, action: #selector(shareTapped), for: .touchUpInside)
        view.addSubview(shareButton)

        recordButton.translatesAutoresizingMaskIntoConstraints = false
        recordButton.layer.cornerRadius = 38
        recordButton.layer.borderWidth = 4
        recordButton.layer.borderColor = Self.paper.cgColor
        recordButton.accessibilityLabel = "Start recording"
        recordButton.addTarget(self, action: #selector(recordTapped), for: .touchUpInside)
        recordDot.translatesAutoresizingMaskIntoConstraints = false
        recordDot.backgroundColor = Self.orange
        recordDot.layer.cornerRadius = 29
        recordDot.isUserInteractionEnabled = false
        recordButton.addSubview(recordDot)
        view.addSubview(recordButton)

        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            sceneView.topAnchor.constraint(equalTo: view.topAnchor),
            sceneView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            sceneView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            sceneView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            closeButton.topAnchor.constraint(equalTo: g.topAnchor, constant: 12),
            closeButton.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 16),
            closeButton.widthAnchor.constraint(equalToConstant: 44),
            closeButton.heightAnchor.constraint(equalToConstant: 44),
            statusLabel.centerYAnchor.constraint(equalTo: closeButton.centerYAnchor),
            statusLabel.leadingAnchor.constraint(equalTo: closeButton.trailingAnchor, constant: 8),
            statusLabel.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -68),
            recordButton.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -24),
            recordButton.centerXAnchor.constraint(equalTo: g.centerXAnchor),
            recordButton.widthAnchor.constraint(equalToConstant: 76),
            recordButton.heightAnchor.constraint(equalToConstant: 76),
            recordDot.centerXAnchor.constraint(equalTo: recordButton.centerXAnchor),
            recordDot.centerYAnchor.constraint(equalTo: recordButton.centerYAnchor),
            recordDot.widthAnchor.constraint(equalToConstant: 58),
            recordDot.heightAnchor.constraint(equalToConstant: 58),
            hintLabel.bottomAnchor.constraint(equalTo: recordButton.topAnchor, constant: -14),
            hintLabel.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 24),
            hintLabel.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -24),
            shareButton.centerYAnchor.constraint(equalTo: recordButton.centerYAnchor),
            shareButton.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -16),
            shareButton.heightAnchor.constraint(equalToConstant: 40),
        ])

        writer.onHint = { [weak self] text in
            guard let self, !self.recording else { return }
            self.hintLabel.text = Self.howTo + "\n" + text
        }
        writer.onProgress = { [weak self] secs, depth, all in
            self?.statusLabel.text = String(format: "● %.1f s · depth %d/%d", secs, depth, all)
        }
        writer.onAutoStop = { [weak self] in self?.stop() }
        writer.onError = { [weak self] message in
            guard let self else { return }
            self.recording = false
            self.busy = false
            self.statusLabel.text = message
            self.closeButton.isEnabled = true
            self.setRecordLook(false)
        }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
        let config = writer.configuration()
        statusLabel.text = "LiDAR · \(config.videoFormat.framesPerSecond) fps"
        sceneView.session.delegateQueue = writer.queue
        sceneView.session.delegate = writer
        sceneView.session.run(config, options: [.resetTracking, .removeExistingAnchors])
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
        sceneView.session.pause()
    }

    @objc private func recordTapped() {
        guard !busy else { return }
        if recording { stop(); return }
        let dir: URL
        do { dir = try LidarTakeWriter.newTakeDir() } catch {
            statusLabel.text = "Could not save: \(error.localizedDescription)"
            return
        }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        recording = true
        shareButton.isHidden = true
        closeButton.isEnabled = false
        hintLabel.text = "Recording. Stand still at setup for a second, swing, hold your finish. Then tap again (stops by itself after \(Int(LidarTakeWriter.maxSeconds)) s)."
        setRecordLook(true)
        writer.start(dir: dir, orientation: view.window?.windowScene?.interfaceOrientation ?? .portrait)
    }

    private func stop() {
        guard recording, !busy else { return }
        recording = false
        busy = true
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        statusLabel.text = "Saving…"
        setRecordLook(false)
        writer.stop { [weak self] take in
            guard let self else { return }
            self.busy = false
            self.closeButton.isEnabled = true
            guard let take else {
                self.statusLabel.text = "The take could not be saved. Try again."
                return
            }
            self.lastTake = take
            if self.single { self.closeTapped(); return }
            self.shareButton.isHidden = false
            let secs = take["seconds"] as? Double ?? 0, n = take["depthFrames"] as? Int ?? 0, all = take["frames"] as? Int ?? 0
            self.statusLabel.text = String(format: "Saved %.1f s · depth %d/%d", secs, n, all)
            self.hintLabel.text = "Tap Share to send the files, or record another swing."
        }
    }

    @objc private func closeTapped() {
        guard !busy, !recording else { return }
        let take = lastTake
        let done = onFinish
        onFinish = nil
        dismiss(animated: true) { done?(take) }
    }

    @objc private func shareTapped() {
        guard !busy, let folder = lastTake?["folder"] as? String else { return }
        busy = true
        statusLabel.text = "Packing the test files…"
        let dir = URL(fileURLWithPath: folder)
        DispatchQueue.global(qos: .userInitiated).async {
            let zip = LidarTakeWriter.zip(dir)
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.busy = false
                guard let zip else { self.statusLabel.text = "Could not pack the files."; return }
                self.statusLabel.text = "Send the zip to Claude"
                let sheet = UIActivityViewController(activityItems: [zip], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = self.shareButton
                sheet.popoverPresentationController?.sourceRect = self.shareButton.bounds
                self.present(sheet, animated: true)
            }
        }
    }

    private func setRecordLook(_ on: Bool) {
        UIView.animate(withDuration: 0.2) {
            self.recordDot.layer.cornerRadius = on ? 8 : 29
            self.recordDot.transform = on ? CGAffineTransform(scaleX: 0.55, y: 0.55) : .identity
        }
        recordButton.accessibilityLabel = on ? "Stop recording" : "Start recording"
    }
}

// MARK: - Frames

/// The frame side of the recorder: writes the video and the depth file. Runs on `queue`, where ARKit
/// delivers its frames, and never touches UIKit views; it reports to the screen through the callbacks,
/// which it calls on the main thread.
final class LidarTakeWriter: NSObject, ARSessionDelegate {
    static var supported: Bool { ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) }
    static let maxSeconds = 45.0 // time to walk to the ball and back
    static let keepTakes = 5

    let queue = DispatchQueue(label: "lowpoint.lidar.frames")
    var onHint: ((String) -> Void)?
    var onProgress: ((Double, Int, Int) -> Void)?
    var onAutoStop: (() -> Void)?
    var onError: ((String) -> Void)?

    private let ioQueue = DispatchQueue(label: "lowpoint.lidar.io")
    // Touched only on `queue`.
    private var fps = 60
    private var recording = false
    private var stopping = false
    private var orientation: UIInterfaceOrientation = .portrait
    private var takeDir: URL?
    private var writer: AVAssetWriter?
    private var input: AVAssetWriterInput?
    private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
    private var depthHandle: FileHandle?
    private var t0: TimeInterval?
    private var lastT: TimeInterval = 0
    private var imageSize = CGSize.zero
    private var frames = 0, depthFrames = 0, droppedVideo = 0, tick = 0
    private var startedAt = Date()

    /// World tracking with scene depth, at the fastest frame rate and then the biggest picture.
    func configuration() -> ARWorldTrackingConfiguration {
        let config = ARWorldTrackingConfiguration()
        config.frameSemantics = [.sceneDepth]
        let area = { (f: ARConfiguration.VideoFormat) in f.imageResolution.width * f.imageResolution.height }
        if let best = ARWorldTrackingConfiguration.supportedVideoFormats.max(by: { a, b in
            a.framesPerSecond != b.framesPerSecond ? a.framesPerSecond < b.framesPerSecond : area(a) < area(b)
        }) {
            config.videoFormat = best
        }
        let f = config.videoFormat.framesPerSecond
        queue.async { self.fps = f }
        return config
    }

    func start(dir: URL, orientation o: UIInterfaceOrientation) {
        queue.async { [self] in
            orientation = o
            takeDir = dir
            writer = nil; input = nil; adaptor = nil; depthHandle = nil; t0 = nil
            frames = 0; depthFrames = 0; droppedVideo = 0; lastT = 0
            startedAt = Date()
            stopping = false
            recording = true
        }
    }

    /// Finishes the video and the depth file, writes meta.json, and hands the take back on the main thread.
    func stop(completion: @escaping ([String: Any]?) -> Void) {
        queue.async { [self] in
            guard recording, !stopping else { return }
            recording = false
            stopping = true
            let wr = writer, fh = depthHandle
            input?.markAsFinished()
            let finish: () -> Void = { [self] in
                ioQueue.sync { try? fh?.close() } // after the depth records still being packed
                queue.async { [self] in
                    stopping = false
                    let take = finishTake(videoOK: wr?.status == .completed)
                    DispatchQueue.main.async { completion(take) }
                }
            }
            if let wr, wr.status == .writing { wr.finishWriting(completionHandler: finish) } else { finish() }
        }
    }

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        tick += 1
        guard recording else {
            if tick % 15 == 0, let hint = Self.rangeHint(frame) { main { self.onHint?(hint) } }
            return
        }
        if t0 == nil, !startWriter(frame) {
            recording = false
            main { self.onError?("Could not start the video file.") }
            return
        }
        guard let t0, let input, let adaptor else { return }
        let t = frame.timestamp - t0
        lastT = t
        var flags: UInt8 = 0
        if input.isReadyForMoreMediaData,
           adaptor.append(frame.capturedImage, withPresentationTime: CMTime(seconds: t, preferredTimescale: 600_000)) {
            flags |= 1
        } else {
            droppedVideo += 1
        }
        frames += 1

        // Copy the depth out now so ARKit gets its frame back; pack and write it on the io queue.
        // Every second frame is enough: the analysis asks it where the golfer stands still.
        let depth = frames % 2 == 1 ? frame.sceneDepth.flatMap(Self.copyDepth) : nil
        if depth != nil { flags |= 2; depthFrames += 1 }
        var head = Data(capacity: 120)
        head.put(Double(t)); head.put(flags); head.put(UInt8(0))
        head.put(UInt16(depth?.width ?? 0)); head.put(UInt16(depth?.height ?? 0)); head.put(UInt16(0))
        var camera = Data(capacity: 100)
        let K = frame.camera.intrinsics, T = frame.camera.transform
        for c in [K.columns.0, K.columns.1, K.columns.2] { camera.put(c.x); camera.put(c.y); camera.put(c.z) }
        for c in [T.columns.0, T.columns.1, T.columns.2, T.columns.3] { camera.put(c.x); camera.put(c.y); camera.put(c.z); camera.put(c.w) }
        let record = head, cam = camera, raw = depth?.data, handle = depthHandle
        ioQueue.async {
            var payload = Data()
            if let raw, let z = try? (raw as NSData).compressed(using: .zlib) { payload = z as Data }
            var rec = record
            rec.put(UInt32(payload.count))
            rec.append(cam)
            rec.append(payload)
            handle?.write(rec)
        }

        if frames % 6 == 0 {
            let n = depthFrames, all = frames
            main { self.onProgress?(t, n, all) }
        }
        if t >= Self.maxSeconds { main { self.onAutoStop?() } }
    }

    func sessionWasInterrupted(_ session: ARSession) {
        if recording { main { self.onAutoStop?() } }
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        if recording { main { self.onAutoStop?() } }
        let message = "Camera stopped: \(error.localizedDescription)"
        main { self.onHint?(message) }
    }

    private func main(_ f: @escaping () -> Void) { DispatchQueue.main.async(execute: f) }

    private func startWriter(_ frame: ARFrame) -> Bool {
        guard let dir = takeDir else { return false }
        let buf = frame.capturedImage
        let w = CVPixelBufferGetWidth(buf), h = CVPixelBufferGetHeight(buf)
        imageSize = CGSize(width: w, height: h)
        do {
            let wr = try AVAssetWriter(outputURL: dir.appendingPathComponent("video.mp4"), fileType: .mp4)
            let inp = AVAssetWriterInput(mediaType: .video, outputSettings: [
                AVVideoCodecKey: AVVideoCodecType.h264,
                AVVideoWidthKey: w,
                AVVideoHeightKey: h,
                AVVideoCompressionPropertiesKey: [
                    AVVideoAverageBitRateKey: 30_000_000,
                    AVVideoExpectedSourceFrameRateKey: fps,
                    AVVideoMaxKeyFrameIntervalKey: 15,
                    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                ] as [String: Any],
            ])
            inp.expectsMediaDataInRealTime = true
            inp.transform = Self.videoTransform(orientation)
            guard wr.canAdd(inp) else { return false }
            wr.add(inp)
            let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: inp, sourcePixelBufferAttributes: nil)
            guard wr.startWriting() else { return false }
            wr.startSession(atSourceTime: .zero)
            let depthURL = dir.appendingPathComponent("depth.lpd")
            FileManager.default.createFile(atPath: depthURL.path, contents: nil)
            let fh = try FileHandle(forWritingTo: depthURL)
            var head = Data("LPLD".utf8)
            head.put(UInt32(1)); head.put(UInt32(w)); head.put(UInt32(h))
            fh.write(head)
            writer = wr; input = inp; adaptor = ad; depthHandle = fh
            t0 = frame.timestamp
            return true
        } catch {
            return false
        }
    }

    private func finishTake(videoOK: Bool) -> [String: Any]? {
        guard let dir = takeDir, frames > 0 else { return nil }
        let meta: [String: Any] = [
            "version": 1,
            "device": Self.modelName(),
            "started": ISO8601DateFormatter().string(from: startedAt),
            "fps": fps,
            "imageWidth": Int(imageSize.width),
            "imageHeight": Int(imageSize.height),
            "orientation": Self.orientationName(orientation),
            "seconds": lastT,
            "frames": frames,
            "depthFrames": depthFrames,
            "droppedVideoFrames": droppedVideo,
            "videoOK": videoOK,
            "depth": "depth.lpd, see LidarCapturePlugin.swift for the layout",
        ]
        if let json = try? JSONSerialization.data(withJSONObject: meta, options: [.prettyPrinted, .sortedKeys]) {
            try? json.write(to: dir.appendingPathComponent("meta.json"))
        }
        Self.pruneTakes()
        guard videoOK else { return nil }
        return [
            "name": dir.lastPathComponent,
            "folder": dir.path,
            "video": dir.appendingPathComponent("video.mp4").path,
            "depth": dir.appendingPathComponent("depth.lpd").path,
            "seconds": lastT,
            "frames": frames,
            "depthFrames": depthFrames,
            "droppedVideoFrames": droppedVideo,
            "orientation": Self.orientationName(orientation),
            "fps": fps,
        ]
    }

    /// Copies the depth map (Float32 to Float16) and the confidence map into one buffer.
    static func copyDepth(_ d: ARDepthData) -> (data: Data, width: Int, height: Int)? {
        let dm = d.depthMap
        guard CVPixelBufferGetPixelFormatType(dm) == kCVPixelFormatType_DepthFloat32 else { return nil }
        let w = CVPixelBufferGetWidth(dm), h = CVPixelBufferGetHeight(dm)
        var out = Data(count: w * h * 3)
        CVPixelBufferLockBaseAddress(dm, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(dm, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(dm) else { return nil }
        let ok = out.withUnsafeMutableBytes { (p: UnsafeMutableRawBufferPointer) -> Bool in
            guard let dst = p.baseAddress else { return false }
            var src = vImage_Buffer(data: base, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: CVPixelBufferGetBytesPerRow(dm))
            var half = vImage_Buffer(data: dst, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w * 2)
            guard vImageConvert_PlanarFtoPlanar16F(&src, &half, vImage_Flags(kvImageNoFlags)) == kvImageNoError else { return false }
            let conf = dst + w * h * 2
            if let cm = d.confidenceMap, CVPixelBufferGetWidth(cm) == w, CVPixelBufferGetHeight(cm) == h {
                CVPixelBufferLockBaseAddress(cm, .readOnly)
                defer { CVPixelBufferUnlockBaseAddress(cm, .readOnly) }
                if let cb = CVPixelBufferGetBaseAddress(cm) {
                    let rb = CVPixelBufferGetBytesPerRow(cm)
                    for y in 0..<h { memcpy(conf + y * w, cb + y * rb, w) }
                }
            } else {
                memset(conf, 2, w * h)
            }
            return true
        }
        return ok ? (out, w, h) : nil
    }

    /// What the middle of the picture reads, so the golfer can stand where the LiDAR reaches.
    static func rangeHint(_ frame: ARFrame) -> String? {
        guard let d = frame.sceneDepth else { return "Waiting for depth…" }
        let dm = d.depthMap
        guard CVPixelBufferGetPixelFormatType(dm) == kCVPixelFormatType_DepthFloat32 else { return nil }
        let w = CVPixelBufferGetWidth(dm), h = CVPixelBufferGetHeight(dm), rb = CVPixelBufferGetBytesPerRow(dm)
        CVPixelBufferLockBaseAddress(dm, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(dm, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(dm) else { return nil }
        let cm = d.confidenceMap
        if let cm { CVPixelBufferLockBaseAddress(cm, .readOnly) }
        defer { if let cm { CVPixelBufferUnlockBaseAddress(cm, .readOnly) } }
        let cBase = cm.flatMap { CVPixelBufferGetBaseAddress($0) }
        let cRow = cm.map { CVPixelBufferGetBytesPerRow($0) } ?? 0
        var vals: [Float] = []
        var high = 0, n = 0
        for y in stride(from: h * 35 / 100, to: h * 65 / 100, by: 2) {
            let row = (base + y * rb).assumingMemoryBound(to: Float32.self)
            for x in stride(from: w * 35 / 100, to: w * 65 / 100, by: 2) {
                n += 1
                if let cBase, cBase.load(fromByteOffset: y * cRow + x, as: UInt8.self) >= 2 { high += 1 }
                let v = row[x]
                if v.isFinite && v > 0 { vals.append(v) }
            }
        }
        guard !vals.isEmpty, n > 0 else { return "No depth in the middle of the picture" }
        vals.sort()
        let mid = vals[vals.count / 2]
        let share = cBase == nil ? 1 : Double(high) / Double(n)
        let dist = String(format: "%.1f m", mid)
        if mid > 5 { return "The middle of the picture is \(dist) away: too far for the LiDAR, move closer." }
        if mid < 1 { return "The middle of the picture is \(dist) away: step back so the whole body fits." }
        if share < 0.5 { return "Middle of the picture: \(dist), but the depth is weak. Bright sun can do that." }
        return "Middle of the picture: \(dist) · depth good"
    }

    static func videoTransform(_ o: UIInterfaceOrientation) -> CGAffineTransform {
        switch o {
        case .portrait: return CGAffineTransform(rotationAngle: .pi / 2)
        case .portraitUpsideDown: return CGAffineTransform(rotationAngle: -.pi / 2)
        case .landscapeLeft: return CGAffineTransform(rotationAngle: .pi)
        default: return .identity // landscapeRight is the sensor's own orientation
        }
    }

    static func orientationName(_ o: UIInterfaceOrientation) -> String {
        switch o {
        case .portrait: return "portrait"
        case .portraitUpsideDown: return "portraitUpsideDown"
        case .landscapeLeft: return "landscapeLeft"
        case .landscapeRight: return "landscapeRight"
        default: return "unknown"
        }
    }

    static func modelName() -> String {
        var u = utsname()
        uname(&u)
        return withUnsafeBytes(of: &u.machine) { raw in String(decoding: raw.prefix(while: { $0 != 0 }), as: UTF8.self) }
    }

    static func takesRoot() throws -> URL {
        let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let root = docs.appendingPathComponent("lidar", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        return root
    }

    static func newTakeDir() throws -> URL {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyyMMdd-HHmmss"
        let dir = try takesRoot().appendingPathComponent("lidar-" + f.string(from: Date()), isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// Keeps the newest takes (each can be 50 to 150 MB).
    static func pruneTakes() {
        guard let root = try? takesRoot(),
              let names = try? FileManager.default.contentsOfDirectory(atPath: root.path) else { return }
        let takes = names.filter { $0.hasPrefix("lidar-") && !$0.hasSuffix(".zip") }.sorted(by: >)
        for old in takes.dropFirst(keepTakes) {
            try? FileManager.default.removeItem(at: root.appendingPathComponent(old))
            try? FileManager.default.removeItem(at: root.appendingPathComponent(old + ".zip"))
        }
    }

    /// Zips a take folder for the share sheet.
    static func zip(_ dir: URL) -> URL? {
        var out: URL?
        var err: NSError?
        NSFileCoordinator().coordinate(readingItemAt: dir, options: [.forUploading], error: &err) { tmp in
            let dest = dir.deletingLastPathComponent().appendingPathComponent(dir.lastPathComponent + ".zip")
            try? FileManager.default.removeItem(at: dest)
            if (try? FileManager.default.copyItem(at: tmp, to: dest)) != nil { out = dest }
        }
        return out
    }
}

private extension Data {
    mutating func put<T>(_ v: T) {
        Swift.withUnsafeBytes(of: v) { append(contentsOf: $0) }
    }
}
