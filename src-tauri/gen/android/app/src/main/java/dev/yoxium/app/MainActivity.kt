package dev.yoxium.app

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.provider.MediaStore
import android.provider.DocumentsContract
import android.content.ContentValues
import android.os.Environment
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.activity.enableEdgeToEdge
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File

/** Activity owns the WebView; playback and its notification belong to PlaybackService. */
class MainActivity : TauriActivity() {
  companion object {
    @Volatile var instance: MainActivity? = null
    private val authRequests = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    fun authClosed(label: String) { authRequests.remove(label) }
    private val backgroundAuth = mutableMapOf<String, WebView>()
    private val waiting = mutableListOf<JSONObject>()
    @Volatile private var downloadFolderResult: String? = "__IDLE__"
    private val downloadFolderRequest = 7402
    @JvmStatic fun startDownloadFolderPicker(value: String) {
      val activity = instance ?: return
      activity.runOnUiThread {
        downloadFolderResult = "__PENDING__"
        activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }, downloadFolderRequest)
      }
    }
    @JvmStatic fun pollDownloadFolderPicker(): String = downloadFolderResult ?: "__PENDING__"
    @JvmStatic fun audioCommand(command: String) {
      val activity = instance ?: return
      activity.runOnUiThread {
        val data = JSONObject(command)
        val service = PlaybackService.instance
        if (service != null) service.command(data)
        else { waiting.add(data); activity.startService(Intent(activity, PlaybackService::class.java)) }
      }
    }
    fun playbackReady(service: PlaybackService) {
      val pending = waiting.toList(); waiting.clear(); pending.forEach { service.command(it) }
    }
    fun audioState(state: JSONObject) { instance?.emit("yoxium-android-audio", state) }
    fun mediaAction(action: String) { instance?.emit("yoxium-media-action", action) }
    @JvmStatic fun openAuth(payload: String) {
      val activity = instance ?: return
      authRequests.add(JSONObject(payload).getString("label"))
      activity.runOnUiThread {
        val request = JSONObject(payload)
        if (request.getString("label") == "sp-refresh") {
          backgroundAuth.remove("sp-refresh")?.destroy()
          val web = WebView(activity)
          web.settings.javaScriptEnabled = true; web.settings.domStorageEnabled = true
          val script = request.getString("script")
          if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(web,script,setOf("https://open.spotify.com"))
          web.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String?, icon: android.graphics.Bitmap?) {
              if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) view.evaluateJavascript(script,null)
            }
          }
          backgroundAuth["sp-refresh"] = web; web.loadUrl(request.getString("url"))
        } else activity.startActivity(Intent(activity, AuthActivity::class.java).putExtra("request", payload))
      }
    }
    @JvmStatic fun closeAuth(label: String) { AuthActivity.close(label); instance?.runOnUiThread { backgroundAuth.remove(label)?.destroy(); authClosed(label) } }
    @JvmStatic fun isAuthOpen(label: String): Boolean = authRequests.contains(label) || AuthActivity.isOpen(label)
    @JvmStatic fun getAuthCookies(label: String, url: String): String? = AuthActivity.cookies(label, url)
    @JvmStatic fun installApk(filePath: String): Boolean {
      val activity = instance ?: return false
      val apk = File(filePath)
      if (!apk.isFile || !apk.canonicalPath.startsWith(activity.cacheDir.canonicalPath + File.separator)) return false
      if (activity.packageManager.getPackageArchiveInfo(apk.canonicalPath,0)?.packageName != activity.packageName) return false
      activity.getSharedPreferences("updates", MODE_PRIVATE).edit().putString("pending_apk",apk.canonicalPath).apply()
      activity.runOnUiThread {
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
          activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
        } else activity.continueInstall()
      }
      // Permission UI is a pending install, not a failed download.
      return true
    }
    @JvmStatic fun saveDownload(bytes: ByteArray, requestedName: String, mimeType: String, folderUri: String): String {
      val activity = instance ?: throw IllegalStateException("Activity is unavailable")
      val safeName = requestedName.substringAfterLast('/').substringAfterLast('\\').replace(Regex("[\\u0000-\\u001f]"), "_")
      if (safeName.isBlank()) throw IllegalArgumentException("Invalid download filename")
      if (folderUri.isNotBlank()) {
        val resolver = activity.contentResolver
        val tree = Uri.parse(folderUri)
        val parent = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        val uri = DocumentsContract.createDocument(resolver, parent, mimeType, safeName)
          ?: throw IllegalStateException("Could not create file in selected folder")
        try {
          resolver.openOutputStream(uri)?.use { it.write(bytes) }
            ?: throw IllegalStateException("Could not open file in selected folder")
          return uri.toString()
        } catch (error: Throwable) { resolver.delete(uri, null, null); throw error }
      }
      if (Build.VERSION.SDK_INT >= 29) {
        val resolver = activity.contentResolver
        val values = ContentValues().apply {
          put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
          put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
          put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/Yoxium")
          put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
          ?: throw IllegalStateException("Could not create download")
        try {
          resolver.openOutputStream(uri)?.use { it.write(bytes) }
            ?: throw IllegalStateException("Could not open download")
          values.clear(); values.put(MediaStore.MediaColumns.IS_PENDING, 0)
          resolver.update(uri, values, null, null)
          return "Download/Yoxium/$safeName"
        } catch (error: Throwable) {
          resolver.delete(uri, null, null)
          throw error
        }
      }
      val directory = File(activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Yoxium")
      if (!directory.exists() && !directory.mkdirs()) throw IllegalStateException("Could not create download folder")
      var output = File(directory, safeName)
      var suffix = 1
      while (output.exists()) {
        val stem = safeName.substringBeforeLast('.', safeName)
        val extension = safeName.substringAfterLast('.', "").let { if (it == safeName) "" else ".$it" }
        output = File(directory, "$stem ($suffix)$extension"); suffix++
      }
      output.writeBytes(bytes)
      return output.absolutePath
    }
    // Retained for compatibility; Media3 now publishes the actual playback state.
    @JvmStatic fun updateMediaNotification(title:String, artist:String, cover:String, duration:Long, position:Long, playing:Boolean) {}
    @JvmStatic fun clearMediaNotification() {}
  }
  private var webViewRef: WebView? = null
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == downloadFolderRequest) {
      val uri = data?.data
      if (resultCode == RESULT_OK && uri != null) {
        val flags = data.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        try { contentResolver.takePersistableUriPermission(uri, flags) } catch (_: SecurityException) {}
        MainActivity.downloadFolderResult = uri.toString()
      } else MainActivity.downloadFolderResult = "__CANCELLED__"
    }
  }
  override fun onCreate(savedInstanceState: Bundle?) {
    instance = this; enableEdgeToEdge(); super.onCreate(savedInstanceState)
    window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(android.graphics.Color.BLACK))
    window.decorView.setBackgroundColor(android.graphics.Color.BLACK)
    if (Build.VERSION.SDK_INT >= 29) { window.isNavigationBarContrastEnforced = false; window.isStatusBarContrastEnforced = false }
    WindowInsetsControllerCompat(window,window.decorView).apply { isAppearanceLightStatusBars = false; isAppearanceLightNavigationBars = false }
    onBackPressedDispatcher.addCallback(this,object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        webViewRef?.evaluateJavascript("(function(){if(location.hash && location.hash !== '#/' && location.hash !== '#'){history.back();return false;}return true;})()") { root -> if(root == "true") moveTaskToBack(true) }
      }
    })
  }
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView); webViewRef = webView
    webView.settings.mediaPlaybackRequiresUserGesture = false
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val root = ViewCompat.getRootWindowInsets(view) ?: insets
      val bars = root.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val keyboard = root.getInsets(WindowInsetsCompat.Type.ime())
      (view.layoutParams as? android.view.ViewGroup.MarginLayoutParams)?.let { params ->
        params.setMargins(bars.left,bars.top,bars.right,maxOf(bars.bottom,keyboard.bottom))
        view.layoutParams = params
      }
      WindowInsetsCompat.CONSUMED
    }
    ViewCompat.requestApplyInsets(webView)
  }
  fun emit(name: String, detail: Any) {
    val encoded = if(detail is JSONObject) detail.toString() else JSONObject.quote(detail.toString())
    runOnUiThread { webViewRef?.evaluateJavascript("window.dispatchEvent(new CustomEvent(${JSONObject.quote(name)}, {detail:$encoded}));",null) }
  }
  private fun continueInstall() {
    val prefs = getSharedPreferences("updates", MODE_PRIVATE)
    val path = prefs.getString("pending_apk", null) ?: return
    if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) return
    val file = File(path)
    prefs.edit().remove("pending_apk").apply()
    if (!file.isFile || !file.canonicalPath.startsWith(cacheDir.canonicalPath + File.separator)) return
    val info = packageManager.getPackageArchiveInfo(path, 0) ?: return
    if (info.packageName != packageName) return
    startActivity(Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(FileProvider.getUriForFile(this@MainActivity,"$packageName.fileprovider", file), "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    })
  }
  override fun onResume() { super.onResume(); continueInstall(); PlaybackService.instance?.command(JSONObject().put("action","state")) }
  override fun onDestroy() { if (instance === this) instance = null; webViewRef = null; super.onDestroy() }
}
