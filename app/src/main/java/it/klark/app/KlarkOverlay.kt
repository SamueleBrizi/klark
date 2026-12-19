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

    val isShowing: Boolean get() = container != null

    fun show(web: WebView) {
        if (container != null) return
        if (!Settings.canDrawOverlays(ctx)) return
        val c = FrameLayout(ctx)
        (web.parent as? ViewGroup)?.removeView(web)
        c.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        val height = (ctx.resources.displayMetrics.density * 210).toInt()
        val p = WindowManager.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            height,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.TRANSLUCENT
        )
        p.gravity = Gravity.BOTTOM
        try {
            wm.addView(c, p)
            container = c
            params = p
        } catch (e: Exception) {
            c.removeView(web)
        }
    }

    fun hide() {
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
