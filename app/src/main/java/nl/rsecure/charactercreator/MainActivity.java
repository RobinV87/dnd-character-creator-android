package nl.rsecure.charactercreator;
import android.app.Activity;
import android.os.Bundle;
import android.net.Uri;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.webkit.WebChromeClient;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.JavascriptInterface;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.widget.Toast;
import java.io.IOException;

public class MainActivity extends Activity {
 private WebView web;
 private AndroidUpdates updates;
 private CharacterFiles characterFiles;
 @Override public void onCreate(Bundle state) { super.onCreate(state);
  WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
  FrameLayout content = new FrameLayout(this);
  content.setBackgroundColor(0xff151412);
  web = new WebView(this);
  web.setBackgroundColor(0xff151412);
  content.addView(web, new FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
  // Size the WebView's viewport inside system bars so fixed HTML controls
  // cannot extend into the status bar or navigation area.
  ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
   Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars()
       | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
   view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
   return WindowInsetsCompat.CONSUMED;
  });
  web.setWebChromeClient(new WebChromeClient());
  web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true);
  web.getSettings().setAllowFileAccess(false);
  web.getSettings().setAllowContentAccess(false);
  updates = new AndroidUpdates(this, web);
  web.addJavascriptInterface(updates, "AndroidUpdates");
  characterFiles = new CharacterFiles(this, web);
  web.addJavascriptInterface(characterFiles, "AndroidCharacterFiles");
  web.setWebViewClient(new WebViewClient() {
   @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    if (!isAppUrl(request.getUrl())) return new WebResourceResponse("text/plain", "UTF-8", null);
    String path = request.getUrl().getPath(); if (path == null || path.equals("/")) path="/index.html";
    if (path.contains("..")) return new WebResourceResponse("text/plain", "UTF-8", null);
    String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".json") ? "application/json" : path.endsWith(".webp") ? "image/webp" : "text/html";
    try { return new WebResourceResponse(type, "UTF-8", getAssets().open(path.substring(1))); } catch (IOException e) { return new WebResourceResponse("text/plain", "UTF-8", null); }
   }
   @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
    Uri url = request.getUrl();
    if (isAppUrl(url)) return false;
    if (request.isForMainFrame() && request.hasGesture()
        && "https".equals(url.getScheme()) && "www.paypal.com".equals(url.getHost())
        && url.getPort() == -1 && "/donate/".equals(url.getPath())) {
     try {
      startActivity(new Intent(Intent.ACTION_VIEW, url));
     } catch (ActivityNotFoundException error) {
      Toast.makeText(MainActivity.this, "No app is available to open PayPal.", Toast.LENGTH_SHORT).show();
     }
    }
    return true;
   }
  });
  setContentView(content);
  ViewCompat.requestApplyInsets(content);
  web.loadUrl("https://app.local/index.html");
  handleIncoming(getIntent());
 }
 @Override protected void onNewIntent(Intent intent) {
  super.onNewIntent(intent);
  setIntent(intent);
  handleIncoming(intent);
 }
 private void handleIncoming(Intent intent) {
  if (intent == null) return;
  Uri uri = Intent.ACTION_VIEW.equals(intent.getAction()) ? intent.getData()
      : Intent.ACTION_SEND.equals(intent.getAction()) ? intent.getParcelableExtra(Intent.EXTRA_STREAM) : null;
  if (uri != null && "content".equals(uri.getScheme())) characterFiles.importUri(uri);
 }
 private static boolean isAppUrl(Uri url) {
  return "https".equals(url.getScheme()) && "app.local".equals(url.getHost())
      && (url.getPort() == -1 || url.getPort() == 443);
 }
 @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
  super.onActivityResult(requestCode, resultCode, data);
  updates.onActivityResult(requestCode);
  characterFiles.onActivityResult(requestCode, resultCode, data);
 }
 @Override public void onBackPressed() {
  web.evaluateJavascript(
      "(() => { const dialogs = document.querySelectorAll('dialog[open]'); const dialog = dialogs[dialogs.length - 1];"
      + " if (!dialog) return false;"
      + " const close = dialog.querySelector('#cc-close');"
      + " const previous = dialog.querySelector('#cc-back, #sheet-catalog-back, #inventory-back, #sheet-business-back');"
      + " if (previous || close) (previous || close).click(); else dialog.close(); return true; })()",
      handled -> { if ("false".equals(handled)) super.onBackPressed(); });
 }
}
