package nl.rsecure.charactercreator;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.UUID;

public final class CharacterFiles {
    private static final int IMPORT_REQUEST = 3002;
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private final Activity activity;
    private final WebView web;
    private boolean pageReady;
    private String pendingImport;
    private boolean pendingBeyond;

    CharacterFiles(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void pickCharacter() {
        activity.runOnUiThread(() -> {
            Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            picker.setType("*/*");
            picker.addCategory(Intent.CATEGORY_OPENABLE);
            try {
                activity.startActivityForResult(picker, IMPORT_REQUEST);
            } catch (RuntimeException error) {
                message("Android couldn't open the file picker.");
            }
        });
    }

    void onActivityResult(int request, int result, Intent data) {
        if (request != IMPORT_REQUEST || result != Activity.RESULT_OK || data == null || data.getData() == null) return;
        importUri(data.getData());
    }

    void importUri(Uri uri) {
        new Thread(() -> {
            try (InputStream input = activity.getContentResolver().openInputStream(uri)) {
                if (input == null) throw new IOException("Could not open the selected file.");
                queueImport(readCharacterText(input), false);
            } catch (IOException | RuntimeException error) {
                message(error instanceof IOException ? error.getMessage() : "Could not read the selected file.");
            }
        }, "character-import").start();
    }

    @JavascriptInterface
    public void fetchBeyondCharacter(String id) {
        if (id == null || !id.matches("[0-9]{1,15}")) return;
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL("https://character-service.dndbeyond.com/character/v5/character/" + id);
                connection = (HttpURLConnection) url.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(15000);
                if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IOException("Character unavailable");
                }
                try (InputStream input = connection.getInputStream()) {
                    queueImport(readCharacterText(input), true);
                }
            } catch (IOException | RuntimeException error) {
                activity.runOnUiThread(() -> {
                    if (!activity.isDestroyed()) web.evaluateJavascript("window.showBeyondImportError()", null);
                });
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "dnd-beyond-import").start();
    }

    private static String readCharacterText(InputStream input) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = input.read(buffer)) != -1) {
            if (output.size() + read > MAX_BYTES) throw new IOException("Character file is larger than 8 MB.");
            output.write(buffer, 0, read);
        }
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    private void queueImport(String json, boolean beyond) {
        activity.runOnUiThread(() -> {
            pendingImport = json;
            pendingBeyond = beyond;
            deliverImport();
        });
    }

    @JavascriptInterface
    public void ready() {
        activity.runOnUiThread(() -> {
            pageReady = true;
            deliverImport();
        });
    }

    private String delivery;
    private int deliveryOffset;

    private synchronized void deliverImport() {
        if (!pageReady || pendingImport == null || activity.isDestroyed()) return;
        delivery = pendingImport;
        deliveryOffset = 0;
        pendingImport = null;
        web.evaluateJavascript(pendingBeyond ? "window.receiveBeyondCharacter()" : "window.importCharacterFileFromAndroid()", null);
    }

    @JavascriptInterface
    public synchronized String takeImportChunk() {
        if (delivery == null || deliveryOffset >= delivery.length()) {
            delivery = null;
            return "";
        }
        int end = Math.min(delivery.length(), deliveryOffset + 16_384);
        if (end < delivery.length() && Character.isHighSurrogate(delivery.charAt(end - 1))) end--;
        String chunk = delivery.substring(deliveryOffset, end);
        deliveryOffset = end;
        return chunk;
    }

    @JavascriptInterface
    public void shareCharacter(String filename, String data) {
        export(filename, data, ".character.json");
    }

    @JavascriptInterface
    public void sharePdf(String filename, String text) {
        export(filename, text, ".pdf");
    }

    @JavascriptInterface
    public void shareTradeFile(String filename, String data) {
        export(filename, data, ".trade.json");
    }

    @JavascriptInterface
    public void shareTradeText(String text) {
        if (text.length() > 200_024) {
            message("This trade is too large to share as a message. Share it as a file.");
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            try {
                Intent share = new Intent(Intent.ACTION_SEND);
                share.setType("text/plain");
                share.putExtra(Intent.EXTRA_TEXT, text);
                activity.startActivity(Intent.createChooser(share, "Share trade package"));
            } catch (RuntimeException error) {
                message("Android couldn't share this message. Try sharing the file.");
            }
        });
    }

    private void export(String filename, String data, String extension) {
        boolean pdf = ".pdf".equals(extension);
        boolean trade = ".trade.json".equals(extension);
        new Thread(() -> {
            try {
                byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > MAX_BYTES) throw new IOException("This character is too large to share.");
                File directory = new File(activity.getCacheDir(), "shares/" + UUID.randomUUID());
                if (!directory.mkdirs()) throw new IOException("Could not prepare the share file.");
                String safeName = filename.replaceAll("[^a-zA-Z0-9_-]", "");
                if (safeName.length() > 60) safeName = safeName.substring(0, 60);
                if (safeName.isEmpty()) safeName = "character";
                File file = new File(directory, safeName + extension);
                try (FileOutputStream output = new FileOutputStream(file)) {
                    if (pdf) CharacterSheetPdf.write(new JSONObject(data), output);
                    else output.write(bytes);
                }
                activity.runOnUiThread(() -> {
                    if (activity.isFinishing() || activity.isDestroyed()) return;
                    try {
                        Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", file);
                        Intent share = new Intent(Intent.ACTION_SEND);
                        share.setType(pdf ? "application/pdf" : "application/json");
                        share.putExtra(Intent.EXTRA_STREAM, uri);
                        share.setClipData(ClipData.newRawUri(file.getName(), uri));
                        share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        activity.startActivity(Intent.createChooser(share, trade ? "Share trade package" : pdf ? "Share character PDF" : "Share character file"));
                    } catch (RuntimeException error) {
                        message("Android couldn't share the character file.");
                    }
                });
            } catch (IOException | JSONException | RuntimeException error) {
                message(error instanceof IOException ? error.getMessage() : "Could not create the share file.");
            }
        }, "character-export").start();
    }

    private void message(String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
