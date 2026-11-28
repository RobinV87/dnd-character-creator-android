package nl.rsecure.charactercreator;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

public final class AndroidUpdates {
    private static final String BASE_URL = "https://raw.githubusercontent.com/RobinV87/dnd-character-creator-android/android-builds/";
    private static final int INSTALL_PERMISSION = 3001;
    private static final int MAX_APK_BYTES = 32 * 1024 * 1024;

    private final Activity activity;
    private boolean busy;
    private File pendingInstall;

    AndroidUpdates(Activity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void open() {
        activity.runOnUiThread(() -> {
            if (busy || activity.isFinishing() || activity.isDestroyed()) return;
            new AlertDialog.Builder(activity)
                    .setTitle("Android updates")
                    .setMessage("Check for a newer version of Character Creator.")
                    .setPositiveButton("Check for updates", (dialog, which) -> check())
                    .setNegativeButton("Close", null)
                    .show();
        });
    }

    private void check() {
        run("Checking for updates…", () -> {
            ByteArrayOutputStream metadata = new ByteArrayOutputStream();
            fetch("update.json", metadata, 4096, null);
            JSONObject update = new JSONObject(new String(metadata.toByteArray(), StandardCharsets.UTF_8));
            int version = update.getInt("versionCode");
            PackageInfo installed = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            if (version <= PackageInfoCompat.getLongVersionCode(installed)) {
                return () -> message("You're using the latest version.");
            }
            String checksum = update.getString("sha256");
            if (!checksum.matches("[a-f0-9]{64}")) throw new IOException("Invalid APK checksum");
            return () -> new AlertDialog.Builder(activity)
                    .setTitle("Update available")
                    .setMessage("Character Creator " + update.optString("versionName", String.valueOf(version)))
                    .setPositiveButton("Download & install", (dialog, which) -> download(version, checksum))
                    .setNegativeButton("Cancel", null)
                    .show();
        });
    }

    private void download(int version, String checksum) {
        run("Downloading update…", () -> {
            File directory = new File(activity.getCacheDir(), "updates");
            if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create update cache");
            File temporary = File.createTempFile("update-", ".tmp", directory);
            try {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (FileOutputStream output = new FileOutputStream(temporary)) {
                    fetch("character-creator-" + version + ".apk", output, MAX_APK_BYTES, digest);
                }
                StringBuilder actual = new StringBuilder();
                for (byte value : digest.digest()) actual.append(String.format(Locale.ROOT, "%02x", value & 0xff));
                if (!checksum.contentEquals(actual)) throw new IOException("APK checksum mismatch");

                PackageInfo candidate = activity.getPackageManager().getPackageArchiveInfo(temporary.getPath(), 0);
                if (candidate == null || !activity.getPackageName().equals(candidate.packageName)
                        || PackageInfoCompat.getLongVersionCode(candidate) != version) {
                    throw new IOException("APK package or version mismatch");
                }
                File apk = new File(directory, "character-creator.apk");
                if (!temporary.renameTo(apk)) throw new IOException("Cannot save verified APK");
                return () -> requestInstall(apk);
            } finally {
                temporary.delete();
            }
        });
    }

    private void requestInstall(File apk) {
        try {
            if (activity.getPackageManager().canRequestPackageInstalls()) {
                Intent install = new Intent(Intent.ACTION_VIEW);
                Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", apk);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                activity.startActivity(install);
                return;
            }
            new AlertDialog.Builder(activity)
                    .setTitle("Allow Character Creator to install updates")
                    .setMessage("Enable installs from Character Creator in Android settings, then return to continue.")
                    .setPositiveButton("Open settings", (dialog, which) -> {
                        try {
                            pendingInstall = apk;
                            activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName())), INSTALL_PERMISSION);
                        } catch (RuntimeException error) {
                            pendingInstall = null;
                            message("Android couldn't open the installation settings.");
                        }
                    })
                    .setNegativeButton("Cancel", null)
                    .show();
        } catch (RuntimeException error) {
            message("Android couldn't open the installer.");
        }
    }

    void onActivityResult(int requestCode) {
        if (requestCode != INSTALL_PERMISSION || pendingInstall == null) return;
        File apk = pendingInstall;
        pendingInstall = null;
        if (activity.getPackageManager().canRequestPackageInstalls()) requestInstall(apk);
        else message("Installation permission was not granted.");
    }

    private void run(String status, UpdateTask task) {
        busy = true;
        Toast.makeText(activity, status, Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            Runnable result;
            try {
                result = task.run();
            } catch (Exception error) {
                Log.w("AndroidUpdates", status, error);
                result = () -> message("Couldn't complete the update. Check your connection and try again.");
            }
            Runnable completed = result;
            activity.runOnUiThread(() -> {
                busy = false;
                if (!activity.isFinishing() && !activity.isDestroyed()) completed.run();
            });
        }, "character-creator-update").start();
    }

    private void message(String text) {
        new AlertDialog.Builder(activity).setTitle("Android updates")
                .setMessage(text).setPositiveButton("OK", null).show();
    }

    private static void fetch(String path, OutputStream output, int limit, MessageDigest digest) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(BASE_URL + path).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(15000);
        try {
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IOException("Download unavailable");
            try (InputStream input = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > limit) throw new IOException("Download exceeds size limit");
                    if (digest != null) digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                }
            }
        } finally {
            connection.disconnect();
        }
    }

    private interface UpdateTask {
        Runnable run() throws Exception;
    }
}
