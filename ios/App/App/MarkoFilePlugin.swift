import Foundation
import UIKit
import Capacitor

/// Native helpers for iPhone and iPad (same JS API as the Android plugin):
/// - saveFile: the system "Save to Files" sheet (blob downloads do nothing in WKWebView)
/// - printPage: system print sheet, which also offers "Save as PDF"
@objc(MarkoFilePlugin)
public class MarkoFilePlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "MarkoFilePlugin"
    public let jsName = "MarkoFile"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printPage", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?
    private var tempURL: URL?

    @objc func saveFile(_ call: CAPPluginCall) {
        let fileName = (call.getString("fileName") ?? "document.md")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: ":", with: "_")

        let data: Data
        if let base64 = call.getString("base64") {
            guard let decoded = Data(base64Encoded: base64) else {
                call.reject("Invalid file data")
                return
            }
            data = decoded
        } else {
            data = Data((call.getString("content") ?? "").utf8)
        }

        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let url = folder.appendingPathComponent(fileName)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try data.write(to: url, options: .atomic)
        } catch {
            call.reject("Could not prepare the file: \(error.localizedDescription)")
            return
        }

        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("Saving is not available right now")
                return
            }
            let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
            picker.delegate = self
            self.pendingCall = call
            self.tempURL = folder
            presenter.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        pendingCall?.resolve(["success": true, "fileName": urls.first?.lastPathComponent ?? ""])
        cleanUp()
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pendingCall?.resolve(["cancelled": true])
        cleanUp()
    }

    private func cleanUp() {
        if let folder = tempURL {
            try? FileManager.default.removeItem(at: folder)
        }
        tempURL = nil
        pendingCall = nil
    }

    @objc func printPage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView, let view = self.bridge?.viewController?.view else {
                call.reject("Printing is not available on this device")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = call.getString("jobName") ?? "Marko Document"

            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()

            let completion: UIPrintInteractionController.CompletionHandler = { _, completed, error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["completed": completed])
                }
            }

            if UIDevice.current.userInterfaceIdiom == .pad {
                let anchor = CGRect(x: view.bounds.midX, y: view.bounds.minY + 60, width: 1, height: 1)
                controller.present(from: anchor, in: view, animated: true, completionHandler: completion)
            } else {
                controller.present(animated: true, completionHandler: completion)
            }
        }
    }
}
