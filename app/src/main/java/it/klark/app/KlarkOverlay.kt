package it.klark.app

import android.content.Context
import android.graphics.PixelFormat
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebView
import android.widget.FrameLayout

/**
 * Pannellino fluttuante in basso (stile assistente) che compare sopra qualsiasi app
 * mentre Klark parla con te ad app chiusa. Richiede il permesso "Mostra sopra altre app".
 * Senza permesso la conversazione vocale funziona lo stesso, solo senza grafica.
 */
class KlarkOverlay(private val ctx: Context) {

    private val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var container: FrameLayout? = null
    private var params: WindowManager.LayoutParams? = null
    private var panel = false

    val isShowing: Boolean get() = panel

    private fun baseParams(w: Int, h: Int, touchable: Boolean): WindowManager.LayoutParams {
        var flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
        if (!touchable) flags = flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        val p = WindowManager.LayoutParams(w, h, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, flags, PixelFormat.TRANSLUCENT)
        p.gravity = Gravity.BOTTOM
        return p
    }

    /**
     * Tiene la pagina del cervello sempre "agganciata" a una finestra invisibile di 1 pixel:
     * così Android non la congela quando l'app è chiusa e Klark risponde subito.
     */
    fun attachHidden(web: WebView) {
        if (!Settings.canDrawOverlays(ctx)) return
        val c = container ?: FrameLayout(ctx).also { fc ->
            (web.parent as? ViewGroup)?.removeView(web)
            fc.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        }
        val p = baseParams(1, 1, false)
        p.alpha = 0f
        try {
            if (container == null) wm.addView(c, p) else wm.updateViewLayout(c, p)
            container = c
            params = p
            panel = false
        } catch (e: Exception) {
            KlarkLog.add("Finestra nascosta non disponibile: " + (e.message ?: ""))
        }
    }

    /** Mostra il pannellino in basso durante la conversazione. */
    fun show(web: WebView) {
        if (!Settings.canDrawOverlays(ctx)) return
        if (container == null) attachHidden(web)
        val c = container ?: return
        val height = (ctx.resources.displayMetrics.density * 210).toInt()
        val p = baseParams(ViewGroup.LayoutParams.MATCH_PARENT, height, true)
        try {
            wm.updateViewLayout(c, p)
            params = p
            panel = true
        } catch (e: Exception) { }
    }

    /** Nasconde il pannello ma lascia la pagina viva. */
    fun hide() {
        val c = container ?: return
        if (!panel) return
        val p = baseParams(1, 1, false)
        p.alpha = 0f
        try {
            wm.updateViewLayout(c, p)
            params = p
            panel = false
        } catch (e: Exception) { }
    }

    fun destroy() {
        val c = container ?: return
        try { wm.removeView(c) } catch (e: Exception) { }
        c.removeAllViews()
        container = null
        params = null
    }

    fun keepScreenOn(on: Boolean) {
        val c = container ?: return
        val p = params ?: return
        p.flags = if (on) p.flags or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        else p.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON.inv()
        try { wm.updateViewLayout(c, p) } catch (e: Exception) { }
    }
}
