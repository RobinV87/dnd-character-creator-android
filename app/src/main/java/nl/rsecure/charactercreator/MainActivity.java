package nl.rsecure.charactercreator;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.JavascriptInterface;
import android.content.Intent;
import java.io.IOException;

public class MainActivity extends Activity {
 private WebView web;
 @Override public void onCreate(Bundle state) { super.onCreate(state);
  web = new WebView(this); web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true);
  web.addJavascriptInterface(new ShareBridge(), "AndroidShare");
  web.setWebViewClient(new WebViewClient() {
   @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
    if (!"app.local".equals(request.getUrl().getHost())) return new WebResourceResponse("text/plain", "UTF-8", null);
    String path = request.getUrl().getPath(); if (path == null || path.equals("/")) path="/index.html";
    if (path.contains("..")) return new WebResourceResponse("text/plain", "UTF-8", null);
    String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : path.endsWith(".json") ? "application/json" : path.endsWith(".webp") ? "image/webp" : "text/html";
    try { return new WebResourceResponse(type, "UTF-8", getAssets().open(path.substring(1))); } catch (IOException e) { return new WebResourceResponse("text/plain", "UTF-8", null); }
   }
   @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !"app.local".equals(request.getUrl().getHost()); }
  });
  setContentView(web); web.loadUrl("https://app.local/index.html");
 }
 public class ShareBridge { @JavascriptInterface public void share(String data) { Intent intent = new Intent(Intent.ACTION_SEND); intent.setType("application/json"); intent.putExtra(Intent.EXTRA_TEXT, data); startActivity(Intent.createChooser(intent, "Share character JSON")); } }
 @Override public void onBackPressed() { web.evaluateJavascript("document.querySelector('dialog[open]')?.close()", null); }
}
