import Foundation
import Capacitor
import StoreKit

/// In-app purchases for Tourline with StoreKit 2.
/// JavaScript: window.Capacitor.Plugins.TourlineStore (see src/store/purchases.js).
@objc(TourlineStorePlugin)
public class TourlineStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TourlineStorePlugin"
    public let jsName = "TourlineStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "currentEntitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unfinished", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manageSubscriptions", returnType: CAPPluginReturnPromise),
    ]

    private var products: [String: Product] = [:]
    /// Verified transactions waiting for the app to deliver them (consumables) before they are finished.
    private var pending: [UInt64: Transaction] = [:]
    private var updates: Task<Void, Never>?

    override public func load() {
        // Purchases that complete outside a purchase() call: Ask to Buy approvals, renewals, other devices.
        updates = Task.detached(priority: .background) { [weak self] in
            for await result in Transaction.updates {
                guard let self, case .verified(let t) = result else { continue }
                await self.hold(t)
                self.notifyListeners("transaction", data: self.payload(t), retainUntilConsumed: true)
            }
        }
    }

    deinit { updates?.cancel() }

    @MainActor private func hold(_ t: Transaction) { pending[t.id] = t }

    private func payload(_ t: Transaction) -> [String: Any] {
        var d: [String: Any] = ["productId": t.productID, "transactionId": String(t.id), "purchaseDate": t.purchaseDate.timeIntervalSince1970 * 1000]
        if let e = t.expirationDate { d["expiresAt"] = e.timeIntervalSince1970 * 1000 }
        if #available(iOS 17.2, *) { d["isTrial"] = t.offer?.type == .introductory } else { d["isTrial"] = t.offerType == .introductory }
        return d
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task { @MainActor in
            do {
                let list = try await Product.products(for: ids)
                var out: [[String: Any]] = []
                for p in list {
                    products[p.id] = p
                    var d: [String: Any] = ["id": p.id, "displayName": p.displayName, "displayPrice": p.displayPrice, "price": NSDecimalNumber(decimal: p.price).doubleValue]
                    if let s = p.subscription {
                        d["period"] = s.subscriptionPeriod.unit == .year ? "year" : "month"
                        if let o = s.introductoryOffer { d["introOffer"] = ["paymentMode": o.paymentMode == .freeTrial ? "free" : "paid", "periodDays": o.period.value * (o.period.unit == .week ? 7 : o.period.unit == .month ? 30 : 1)] }
                        d["trialEligible"] = await s.isEligibleForIntroOffer
                    }
                    out.append(d)
                }
                call.resolve(["products": out])
            } catch {
                call.reject("Could not load products: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("productId") else { return call.reject("productId is required") }
        Task { @MainActor in
            do {
                var product = products[id]
                if product == nil { product = try await Product.products(for: [id]).first }
                guard let product else { return call.reject("Unknown product \(id)") }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    guard case .verified(let t) = verification else { return call.reject("The App Store could not verify this purchase.") }
                    pending[t.id] = t
                    var d = payload(t)
                    d["status"] = "purchased"
                    call.resolve(d)
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "cancelled"])
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// Finish a transaction once the app has delivered it.
    @objc func finish(_ call: CAPPluginCall) {
        guard let s = call.getString("transactionId"), let id = UInt64(s) else { return call.resolve() }
        Task { @MainActor in
            if let t = pending.removeValue(forKey: id) { await t.finish() }
            else {
                for await r in Transaction.unfinished { if case .verified(let t) = r, t.id == id { await t.finish() } }
            }
            call.resolve()
        }
    }

    /// Verified transactions that were never finished (for example the app closed mid-purchase).
    @objc func unfinished(_ call: CAPPluginCall) {
        Task { @MainActor in
            var out: [[String: Any]] = []
            for await r in Transaction.unfinished {
                if case .verified(let t) = r { pending[t.id] = t; out.append(payload(t)) }
            }
            call.resolve(["transactions": out])
        }
    }

    @objc func currentEntitlements(_ call: CAPPluginCall) {
        Task { @MainActor in
            var out: [[String: Any]] = []
            for await r in Transaction.currentEntitlements {
                guard case .verified(let t) = r, t.revocationDate == nil else { continue }
                var d = payload(t)
                d["expires"] = d["expiresAt"]
                d["trial"] = d["isTrial"]
                out.append(d)
            }
            call.resolve(["entitlements": out])
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do { try await AppStore.sync(); call.resolve() } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func manageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = UIApplication.shared.connectedScenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene else { return call.reject("No active window") }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() } catch { call.reject(error.localizedDescription) }
        }
    }
}
