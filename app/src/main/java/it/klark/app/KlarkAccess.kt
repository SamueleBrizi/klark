package it.klark.app

import android.accessibilityservice.AccessibilityService
import android.os.Bundle
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * "Mani" di Klark: quando ha aperto una chat (WhatsApp, Telegram, Instagram, Messenger)
 * scrive il testo, se serve, e preme INVIA al posto tuo. Si attiva solo per pochi secondi
 * dopo un tuo comando e solo nell'app indicata: non legge e non tocca nient'altro.
 * Va abilitato una volta in Impostazioni → Accessibilità → App installate → Klark.
 */
class KlarkAccess : AccessibilityService() {

    class Job(val pkgs: Set<String>, var text: String?, val until: Long)

    companion object {
        @Volatile var instance: KlarkAccess? = null
        @Volatile private var job: Job? = null

        val enabled: Boolean get() = instance != null

        /** Prepara un invio automatico: entro 15 secondi, nell'app indicata. text = null se il testo è già scritto. */
        fun arm(pkgs: Set<String>, text: String?) {
            job = Job(pkgs, text?.takeIf { it.isNotBlank() }, SystemClock.elapsedRealtime() + 15000)
        }

        private val SEND_IDS = listOf("com.whatsapp:id/send", "com.whatsapp.w4b:id/send")
        private val SEND_WORDS = Regex("^(invia|send|invio|manda)$", RegexOption.IGNORE_CASE)
    }

    override fun onServiceConnected() {
        instance = this
        KlarkLog.add("Invio automatico attivo (accessibilità)")
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onInterrupt() {}

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val j = job ?: return
        if (SystemClock.elapsedRealtime() > j.until) {
            job = null
            return
        }
        val root = rootInActiveWindow ?: return
        val pkg = root.packageName?.toString() ?: return
        if (pkg !in j.pkgs) return

        // 1) se il testo non è già nella casella, lo scrivo
        val t = j.text
        if (t != null) {
            val box = findEditable(root) ?: return
            val args = Bundle()
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, t)
            if (box.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) j.text = null
            return // aspetto che compaia il tasto invia
        }

        // 2) premo INVIA
        val send = findSend(root) ?: return
        if (clickNode(send)) {
            job = null
            KlarkLog.add("Messaggio inviato automaticamente in $pkg")
        }
    }

    private fun findEditable(n: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (n.isEditable && n.isVisibleToUser) return n
        for (i in 0 until n.childCount) {
            val c = n.getChild(i) ?: continue
            val r = findEditable(c)
            if (r != null) return r
        }
        return null
    }

    private fun findSend(root: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        for (id in SEND_IDS) {
            root.findAccessibilityNodeInfosByViewId(id)?.firstOrNull { it.isVisibleToUser }?.let { return it }
        }
        return findByLabel(root)
    }

    private fun findByLabel(n: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        val label = (n.contentDescription ?: n.text)?.toString()?.trim() ?: ""
        if (label.isNotEmpty() && SEND_WORDS.matches(label) && n.isVisibleToUser && !n.isEditable) return n
        for (i in 0 until n.childCount) {
            val c = n.getChild(i) ?: continue
            val r = findByLabel(c)
            if (r != null) return r
        }
        return null
    }

    private fun clickNode(n: AccessibilityNodeInfo): Boolean {
        var cur: AccessibilityNodeInfo? = n
        var depth = 0
        while (cur != null && depth < 5) {
            if (cur.isClickable) return cur.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            cur = cur.parent
            depth++
        }
        return false
    }
}
