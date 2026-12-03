import UIKit
import Capacitor
import FirebaseCore
import FirebaseMessaging

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // O Firebase lê o GoogleService-Info.plist (fora do repositório; vem do
        // console do Firebase, app iOS com.archlabs.bellarisos).
        FirebaseApp.configure()
        AppDelegate.tirarASessaoDoBackup()
        return true
    }

    /// O servidor manda o push pelo FCM v1 (sendFcmToTokens), que pede o token
    /// do FCM. O plugin, sozinho, entregaria o token cru do APNs: aqui o APNs
    /// vai ao Firebase e o que chega ao portal (o listener 'registration') é o
    /// token do FCM, o mesmo formato do Android.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Messaging.messaging().apnsToken = deviceToken
        Messaging.messaging().token { token, error in
            if let error = error {
                NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
            } else if let token = token {
                NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: token)
            }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    /// A sessão é o cookie httpOnly do WebView, guardado pelo WebKit dentro de
    /// Library. Fora do backup do iCloud, ele não volta em outro aparelho
    /// (como o allowBackup="false" do Android). O login se faz de novo.
    static func tirarASessaoDoBackup() {
        guard let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first else { return }
        for nome in ["WebKit", "Cookies"] {
            var pasta = library.appendingPathComponent(nome, isDirectory: true)
            try? FileManager.default.createDirectory(at: pasta, withIntermediateDirectories: true)
            var valores = URLResourceValues()
            valores.isExcludedFromBackup = true
            try? pasta.setResourceValues(valores)
        }
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
