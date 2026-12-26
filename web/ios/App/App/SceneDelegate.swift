import UIKit
import Capacitor
import WebKit
import UserNotifications

fileprivate func lakzeeSerializeAlarmPayload(_ payload: [String: Any]) -> String? {
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8) else {
        return nil
    }
    return json
}

fileprivate func lakzeeEmitAlarmCallback(to webView: WKWebView?, id: String, payload: [String: Any]) {
    guard !id.isEmpty, let json = lakzeeSerializeAlarmPayload(payload) else { return }
    let safeId = id.replacingOccurrences(of: "'", with: "")
    DispatchQueue.main.async {
        webView?.evaluateJavaScript(
            "window.__lakzeeAlarmCallback && window.__lakzeeAlarmCallback('\(safeId)', \(json));",
            completionHandler: nil
        )
    }
}

final class LakzeeAlarmBridge: NSObject, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
    static let handlerName = "lakzeeAlarm"
    static let notificationId = "lakzee-rest-alarm"
    weak var webView: WKWebView?

    override init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.handlerName,
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else {
            return
        }
        let callbackId = body["callbackId"] as? String ?? ""
        let targetWebView = self.webView

        switch action {
        case "status":
            UNUserNotificationCenter.current().getNotificationSettings { settings in
                let notifState: String
                switch settings.authorizationStatus {
                case .authorized, .provisional, .ephemeral:
                    notifState = "granted"
                case .denied:
                    notifState = "denied"
                case .notDetermined:
                    notifState = "default"
                @unknown default:
                    notifState = "unsupported"
                }
                lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: [
                    "platform": "ios",
                    "backend": "un-notification",
                    "notifications": notifState,
                    "exactAlarm": notifState == "granted" ? "granted" : "default",
                    "canSchedule": notifState != "denied"
                ])
            }

        case "requestPermission":
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: [
                    "notifications": granted ? "granted" : "denied"
                ])
            }

        case "schedule":
            let triggerAtMs = (body["triggerAtMs"] as? NSNumber)?.doubleValue ?? 0
            let seconds = max(1.0, (triggerAtMs - Date().timeIntervalSince1970 * 1000.0) / 1000.0)
            let title = (body["title"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            let text = (body["body"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            let playSound = (body["sound"] as? Bool) ?? true

            let center = UNUserNotificationCenter.current()
            center.removePendingNotificationRequests(withIdentifiers: [Self.notificationId])

            let content = UNMutableNotificationContent()
            content.title = (title?.isEmpty == false) ? title! : "Rest Complete"
            content.body = (text?.isEmpty == false) ? text! : "Ready for your next set at Lakzee Fitness."
            if playSound {
                content.sound = .default
            }

            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            let request = UNNotificationRequest(identifier: Self.notificationId, content: content, trigger: trigger)
            center.add(request) { error in
                lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: [
                    "scheduled": error == nil
                ])
            }

        case "cancel":
            let center = UNUserNotificationCenter.current()
            center.removePendingNotificationRequests(withIdentifiers: [Self.notificationId])
            center.removeDeliveredNotifications(withIdentifiers: [Self.notificationId])
            lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: ["cancelled": true])

        case "openSettings":
            DispatchQueue.main.async {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(url, options: [:], completionHandler: nil)
                }
            }
            lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: ["opened": true])

        default:
            lakzeeEmitAlarmCallback(to: targetWebView, id: callbackId, payload: ["ok": false])
        }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound])
    }
}

final class LakzeeBridgeViewController: CAPBridgeViewController {
    private let alarmBridge = LakzeeAlarmBridge()
    private var didAttachAlarmBridge = false

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        attachAlarmBridgeIfReady()
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        attachAlarmBridgeIfReady()
    }

    private func attachAlarmBridgeIfReady() {
        guard !didAttachAlarmBridge, let wv = self.webView else { return }
        didAttachAlarmBridge = true
        alarmBridge.webView = wv
        wv.configuration.userContentController.add(alarmBridge, name: LakzeeAlarmBridge.handlerName)
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UISceneSession.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = UIColor(red: 10.0 / 255.0, green: 10.0 / 255.0, blue: 12.0 / 255.0, alpha: 1.0)
        window?.rootViewController = LakzeeBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
