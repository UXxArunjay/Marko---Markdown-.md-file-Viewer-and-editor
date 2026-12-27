import UIKit
import WebKit
import Capacitor

/// Bridge view controller that registers Marko's local native plugin and
/// hands files opened from other apps ("Open in Marko") to the web app.
class MarkoViewController: CAPBridgeViewController {
    private static let maxFileBytes = 25 * 1024 * 1024
    private static let binaryExtensions: Set<String> = [
        "pdf", "docx", "xlsx", "xlsm", "xls", "ods", "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "avif", "svg"
    ]

    private var pendingPayload: String?
    private var deliveryAttempts = 0

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MarkoFilePlugin())
    }

    /// Read a file shared with the app and pass it to the web layer.
    func open(url: URL) {
        DispatchQueue.global(qos: .userInitiated).async {
            let accessing = url.startAccessingSecurityScopedResource()
            defer { if accessing { url.stopAccessingSecurityScopedResource() } }

            var payload: [String: Any] = ["fileName": url.lastPathComponent]
            do {
                let values = try? url.resourceValues(forKeys: [.fileSizeKey])
                if let size = values?.fileSize, size > MarkoViewController.maxFileBytes {
                    payload["error"] = "\"\(url.lastPathComponent)\" is too large to open (over 25 MB)."
                } else {
                    let data = try Data(contentsOf: url)
                    if MarkoViewController.binaryExtensions.contains(url.pathExtension.lowercased()) {
                        payload["base64"] = data.base64EncodedString()
                    } else if let text = String(data: data, encoding: .utf8) {
                        payload["content"] = text.hasPrefix("\u{FEFF}") ? String(text.dropFirst()) : text
                    } else {
                        payload["base64"] = data.base64EncodedString()
                    }
                }
            } catch {
                payload["error"] = "Could not open this file."
            }

            guard let json = try? JSONSerialization.data(withJSONObject: payload),
                  let jsonString = String(data: json, encoding: .utf8) else { return }
            DispatchQueue.main.async {
                self.pendingPayload = jsonString
                self.deliveryAttempts = 0
                self.deliver()
            }
        }
    }

    /// The page may still be loading on a cold start: retry until the handler exists.
    private func deliver() {
        guard let payload = pendingPayload else { return }
        guard let webView = bridge?.webView else {
            retry()
            return
        }
        let script = "(function(){try{if(typeof window.handleAndroidOpenFile==='function'){window.handleAndroidOpenFile(\(payload));return 'ok';}return 'wait';}catch(e){return 'ok';}})()"
        webView.evaluateJavaScript(script) { result, _ in
            if let value = result as? String, value == "ok" {
                if self.pendingPayload == payload { self.pendingPayload = nil }
            } else {
                self.retry()
            }
        }
    }

    private func retry() {
        deliveryAttempts += 1
        guard deliveryAttempts <= 40 else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.deliver() }
    }
}
