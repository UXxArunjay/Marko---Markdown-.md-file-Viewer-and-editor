package com.marko.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Native helpers for the Android app.
 * - saveFile: Android's own "Save as" picker (Storage Access Framework). Blob downloads
 *   do nothing inside a Capacitor WebView, so Save / Export silently failed before.
 * - printPage: system print dialog (Save as PDF). window.print() is a no-op in WebView.
 * No storage permissions are needed for either.
 */
@CapacitorPlugin(name = "MarkoFile")
public class MarkoFilePlugin extends Plugin {
    private byte[] pendingContent = null;

    @PluginMethod
    public void saveFile(PluginCall call) {
        String fileName = call.getString("fileName", "document.md");
        String mimeType = call.getString("mimeType", "text/markdown");
        String base64 = call.getString("base64", null);
        if (base64 != null) {
            try {
                pendingContent = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                call.reject("Invalid file data");
                return;
            }
        } else {
            pendingContent = call.getString("content", "").getBytes(StandardCharsets.UTF_8);
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        try {
            startActivityForResult(call, intent, "onSaveResult");
        } catch (Exception e) {
            pendingContent = null;
            call.reject("No app available to save files: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        byte[] content = pendingContent;
        pendingContent = null;

        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }

        Uri uri = data.getData();
        try {
            OutputStream os;
            try {
                os = getContext().getContentResolver().openOutputStream(uri, "wt");
            } catch (Exception truncateUnsupported) {
                os = getContext().getContentResolver().openOutputStream(uri, "w");
            }
            if (os == null) throw new IllegalStateException("Cannot open output stream");
            try (OutputStream out = os) {
                out.write(content == null ? new byte[0] : content);
                out.flush();
            }
        } catch (Exception e) {
            call.reject("Could not save file: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("uri", uri.toString());
        ret.put("fileName", queryDisplayName(uri));
        call.resolve(ret);
    }

    @PluginMethod
    public void printPage(PluginCall call) {
        final String jobName = call.getString("jobName", "Marko Document");
        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = getBridge().getWebView();
                PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (printManager == null || webView == null) {
                    call.reject("Printing is not available on this device");
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                printManager.print(jobName, adapter, new PrintAttributes.Builder().build());
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open print dialog: " + e.getMessage());
            }
        });
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx != -1) return cursor.getString(idx);
            }
        } catch (Exception ignored) {}
        return null;
    }
}
