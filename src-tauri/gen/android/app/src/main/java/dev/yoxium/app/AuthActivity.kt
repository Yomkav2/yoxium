package dev.yoxium.app

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.Button
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.lang.ref.WeakReference

/** Separate auth WebView: it never receives Tauri IPC or a JavascriptInterface. */
class AuthActivity : Activity() {
  companion object {
    private val windows = mutableMapOf<String, WeakReference<AuthActivity>>()
    fun isOpen(label: String) = synchronized(windows) { windows[label]?.get() != null }
    fun close(label: String) { synchronized(windows) { windows[label]?.get() }?.let { it.runOnUiThread { it.finish() } } }
    fun cookies(label: String, url: String): String? {
      val activity = synchronized(windows) { windows[label]?.get() } ?: return null
      val sources = if (label == "vk-auth") listOf(url, "https://vk.ru/") else listOf(url)
      val cookies = linkedMapOf<String, String>()
      sources.forEach { source ->
        CookieManager.getInstance().getCookie(source)?.split(';')?.forEach { part ->
          val cookie = part.trim()
          val name = cookie.substringBefore('=', "")
          if (name.isNotBlank() && cookie.contains('=')) cookies[name] = cookie.substringAfter('=')
        }
      }
      return cookies.entries.joinToString("; ") { "${it.key}=${it.value}" }.takeIf { it.isNotBlank() }
    }
  }
  private lateinit var web: WebView
  private var label = ""
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val request = JSONObject(intent.getStringExtra("request") ?: "{}")
    label = request.getString("label")
    synchronized(windows) { windows[label] = WeakReference(this) }
    val script = request.optString("script")
    val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.BLACK) }
    ViewCompat.setOnApplyWindowInsetsListener(layout) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      view.setPadding(bars.left,bars.top,bars.right,bars.bottom)
      WindowInsetsCompat.CONSUMED
    }
    val back = Button(this).apply { text = "‹  Yoxium"; setTextColor(Color.WHITE); setBackgroundColor(Color.BLACK); setOnClickListener { finish() } }
    layout.addView(back, LinearLayout.LayoutParams(-1,(48 * resources.displayMetrics.density).toInt()))
    web = WebView(this).apply {
      setBackgroundColor(Color.BLACK)
      settings.javaScriptEnabled = true; settings.domStorageEnabled = true
      settings.userAgentString = settings.userAgentString.replace("; wv", "").replace("Version/4.0 ", "")
      CookieManager.getInstance().setAcceptCookie(true)
      CookieManager.getInstance().setAcceptThirdPartyCookies(this,true)
      if (script.isNotEmpty() && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
        WebViewCompat.addDocumentStartJavaScript(this,script,setOf("https://soundcloud.com","https://secure.soundcloud.com","https://open.spotify.com","https://accounts.spotify.com","https://www.deezer.com","https://deezer.com","https://oauth.vk.com","https://music.youtube.com"))
      }
      webViewClient = object : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
          if (script.isNotEmpty() && !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) view.evaluateJavascript(script,null)
        }
        override fun onPageFinished(view: WebView, url: String?) {
          CookieManager.getInstance().flush()
          val uri = url?.let { android.net.Uri.parse(it) }
          if (uri?.host == "127.0.0.1" && uri.path?.let {it.startsWith("/sc-auth") || it.startsWith("/sp-auth") || it.startsWith("/sp-refresh/") || it.startsWith("/yoxi-login") || it.startsWith("/deezer-auth") || it.startsWith("/ytmusic-auth")} == true) finish()
        }
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.url.scheme !in listOf("https","http")
      }
    }
    layout.addView(web, LinearLayout.LayoutParams(-1,0,1f)); setContentView(layout)
    web.loadUrl(request.getString("url"))
  }
  override fun onDestroy() { synchronized(windows) { windows.remove(label) }; MainActivity.authClosed(label); web.destroy(); super.onDestroy() }
}
