import UIKit
import Capacitor

/// Registers Tourline's own native plugins with the Capacitor bridge.
class TourlineBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TourlineStorePlugin())
        bridge?.registerPluginInstance(LidarCapturePlugin())
        bridge?.registerPluginInstance(SwingCameraPlugin())
        bridge?.registerPluginInstance(MonitorLinkPlugin())
    }
}
