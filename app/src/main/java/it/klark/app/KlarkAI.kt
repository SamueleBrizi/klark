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
 * Due modelli Qwen 2.5 (licenza Apache 2.0) in formato MediaPipe:
 *  - "fast": 0,5 miliardi di parametri, 0,5 GB → risposte in pochi secondi (consigliato)
 *  - "full": 1,5 miliardi di parametri, 1,6 GB → più intelligente ma più lento
 * Prova prima la scheda grafica (GPU), se non va usa il processore.
 * Le risposte arrivano "a pezzi" mentre il modello scrive, così Klark può iniziare a parlare prima.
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

    @Volatile private var llm: LlmInference? = null
    @Volatile private var loadedId: String? = null
    @Volatile var backend = ""
    @Volatile var busy = false
    @Volatile private var cancelledJob = 0L
    @Volatile private var jobSeq = 0L

    private fun dir(ctx: Context): File = ctx.getExternalFilesDir(null) ?: ctx.filesDir
    private fun model(id: String) = MODELS.firstOrNull { it.id == id } ?: MODELS[0]
    private fun file(ctx: Context, m: Model) = File(dir(ctx), m.file)
    private fun part(ctx: Context, m: Model) = File(dir(ctx), m.file + ".part")
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("klark", Context.MODE_PRIVATE)

    fun installed(ctx: Context, m: Model): Boolean {
        finishDownloads(ctx)
        val f = file(ctx, m)
        return f.exists() && f.length() > m.minSize
    }

    /** Modello in uso: quello scelto, se installato; altrimenti il primo installato. */
    fun active(ctx: Context): Model? {
        val chosen = model(prefs(ctx).getString("ai_model", "fast") ?: "fast")
        if (installed(ctx, chosen)) return chosen
        return MODELS.firstOrNull { installed(ctx, it) }
    }

    fun installed(ctx: Context): Boolean = active(ctx) != null

    fun select(ctx: Context, id: String) {
        prefs(ctx).edit().putString("ai_model", id).apply()
        synchronized(this) {
            if (loadedId != id) {
                try { llm?.close() } catch (e: Exception) { }
                llm = null
                loadedId = null
            }
        }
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
                }
            }
        }
        // compatibilità con la versione precedente (un solo download)
        prefs(ctx).getLong("ai_download", -1L).takeIf { it >= 0 }?.let { prefs(ctx).edit().putLong("ai_download_full", it).remove("ai_download").apply() }
    }

    fun status(ctx: Context): String {
        val o = JSONObject()
        val act = active(ctx)
        o.put("installed", act != null)
        o.put("active", act?.id ?: "")
        o.put("loaded", llm != null)
        o.put("backend", backend)
        o.put("busy", busy)
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        for (m in MODELS) {
            val mo = JSONObject().put("installed", installed(ctx, m)).put("label", m.label)
            val id = prefs(ctx).getLong("ai_download_" + m.id, -1L)
            if (id >= 0) {
                dm.query(DownloadManager.Query().setFilterById(id))?.use { c ->
                    if (c.moveToFirst()) {
                        val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                        val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
                        mo.put("downloading", true)
                        mo.put("progress", if (total > 0) (done * 100 / total).toInt() else 0)
                        o.put("downloading", true)
                        o.put("progress", if (total > 0) (done * 100 / total).toInt() else 0)
                    }
                }
            }
            o.put(m.id, mo)
        }
        o.put("free", try { StatFs(dir(ctx).absolutePath).availableBytes } catch (e: Exception) { 0L })
        return o.toString()
    }

    fun delete(ctx: Context, id: String) {
        synchronized(this) {
            try { llm?.close() } catch (e: Exception) { }
            llm = null
            loadedId = null
        }
        val m = model(id)
        file(ctx, m).delete()
        part(ctx, m).delete()
        KlarkLog.add("Cervello IA eliminato: " + m.label)
    }

    /** Carica il modello (GPU se possibile, altrimenti CPU). Bloccante. */
    @Synchronized
    private fun ensure(ctx: Context): LlmInference {
        val m = active(ctx) ?: throw IllegalStateException("not_installed")
        val cur = llm
        if (cur != null && loadedId == m.id) return cur
        try { cur?.close() } catch (e: Exception) { }
        val path = file(ctx, m).absolutePath
        val t0 = System.currentTimeMillis()
        val created = try {
            backend = "GPU"
            LlmInference.createFromOptions(
                ctx.applicationContext,
                LlmInference.LlmInferenceOptions.builder()
                    .setModelPath(path)
                    .setMaxTokens(1024)
                    .setPreferredBackend(LlmInference.Backend.GPU)
                    .build()
            )
        } catch (t: Throwable) {
            KlarkLog.add("GPU non disponibile per l'IA (${t.javaClass.simpleName}), uso il processore")
            backend = "CPU"
            LlmInference.createFromOptions(
                ctx.applicationContext,
                LlmInference.LlmInferenceOptions.builder()
                    .setModelPath(path)
                    .setMaxTokens(1024)
                    .setPreferredBackend(LlmInference.Backend.CPU)
                    .build()
            )
        }
        llm = created
        loadedId = m.id
        KlarkLog.add("Cervello IA pronto (${m.label}, $backend) in ${(System.currentTimeMillis() - t0) / 1000}s")
        return created
    }

    /** Carica il modello in anticipo, così la prima domanda non aspetta. */
    fun warmUp(ctx: Context) {
        if (!installed(ctx)) return
        Thread {
            try { ensure(ctx) } catch (t: Throwable) { KlarkLog.add("Preriscaldamento IA fallito: " + (t.message ?: "")) }
        }.start()
    }

    /** Annulla la risposta in corso (i pezzi successivi vengono ignorati). */
    fun cancel() {
        cancelledJob = jobSeq
    }

    /**
     * Genera la risposta inviando i pezzi man mano (onPartial) e alla fine onDone.
     * Se il cervello sta già lavorando a un'altra domanda risponde subito "busy".
     */
    fun ask(ctx: Context, prompt: String, onPartial: (String) -> Unit, onDone: (String?, String?) -> Unit) {
        if (busy) {
            onDone(null, "busy")
            return
        }
        busy = true
        val job = ++jobSeq
        Thread {
            try {
                val model = ensure(ctx)
                val sb = StringBuilder()
                val t0 = System.currentTimeMillis()
                val future = model.generateResponseAsync(prompt) { partial, done ->
                    if (partial != null) sb.append(partial)
                    if (cancelledJob < job) onPartial(sb.toString())
                    if (done) {
                        busy = false
                        KlarkLog.add("IA: risposta in ${(System.currentTimeMillis() - t0) / 100 / 10.0}s ($backend)")
                        if (cancelledJob < job) onDone(sb.toString(), null)
                    }
                }
                future.get()
            } catch (t: Throwable) {
                busy = false
                KlarkLog.add("Errore cervello IA: " + t.javaClass.simpleName + " " + (t.message ?: ""))
                onDone(null, t.message ?: "error")
            }
        }.start()
    }
}
