package it.klark.app

import android.app.Application
import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Diario di bordo: cosa fa il servizio di ascolto, cosa sente, eventuali errori/crash. */
object KlarkLog {
    private var file: File? = null
    private var crashFile: File? = null
    private val lines = ArrayDeque<String>()
    @Volatile var lastHeard = ""

    fun init(c: Context) {
        file = File(c.filesDir, "klark_log.txt")
        crashFile = File(c.filesDir, "klark_crash.txt")
        try {
            file?.takeIf { it.exists() }?.readLines()?.takeLast(60)?.forEach { lines.addLast(it) }
        } catch (e: Exception) { }
    }

    private fun now(): String = SimpleDateFormat("dd/MM HH:mm:ss", Locale.ITALY).format(Date())

    @Synchronized
    fun add(msg: String) {
        lines.addLast(now() + "  " + msg)
        while (lines.size > 80) lines.removeFirst()
        try { file?.writeText(lines.joinToString("\n")) } catch (e: Exception) { }
    }

    fun crash(e: Throwable) {
        try { crashFile?.writeText(now() + "\n" + Log.getStackTraceString(e).take(4000)) } catch (x: Exception) { }
        add("CRASH: " + e.javaClass.simpleName + ": " + (e.message ?: ""))
    }

    @Synchronized
    fun json(): JSONObject {
        val arr = JSONArray()
        lines.toList().takeLast(30).forEach { arr.put(it) }
        val crash = try { crashFile?.takeIf { it.exists() }?.readText()?.take(1500) ?: "" } catch (e: Exception) { "" }
        return JSONObject().put("lines", arr).put("crash", crash).put("lastHeard", lastHeard)
    }
}

/** Applicazione: registra i crash nel diario così possiamo capire cosa è successo. */
class KlarkApp : Application() {
    override fun onCreate() {
        super.onCreate()
        KlarkLog.init(this)
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            KlarkLog.crash(e)
            previous?.uncaughtException(t, e)
        }
    }
}
