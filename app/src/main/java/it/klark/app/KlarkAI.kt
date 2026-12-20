package it.klark.app

import android.app.DownloadManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.StatFs
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * Gestione del cervello IA dal lato dell'app: download dei modelli, scelta, stato,
 * e "telefono" verso il processo separato dove gira davvero il modello (KlarkAIService).
 * Modelli Qwen 2.5 (licenza Apache 2.0), gratuiti, sul telefono, anche offline.
 */
object KlarkAI {

    class Model(val id: String, val file: String, val url: String, val minSize: Long, val label: String)

    val MODELS = listOf(
        Model(
            "fast", "klark-ai-fast.task",
            "https://huggingface.co/litert-community/Qwen2.5-0.5B-Instruct/resolve/main/Qwen2.5-0.5B-Instruct_multi-prefill-seq_q8_ekv1280.task",
            400_000_000L, "Veloce · 0,5 GB"
        ),
        Model(
            "full", "klark-ai.task",
            "https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct/resolve/main/Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv1280.task",
            1_000_000_000L, "Completo · 1,6 GB"
        ),
    )

    private fun dir(ctx: Context): File = ctx.getExternalFilesDir(null) ?: ctx.filesDir
    private fun model(id: String) = MODELS.firstOrNull { it.id == id } ?: MODELS[0]
    private fun file(ctx: Context, m: Model) = File(dir(ctx), m.file)
    private fun part(ctx: Context, m: Model) = File(dir(ctx), m.file + ".part")
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("klark", Context.MODE_PRIVATE)

    // ---------------- Modelli ----------------

    fun installed(ctx: Context, m: Model): Boolean {
        finishDownloads(ctx)
        val f = file(ctx, m)
        return f.exists() && f.length() > m.minSize
    }

    fun active(ctx: Context): Model? {
        val chosen = model(prefs(ctx).getString("ai_model", "fast") ?: "fast")
        if (installed(ctx, chosen)) return chosen
        return MODELS.firstOrNull { installed(ctx, it) }
    }

    fun installed(ctx: Context): Boolean = active(ctx) != null

    fun select(ctx: Context, id: String) {
        prefs(ctx).edit().putString("ai_model", id).apply()
    }

    /** GPU solo se l'utente non l'ha disattivata e non ha già fatto crashare il cervello. */
    private fun useGpu(ctx: Context): Boolean =
        prefs(ctx).getBoolean("ai_gpu", true) && prefs(ctx).getString("ai_gpu_state", "") != "failed"

    fun setGpu(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean("ai_gpu", on).putString("ai_gpu_state", "").apply()
    }

    fun startDownload(ctx: Context, id: String): String {
        val m = model(id)
        if (installed(ctx, m)) return JSONObject().put("ok", true).put("msg", "installed").toString()
        val free = StatFs(dir(ctx).absolutePath).availableBytes
        if (free < m.minSize * 1.3) return JSONObject().put("ok", false).put("msg", "no_space").put("free", free).toString()
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        part(ctx, m).delete()
        val req = DownloadManager.Request(Uri.parse(m.url))
            .setTitle("Cervello IA di Klark")
            .setDescription(m.label)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(ctx, null, m.file + ".part")
            .setAllowedOverMetered(true)
        val dlId = dm.enqueue(req)
        prefs(ctx).edit().putLong("ai_download_" + m.id, dlId).putString("ai_model", m.id).apply()
        KlarkLog.add("Download cervello IA avviato: " + m.label)
        return JSONObject().put("ok", true).put("msg", "started").toString()
    }

    private fun finishDownloads(ctx: Context) {
        prefs(ctx).getLong("ai_download", -1L).takeIf { it >= 0 }?.let {
            prefs(ctx).edit().putLong("ai_download_full", it).remove("ai_download").apply()
        }
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        for (m in MODELS) {
            val key = "ai_download_" + m.id
            val id = prefs(ctx).getLong(key, -1L)
            if (id < 0) continue
            dm.query(DownloadManager.Query().setFilterById(id))?.use { c ->
                if (c.moveToFirst()) {
                    val status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        val p = part(ctx, m)
                        if (p.exists() && p.length() > m.minSize) {
                            file(ctx, m).delete()
                            p.renameTo(file(ctx, m))
                            KlarkLog.add("Cervello IA installato: " + m.label)
                        }
                        prefs(ctx).edit().remove(key).apply()
                    } else if (status == DownloadManager.STATUS_FAILED) {
                        prefs(ctx).edit().remove(key).apply()
                        KlarkLog.add("Download cervello IA fallito: " + m.label)
                    }
                } else {
                    prefs(ctx).edit().remove(key).apply()
                }
            }
        }
    }

    fun status(ctx: Context): String {
        val o = JSONObject()
        val act = active(ctx)
        o.put("installed", act != null)
        o.put("active", act?.id ?: "")
        o.put("backend", prefs(ctx).getString("ai_backend_used", ""))
        o.put("gpu", prefs(ctx).getBoolean("ai_gpu", true))
        o.put("gpuFailed", prefs(ctx).getString("ai_gpu_state", "") == "failed")
        o.put("lastMs", prefs(ctx).getLong("ai_last_ms", 0L))
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        for (m in MODELS) {
            val mo = JSONObject().put("installed", installed(ctx, m)).put("label", m.label)
            val id = prefs(ctx).getLong("ai_download_" + m.id, -1L)
            if (id >= 0) {
                dm.query(DownloadManager.Query().setFilterById(id))?.use { c ->
                    if (c.moveToFirst()) {
                        val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                        val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                        val pct = if (total > 0) (done * 100 / total).toInt() else 0
                        mo.put("downloading", true).put("progress", pct)
                        o.put("downloading", true).put("progress", pct)
                    }
                }
            }
            o.put(m.id, mo)
        }
        o.put("free", try { StatFs(dir(ctx).absolutePath).availableBytes } catch (e: Exception) { 0L })
        return o.toString()
    }

    fun delete(ctx: Context, id: String) {
        val m = model(id)
        file(ctx, m).delete()
        part(ctx, m).delete()
        KlarkLog.add("Cervello IA eliminato: " + m.label)
    }

    // ---------------- Collegamento al processo del cervello ----------------

    private class Pending(val onPartial: (String) -> Unit, val onDone: (String?, String?) -> Unit)

    private val main = Handler(Looper.getMainLooper())
    private val pending = ConcurrentHashMap<String, Pending>()
    private val queue = ArrayList<Message>()
    @Volatile private var service: Messenger? = null
    @Volatile private var binding = false
    private var appCtx: Context? = null
    private var seq = 0

    private val replyTo = Messenger(Handler(Looper.getMainLooper()) { msg ->
        val d = msg.data
        val id = d.getString("id") ?: ""
        when (msg.what) {
            KlarkAIService.PARTIAL -> pending[id]?.onPartial?.invoke(d.getString("text") ?: "")
            KlarkAIService.DONE -> {
                val ctx = appCtx
                val backend = d.getString("backend") ?: ""
                val err = d.getString("err")
                if (ctx != null && backend.isNotEmpty()) {
                    val e = prefs(ctx).edit().putString("ai_backend_used", backend)
                    if (err == null) e.putString("ai_gpu_state", if (backend == "GPU") "ok" else prefs(ctx).getString("ai_gpu_state", ""))
                    if (id != "warm" && err == null) e.putLong("ai_last_ms", d.getLong("ms"))
                    e.apply()
                }
                if (id == "warm") {
                    KlarkLog.add(if (err == null) "Cervello IA pronto ($backend)" else "Cervello IA non caricato: $err")
                } else {
                    if (err == null) KlarkLog.add("IA: risposta in ${d.getLong("ms") / 100 / 10.0}s ($backend)")
                    else if (err != "cancelled" && err != "busy") KlarkLog.add("Errore cervello IA: $err")
                    pending.remove(id)?.onDone?.invoke(d.getString("text"), err)
                }
            }
        }
        true
    })

    private val conn = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            service = Messenger(binder)
            binding = false
            val q = synchronized(queue) { ArrayList(queue).also { queue.clear() } }
            q.forEach { send(it) }
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            // il processo del cervello si è chiuso (memoria/GPU): l'app continua a funzionare
            service = null
            binding = false
            val ctx = appCtx
            if (ctx != null && prefs(ctx).getString("ai_backend_used", "") == "GPU" && prefs(ctx).getString("ai_gpu_state", "") != "ok") {
                prefs(ctx).edit().putString("ai_gpu_state", "failed").apply()
                KlarkLog.add("Il cervello IA si è chiuso usando la GPU: d'ora in poi userà il processore")
            } else {
                KlarkLog.add("Il cervello IA si è chiuso: lo riavvio alla prossima domanda")
            }
            val all = ArrayList(pending.values)
            pending.clear()
            all.forEach { it.onDone(null, "crash") }
        }
    }

    private fun bind(ctx: Context) {
        appCtx = ctx.applicationContext
        if (service != null || binding) return
        binding = true
        try {
            ctx.applicationContext.bindService(Intent(ctx.applicationContext, KlarkAIService::class.java), conn, Context.BIND_AUTO_CREATE)
        } catch (e: Exception) {
            binding = false
        }
    }

    private fun send(m: Message) {
        val s = service
        if (s == null) {
            synchronized(queue) { queue.add(m) }
            appCtx?.let { bind(it) }
            return
        }
        try { s.send(m) } catch (e: Exception) {
            service = null
            synchronized(queue) { queue.add(m) }
        }
    }

    private fun message(ctx: Context, what: Int, data: Bundle): Message {
        val msg = Message.obtain(null, what)
        msg.data = data
        msg.replyTo = replyTo
        bind(ctx)
        return msg
    }

    /** Carica il modello in anticipo (nel processo separato: sicuro per il resto dell'app). */
    fun warmUp(ctx: Context) {
        val m = active(ctx) ?: return
        main.postDelayed({
            send(message(ctx, KlarkAIService.WARM, Bundle().apply {
                putString("path", file(ctx, m).absolutePath)
                putBoolean("gpu", useGpu(ctx))
            }))
        }, 4000)
    }

    fun cancel(ctx: Context) {
        send(message(ctx, KlarkAIService.CANCEL, Bundle()))
    }

    fun ask(ctx: Context, prompt: String, onPartial: (String) -> Unit, onDone: (String?, String?) -> Unit) {
        val m = active(ctx)
        if (m == null) {
            onDone(null, "not_installed")
            return
        }
        val id = "q" + (++seq) + "_" + System.currentTimeMillis()
        pending[id] = Pending(onPartial, onDone)
        send(message(ctx, KlarkAIService.ASK, Bundle().apply {
            putString("id", id)
            putString("path", file(ctx, m).absolutePath)
            putBoolean("gpu", useGpu(ctx))
            putString("prompt", prompt)
        }))
    }
}
