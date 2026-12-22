package it.klark.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

/**
 * Il cervello di Klark che vive DENTRO il servizio di ascolto.
 * Quando lo chiami ad app chiusa (o a schermo spento) la conversazione avviene qui:
 * ascolta, capisce, risponde a voce ed esegue i comandi, senza aprire l'app.
 * Usa lo stesso codice JavaScript dell'app (pagina overlay.html).
 */
class ServiceBrain(private val service: WakeWordService) : BridgeHost {

    override val context: Context = service
    override val inService = true
    override val voice: VoiceIO
    override val device: DeviceActions

    private val main = Handler(Looper.getMainLooper())
    private val overlay = KlarkOverlay(service)
    private var web: WebView? = null
    private var ready = false
    private var pendingWake = false

    init {
        voice = VoiceIO(service) { code -> js(code) }
        device = DeviceActions(service) { null }
        createWebView()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", KlarkUpdate.pathHandler(service))
            .build()
        val w = WebView(service)
        w.setBackgroundColor(Color.TRANSPARENT)
        with(w.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == "appassets.androidplatform.net") return false
                device.openUri(request.url.toString())
                return true
            }
        }
        w.addJavascriptInterface(KlarkBridge(this), "KlarkNative")
        w.loadUrl("https://appassets.androidplatform.net/assets/web/overlay.html")
        web = w
        main.post { overlay.attachHidden(w) }
        if (!android.provider.Settings.canDrawOverlays(service)) {
            KlarkLog.add("ATTENZIONE: manca 'Mostra sopra altre app', ad app chiusa la conversazione può non partire")
        }
    }

    /** Chiamato quando senti "Klark" e l'app non è in primo piano. */
    fun startSession() {
        inSession = true
        main.post {
            web?.let {
                it.onResume()
                it.resumeTimers()
                overlay.show(it)
            }
            if (ready) js("Klark.native.onWake(true)") else pendingWake = true
        }
    }

    override fun js(code: String) {
        main.post { web?.evaluateJavascript(code, null) }
    }

    override fun onPageReady() {
        KlarkLog.add("Pagina del cervello vocale caricata")
        ready = true
        if (pendingWake) {
            pendingWake = false
            js("Klark.native.onWake(true)")
        }
    }

    override fun wokeFromBackground(): Boolean = true

    override fun goBackground() {
        inSession = false
        main.post { overlay.hide() }
    }

    override fun keepScreenOn(on: Boolean) {
        main.post { overlay.keepScreenOn(on) }
    }

    override fun requestPermissions() {
        try {
            service.startActivity(Intent(service, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) { }
    }

    private var inSession = false
    private val onUpdate: (String) -> Unit = { r -> if (r == "web_updated") reloadWhenIdle() }
    init { KlarkUpdate.listeners.add(onUpdate) }

    /** Nuovi file scaricati: ricarico il cervello appena non sto parlando con l'utente. */
    private fun reloadWhenIdle() {
        main.post {
            if (inSession) { main.postDelayed({ reloadWhenIdle() }, 30000); return@post }
            ready = false
            web?.reload()
            KlarkLog.add("Cervello vocale ricaricato con l'aggiornamento")
        }
    }

    fun destroy() {
        KlarkUpdate.listeners.remove(onUpdate)
        overlay.destroy()
        voice.shutdown()
        web?.destroy()
        web = null
    }
}
