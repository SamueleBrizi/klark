package it.klark.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

/**
 * Schermata di Klark: ospita l'interfaccia HUD (HTML/JS in assets/web) e collega
 * il "cervello" JavaScript alle funzioni native (voce, telefono, ascolto continuo).
 */
private const val REQ_VOICE_ZIP = 4711

class MainActivity : Activity(), BridgeHost {

    lateinit var web: WebView
    override lateinit var voice: VoiceIO
    override lateinit var device: DeviceActions
    override val context: Context get() = this
    override val inService = false

    private var pageReady = false
    private var pendingWake = false
    @Volatile private var wokeBg = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Si mostra anche sopra la schermata di blocco e accende lo schermo
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        val bg = Color.parseColor("#02060B")
        window.statusBarColor = bg
        window.navigationBarColor = bg

        // Serve i file locali da un indirizzo https "finto": così funzionano i moduli JS e le richieste web
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", KlarkUpdate.pathHandler(this))
            .build()

        web = WebView(this)
        web.setBackgroundColor(bg)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == "appassets.androidplatform.net") return false
                device.openUri(request.url.toString())
                return true
            }
        }
        web.webChromeClient = WebChromeClient()
        setContentView(web)

        voice = VoiceIO(this) { code -> js(code) }
        device = DeviceActions(this) { this }
        web.addJavascriptInterface(KlarkBridge(this), "KlarkNative")

        KlarkBus.onWake = { triggerWakeInPage(false) }
        KlarkBus.onState = { s -> js("window.Klark&&Klark.native.onWakeState(" + JSONObject.quote(s) + ")") }
        KlarkBus.onCalibration = { t -> js("window.Klark&&Klark.native.onCalibration(" + JSONObject.quote(t) + ")") }
        KlarkBus.onHeard = { t -> js("window.Klark&&Klark.native.onHeard(" + JSONObject.quote(t) + ")") }

        handleIntent(intent)
        web.loadUrl("https://appassets.androidplatform.net/assets/web/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(i: Intent?) {
        if (i == null) return
        val wake = i.getBooleanExtra("klark_wake", false) || i.action == Intent.ACTION_ASSIST
        if (wake) {
            i.removeExtra("klark_wake")
            triggerWakeInPage(true)
        }
    }

    private fun triggerWakeInPage(fromBackground: Boolean) {
        wokeBg = fromBackground
        if (pageReady) js("Klark.native.onWake($fromBackground)") else pendingWake = true
    }

    override fun onPageReady() {
        pageReady = true
        if (pendingWake) {
            pendingWake = false
            js("Klark.native.onWake(true)")
        }
    }

    override fun js(code: String) {
        runOnUiThread {
            if (::web.isInitialized) web.evaluateJavascript(code, null)
        }
    }

    override fun wokeFromBackground(): Boolean = wokeBg

    override fun goBackground() {
        wokeBg = false
        moveTaskToBack(true)
    }

    override fun keepScreenOn(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun pickVoiceZip(): Boolean {
        return try {
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream"))
            @Suppress("DEPRECATION")
            startActivityForResult(i, REQ_VOICE_ZIP)
            true
        } catch (e: Exception) { false }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQ_VOICE_ZIP) return
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) { js("Klark.native.onVoiceImport('{\"ok\":false,\"error\":\"annullato\"}')"); return }
        js("Klark.native.onVoiceImport('{\"ok\":null}')")
        kotlin.concurrent.thread {
            val r = KlarkVoice.importZip(this, uri)
            runOnUiThread { js("Klark.native.onVoiceImport(" + org.json.JSONObject.quote(r) + ")") }
        }
    }

    override fun requestPermissions() {
        device.requestPermissions(this)
    }

    fun dismissKeyguard(then: () -> Unit) {
        val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (km.isKeyguardLocked) {
            km.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                override fun onDismissSucceeded() {
                    then()
                }
            })
        } else {
            then()
        }
    }

    private val onUpdate: (String) -> Unit = { r ->
        if (r == "web_updated") {
            pageReady = false
            if (::web.isInitialized) web.reload()
        } else js("window.Klark&&Klark.native.onUpdate&&Klark.native.onUpdate('$r')")
    }

    override fun onResume() {
        super.onResume()
        KlarkUpdate.listeners.add(onUpdate)
        KlarkUpdate.check(this, false)
        KlarkBus.activityVisible = true
        js("window.Klark&&Klark.native.onVisibility(true)")
    }

    override fun onPause() {
        KlarkUpdate.listeners.remove(onUpdate)
        KlarkBus.activityVisible = false
        super.onPause()
    }

    override fun onStop() {
        super.onStop()
        voice.stopListening()
        js("window.Klark&&Klark.native.onVisibility(false)")
        WakeWordService.instance?.resumeWake()
    }

    override fun onDestroy() {
        KlarkBus.onWake = null
        KlarkBus.onState = null
        KlarkBus.onCalibration = null
        KlarkBus.onHeard = null
        voice.shutdown()
        web.destroy()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        js("Klark.native.onPermissions(" + JSONObject.quote(device.permissionStatus()) + ")")
    }

    @Deprecated("Gestito dalla pagina")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        js("Klark.native.onBack()")
    }
}
