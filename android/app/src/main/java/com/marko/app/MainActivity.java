package com.marko.app;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.util.Log;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "MarkoMainActivity";
    private static final long MAX_FILE_BYTES = 25L * 1024 * 1024; // 25 MB
    private static final java.util.Set<String> BINARY_EXT = new java.util.HashSet<>(java.util.Arrays.asList(
        "pdf", "docx", "xlsx", "xlsm", "xls", "ods", "png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "ico", "svg"));
    private static final int MAX_DELIVERY_ATTEMPTS = 40;          // ~20 s
    private static final long RETRY_DELAY_MS = 500;

    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private String pendingFileJson = null;
    private int deliveryAttempts = 0;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local native plugin (Save-as picker + print to PDF); must be registered before super.onCreate
        registerPlugin(MarkoFilePlugin.class);
        super.onCreate(savedInstanceState);
        // Don't re-open the same file after a rotation / process restore
        if (savedInstanceState == null) {
            handleIntent(getIntent());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        ioExecutor.shutdownNow();
        super.onDestroy();
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && data != null) {
            // Read off the UI thread: large files used to freeze / ANR the app on open
            ioExecutor.execute(() -> readFileFromUri(data));
        }
    }

    private void readFileFromUri(Uri uri) {
        String jsonString;
        try {
            String fileName = getFileName(uri);
            JSONObject json = new JSONObject();
            json.put("fileName", fileName);

            try (InputStream is = getContentResolver().openInputStream(uri)) {
                if (is == null) throw new IllegalStateException("Cannot open file");
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[16 * 1024];
                long total = 0;
                int read;
                while ((read = is.read(buffer)) != -1) {
                    total += read;
                    if (total > MAX_FILE_BYTES) {
                        json.put("error", "\"" + fileName + "\" is too large to open (over 25 MB).");
                        break;
                    }
                    out.write(buffer, 0, read);
                }
                if (!json.has("error")) {
                    String mime = getContentResolver().getType(uri);
                    if (mime != null) json.put("mimeType", mime);
                    if (isBinary(fileName, mime)) {
                        json.put("base64", android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP));
                    } else {
                        String content = new String(out.toByteArray(), StandardCharsets.UTF_8);
                        if (!content.isEmpty() && content.charAt(0) == '\uFEFF') content = content.substring(1);
                        json.put("content", content);
                    }
                }
            }
            jsonString = json.toString();
        } catch (SecurityException e) {
            Log.e(TAG, "No permission to read uri: " + uri, e);
            jsonString = "{\"error\":\"Marko was not allowed to read this file.\"}";
        } catch (Exception e) {
            Log.e(TAG, "Error reading file from intent uri: " + uri, e);
            jsonString = "{\"error\":\"Could not open this file.\"}";
        }

        final String payload = jsonString;
        mainHandler.post(() -> {
            pendingFileJson = payload;
            deliveryAttempts = 0;
            deliverPendingFile();
        });
    }

    /**
     * Hands the file to the web app. On a cold start the page may not be loaded yet,
     * so we retry until window.handleAndroidOpenFile exists (previously the file was
     * often lost and the app showed the homepage instead).
     */
    private void deliverPendingFile() {
        if (pendingFileJson == null) return;
        WebView webView = (getBridge() != null) ? getBridge().getWebView() : null;
        if (webView == null) {
            scheduleRetry();
            return;
        }
        final String payload = pendingFileJson;
        String script = "(function(){try{" +
            "if(typeof window.handleAndroidOpenFile==='function'){window.handleAndroidOpenFile(" + payload + ");return 'ok';}" +
            "return 'wait';}catch(e){console.error('Marko open error',e);return 'ok';}})()";
        webView.evaluateJavascript(script, result -> {
            if (result != null && result.contains("ok")) {
                if (payload.equals(pendingFileJson)) pendingFileJson = null;
            } else {
                scheduleRetry();
            }
        });
    }

    private void scheduleRetry() {
        if (deliveryAttempts++ >= MAX_DELIVERY_ATTEMPTS) {
            Log.w(TAG, "Giving up delivering file to web view");
            return;
        }
        mainHandler.postDelayed(this::deliverPendingFile, RETRY_DELAY_MS);
    }

    private boolean isBinary(String fileName, String mime) {
        String lower = fileName == null ? "" : fileName.toLowerCase(java.util.Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        if (dot >= 0 && BINARY_EXT.contains(lower.substring(dot + 1))) return true;
        if (mime == null) return false;
        return mime.startsWith("image/") || mime.equals("application/pdf")
            || mime.contains("officedocument") || mime.contains("ms-excel") || mime.contains("opendocument");
    }

    private String getFileName(Uri uri) {
        String result = null;
        if ("content".equalsIgnoreCase(uri.getScheme())) {
            try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int colIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (colIndex != -1) {
                        result = cursor.getString(colIndex);
                    }
                }
            } catch (Exception ignored) {}
        }
        if (result == null || result.trim().isEmpty()) {
            String path = uri.getPath();
            if (path != null) {
                int cut = path.lastIndexOf('/');
                result = cut != -1 ? path.substring(cut + 1) : path;
            }
        }
        return (result != null && !result.trim().isEmpty()) ? result : "document.md";
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingFileJson != null) {
            deliveryAttempts = 0;
            deliverPendingFile();
        }
    }
}
