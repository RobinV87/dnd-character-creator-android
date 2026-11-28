package nl.rsecure.charactercreator;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

public final class CharacterFiles {
    private static final int IMPORT_REQUEST = 3002;
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final int WIDTH = 595;
    private static final int HEIGHT = 842;
    private static final int MARGIN = 42;
    private final Activity activity;
    private final WebView web;
    private boolean pageReady;
    private String pendingImport;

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
        Uri uri = data.getData();
        new Thread(() -> {
            try (InputStream input = activity.getContentResolver().openInputStream(uri)) {
                if (input == null) throw new IOException("Could not open the selected file.");
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    if (output.size() + read > MAX_BYTES) throw new IOException("Character file is larger than 2 MB.");
                    output.write(buffer, 0, read);
                }
                String json = new String(output.toByteArray(), StandardCharsets.UTF_8);
                activity.runOnUiThread(() -> {
                    pendingImport = json;
                    deliverImport();

                });
            } catch (IOException | RuntimeException error) {
                message(error instanceof IOException ? error.getMessage() : "Could not read the selected file.");
            }
        }, "character-import").start();
    }

    @JavascriptInterface
    public void ready() {
        activity.runOnUiThread(() -> {
            pageReady = true;
            deliverImport();
        });
    }

    private void deliverImport() {
        if (!pageReady || pendingImport == null || activity.isDestroyed()) return;
        web.evaluateJavascript("window.importCharacterFile(" + JSONObject.quote(pendingImport) + ")", null);
        pendingImport = null;
    }

    @JavascriptInterface
    public void shareCharacter(String filename, String data) {
        export(filename, data, false);
    }

    @JavascriptInterface
    public void sharePdf(String filename, String text) {
        export(filename, text, true);
    }

    private void export(String filename, String data, boolean pdf) {
        new Thread(() -> {
            try {
                byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > MAX_BYTES) throw new IOException("This character is too large to share.");
                File directory = new File(activity.getCacheDir(), "shares/" + UUID.randomUUID());
                if (!directory.mkdirs()) throw new IOException("Could not prepare the share file.");
                String safeName = filename.replaceAll("[^a-zA-Z0-9_-]", "");
                if (safeName.length() > 60) safeName = safeName.substring(0, 60);
                if (safeName.isEmpty()) safeName = "character";
                File file = new File(directory, safeName + (pdf ? ".pdf" : ".character.json"));
                try (FileOutputStream output = new FileOutputStream(file)) {
                    if (pdf) writePdf(data, output);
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
                        activity.startActivity(Intent.createChooser(share, pdf ? "Share character PDF" : "Share character file"));
                    } catch (RuntimeException error) {
                        message("Android couldn't share the character file.");
                    }
                });
            } catch (IOException | RuntimeException error) {
                message(error instanceof IOException ? error.getMessage() : "Could not create the share file.");
            }
        }, "character-export").start();
    }

    private static void writePdf(String text, FileOutputStream output) throws IOException {
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        paint.setTextSize(11);
        paint.setColor(0xff18232d);
        StaticLayout layout = StaticLayout.Builder.obtain(text, 0, text.length(), paint, WIDTH - 2 * MARGIN)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(3, 1).build();
        PdfDocument document = new PdfDocument();
        try {
            int first = 0;
            for (int index = 1; first < layout.getLineCount(); index++) {
                int top = layout.getLineTop(first);
                int end = first + 1;
                int textHeight = HEIGHT - 2 * MARGIN - 30;
                while (end < layout.getLineCount() && layout.getLineBottom(end) - top <= textHeight) end++;
                PdfDocument.Page page = document.startPage(new PdfDocument.PageInfo.Builder(WIDTH, HEIGHT, index).create());
                Canvas canvas = page.getCanvas();
                Paint heading = new Paint(Paint.ANTI_ALIAS_FLAG);
                heading.setTypeface(Typeface.DEFAULT_BOLD);
                heading.setTextSize(16);
                heading.setColor(0xff18232d);
                canvas.drawText("Character sheet", MARGIN, MARGIN, heading);
                canvas.save();
                canvas.clipRect(MARGIN, MARGIN + 18, WIDTH - MARGIN,
                        MARGIN + 18 + layout.getLineTop(end) - top);
                canvas.translate(MARGIN, MARGIN + 18 - top);
                layout.draw(canvas);
                canvas.restore();
                canvas.drawText(String.valueOf(index), WIDTH - MARGIN - 12, HEIGHT - 23, paint);
                document.finishPage(page);
                first = end;
            }
            document.writeTo(output);
        } finally {
            document.close();
        }
    }

    private void message(String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity, text, Toast.LENGTH_LONG).show());
    }
}
