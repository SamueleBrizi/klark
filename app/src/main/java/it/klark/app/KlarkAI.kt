package it.klark.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.StatFs
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import org.json.JSONObject
import java.io.File

/**
 * Cervello IA di Klark che gira SUL TELEFONO (gratis, offline, nessun token di altre IA).
 * Modello: Qwen 2.5 da 1,5 miliardi di parametri (licenza Apache 2.0), formato MediaPipe.
 * Si scarica una volta (1,6 GB) dal pannello SISTEMA.
 */
object KlarkAI {
    private const val FILE = "klark-ai.task"
    private const val PART = "klark-ai.part"
    private const val MIN_SIZE = 1_000_000_000L
    const val URL =
        "https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct/resolve/main/Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv1280.task"

    @Volatile private var llm: LlmInference? = null

    private fun dir(ctx: Context): File = ctx.getExternalFilesDir(null) ?: ctx.filesDir
    private fun file(ctx: Context) = File(dir(ctx), FILE)
    private fun part(ctx: Context) = File(dir(ctx), PART)
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("klark", Context.MODE_PRIVATE)

    fun installed(ctx: Context): Boolean {
        finishDownloadIfDone(ctx)
        val f = file(ctx)
        return f.exists() && f.length() > MIN_SIZE
    }

    fun startDownload(ctx: Context): String {
        if (installed(ctx)) return JSONObject().put("ok", true).put("msg", "installed").toString()
        val free = StatFs(dir(ctx).absolutePath).availableBytes
        if (free < 2_000_000_000L) return JSONObject().put("ok", false).put("msg", "no_space").put("free", free).toString()
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        part(ctx).delete()
        val req = DownloadManager.Request(Uri.parse(URL))
            .setTitle("Cervello IA di Klark")
            .setDescription("Modello Qwen 2.5 · 1,6 GB")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(ctx, null, PART)
            .setAllowedOverMetered(true)
        val id = dm.enqueue(req)
        prefs(ctx).edit().putLong("ai_download", id).apply()
        KlarkLog.add("Download cervello IA avviato")
        return JSONObject().put("ok", true).put("msg", "started").toString()
    }

    /** Quando il download è finito rinomina il file parziale. */
    private fun finishDownloadIfDone(ctx: Context) {
        val id = prefs(ctx).getLong("ai_download", -1L)
        if (id < 0) return
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        dm.query(DownloadManager.Query().setFilterById(id))?.use { c ->
            if (!c.moveToFirst()) return
            val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                val p = part(ctx)
                if (p.exists() && p.length() > MIN_SIZE) {
                    file(ctx).delete()
                    p.renameTo(file(ctx))
                    KlarkLog.add("Cervello IA installato")
                }
                prefs(ctx).edit().remove("ai_download").apply()
            } else if (status == DownloadManager.STATUS_FAILED) {
                prefs(ctx).edit().remove("ai_download").apply()
                KlarkLog.add("Download cervello IA fallito")
            }
        }
    }

    fun status(ctx: Context): String {
        val o = JSONObject().put("installed", installed(ctx)).put("loaded", llm != null)
        val id = prefs(ctx).getLong("ai_download", -1L)
        if (id >= 0) {
            val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.query(DownloadManager.Query().setFilterById(id))?.use { c ->
                if (c.moveToFirst()) {
                    val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                    val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                    o.put("downloading", true)
                    o.put("progress", if (total > 0) (done * 100 / total).toInt() else 0)
                }
            }
        }
        o.put("free", try { StatFs(dir(ctx).absolutePath).availableBytes } catch (e: Exception) { 0L })
        return o.toString()
    }

    fun delete(ctx: Context) {
        synchronized(this) {
            try { llm?.close() } catch (e: Exception) { }
            llm = null
        }
        file(ctx).delete()
        part(ctx).delete()
        KlarkLog.add("Cervello IA eliminato")
    }

    /** Risposta del modello (bloccante: chiamare da un thread separato). */
    fun ask(ctx: Context, prompt: String): String = synchronized(this) {
        var model = llm
        if (model == null) {
            if (!installed(ctx)) throw IllegalStateException("not_installed")
            val opts = LlmInference.LlmInferenceOptions.builder()
                .setModelPath(file(ctx).absolutePath)
                .setMaxTokens(1280)
                .build()
            model = LlmInference.createFromOptions(ctx.applicationContext, opts)
            llm = model
            KlarkLog.add("Cervello IA caricato in memoria")
        }
        model!!.generateResponse(prompt)
    }
}
