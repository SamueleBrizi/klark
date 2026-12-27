package it.klark.app

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.net.Uri
import android.os.Build
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.zip.ZipInputStream
import kotlin.concurrent.thread

/**
 * Voci neurali offline (Piper/VITS con sherpa-onnx): naturali, gratis, senza limiti, senza internet.
 * Ogni voce sta in filesDir/voices/<id>/ con: *.onnx, tokens.txt, espeak-ng-data/.
 *  - voci pronte (scaricabili): Riccardo (maschile), Paola (femminile)
 *  - "la mia voce": zip creato con il laboratorio Colab e importato dal telefono
 */
object KlarkVoice {
    data class Preset(val id: String, val name: String, val desc: String, val url: String, val sizeMb: Int)

    val PRESETS = listOf(
        Preset("riccardo", "Riccardo", "Voce maschile italiana, leggera e veloce", "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-it_IT-riccardo-x_low.tar.bz2", 26),
        Preset("paola", "Paola", "Voce femminile italiana, qualità alta", "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-it_IT-paola-medium.tar.bz2", 67),
    )
    const val CUSTOM = "mia"

    private const val PREFS = "klark_voice"
    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun root(ctx: Context) = File(ctx.filesDir, "voices").apply { mkdirs() }
    private fun dir(ctx: Context, id: String) = File(root(ctx), id)

    @Volatile private var engine: OfflineTts? = null
    @Volatile private var engineId: String? = null
    @Volatile private var stopFlag = false
    @Volatile private var track: AudioTrack? = null
    @Volatile var progress = JSONObject()
    private val lock = Any()

    /** Voce neurale scelta ("" = voce di Google). */
    fun selected(ctx: Context): String = prefs(ctx).getString("selected", "") ?: ""

    fun select(ctx: Context, id: String) {
        prefs(ctx).edit().putString("selected", if (id.isNotBlank() && installed(ctx, id)) id else "").apply()
        // la carico subito in sottofondo, così la prima frase è pronta
        if (selected(ctx).isNotBlank()) thread { try { ensure(ctx) } catch (e: Throwable) { KlarkLog.add("Voce neurale: ${e.message}") } }
    }

    private fun modelFile(d: File): File? = d.listFiles()?.firstOrNull { it.name.endsWith(".onnx") }

    fun installed(ctx: Context, id: String): Boolean {
        val d = dir(ctx, id)
        return modelFile(d) != null && File(d, "tokens.txt").exists() && File(d, "espeak-ng-data").isDirectory
    }

    fun status(ctx: Context): String {
        val arr = JSONArray()
        PRESETS.forEach { p ->
            arr.put(JSONObject().put("id", p.id).put("name", p.name).put("desc", p.desc).put("size", p.sizeMb).put("installed", installed(ctx, p.id)))
        }
        arr.put(JSONObject().put("id", CUSTOM).put("name", "La mia voce").put("desc", prefs(ctx).getString("customName", null) ?: "Creata con il laboratorio e importata dal file zip").put("installed", installed(ctx, CUSTOM)).put("custom", true))
        return JSONObject().put("selected", selected(ctx)).put("voices", arr).put("progress", progress).toString()
    }

    // ---------- Scaricare e importare ----------

    fun download(ctx: Context, id: String): String {
        val p = PRESETS.firstOrNull { it.id == id } ?: return "not_found"
        val app = ctx.applicationContext
        val out = File(app.getExternalFilesDir(null), "voice-$id.tar.bz2")
        out.delete()
        val dm = app.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val dl = dm.enqueue(DownloadManager.Request(Uri.parse(p.url)).setTitle("Voce di Klark: ${p.name}").setDestinationUri(Uri.fromFile(out)))
        progress = JSONObject().put("id", id).put("state", "downloading")
        val rx = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != dl) return
                try { app.unregisterReceiver(this) } catch (e: Exception) { }
                progress = JSONObject().put("id", id).put("state", "installing")
                thread {
                    val ok = try { out.inputStream().use { untarBz2(it, dir(app, id)) }; installed(app, id) } catch (e: Throwable) { KlarkLog.add("Voce: errore installazione ${e.message}"); false }
                    out.delete()
                    progress = JSONObject().put("id", id).put("state", if (ok) "done" else "error")
                    if (ok && selected(app).isBlank()) select(app, id)
                }
            }
        }
        val f = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(rx, f, Context.RECEIVER_EXPORTED) else app.registerReceiver(rx, f)
        return "downloading"
    }

    private fun untarBz2(input: InputStream, dest: File) {
        val tmp = File(dest.parentFile, dest.name + ".tmp")
        tmp.deleteRecursively(); tmp.mkdirs()
        TarArchiveInputStream(BZip2CompressorInputStream(input.buffered())).use { tar ->
            var e = tar.nextEntry
            while (e != null) {
                // tolgo la prima cartella (vits-piper-it_IT-xxx/)
                val rel = e.name.substringAfter('/', "")
                if (rel.isNotEmpty()) {
                    val f = File(tmp, rel)
                    if (!f.canonicalPath.startsWith(tmp.canonicalPath)) throw SecurityException("archivio non valido")
                    if (e.isDirectory) f.mkdirs() else { f.parentFile?.mkdirs(); f.outputStream().use { tar.copyTo(it) } }
                }
                e = tar.nextEntry
            }
        }
        dest.deleteRecursively()
        tmp.renameTo(dest)
    }

    /** Importa "la mia voce" dallo zip del laboratorio (model .onnx + tokens.txt + espeak-ng-data). */
    fun importZip(ctx: Context, uri: Uri): String {
        val app = ctx.applicationContext
        val tmp = File(root(app), "$CUSTOM.tmp")
        tmp.deleteRecursively(); tmp.mkdirs()
        try {
            app.contentResolver.openInputStream(uri)?.use { ins ->
                ZipInputStream(ins.buffered()).use { zis ->
                    var e = zis.nextEntry
                    while (e != null) {
                        // accetto sia i file in radice sia dentro una cartella
                        var rel = e.name
                        if (!rel.startsWith("espeak-ng-data") && rel.contains('/') && !rel.substringBefore('/').startsWith("espeak")) rel = rel.substringAfter('/')
                        if (rel.isNotEmpty()) {
                            val f = File(tmp, rel)
                            if (!f.canonicalPath.startsWith(tmp.canonicalPath)) throw SecurityException("zip non valido")
                            if (e.isDirectory) f.mkdirs() else { f.parentFile?.mkdirs(); f.outputStream().use { zis.copyTo(it) } }
                        }
                        e = zis.nextEntry
                    }
                }
            } ?: return JSONObject().put("ok", false).put("error", "file non leggibile").toString()
            // se nello zip manca espeak-ng-data, la prendo da una voce già scaricata
            if (!File(tmp, "espeak-ng-data").isDirectory) {
                val donor = PRESETS.map { dir(app, it.id) }.firstOrNull { File(it, "espeak-ng-data").isDirectory }
                    ?: return JSONObject().put("ok", false).put("error", "scarichi prima la voce Riccardo, poi importi di nuovo").toString()
                File(donor, "espeak-ng-data").copyRecursively(File(tmp, "espeak-ng-data"), true)
            }
            if (modelFile(tmp) == null || !File(tmp, "tokens.txt").exists()) return JSONObject().put("ok", false).put("error", "nello zip mancano il modello .onnx o tokens.txt").toString()
            synchronized(lock) {
                if (engineId == CUSTOM) { engine?.release(); engine = null; engineId = null }
                dir(app, CUSTOM).deleteRecursively()
                tmp.renameTo(dir(app, CUSTOM))
            }
            val name = (modelFile(dir(app, CUSTOM))?.nameWithoutExtension ?: "la mia voce")
            prefs(app).edit().putString("customName", "Importata: $name").apply()
            select(app, CUSTOM)
            return JSONObject().put("ok", true).put("name", name).toString()
        } catch (e: Throwable) {
            tmp.deleteRecursively()
            return JSONObject().put("ok", false).put("error", e.message ?: "errore").toString()
        }
    }

    fun delete(ctx: Context, id: String) {
        synchronized(lock) {
            if (engineId == id) { engine?.release(); engine = null; engineId = null }
            dir(ctx, id).deleteRecursively()
        }
        if (selected(ctx) == id) select(ctx, "")
    }

    // ---------- Parlare ----------

    private fun ensure(ctx: Context): OfflineTts? {
        val id = selected(ctx)
        if (id.isBlank() || !installed(ctx, id)) return null
        synchronized(lock) {
            if (engine != null && engineId == id) return engine
            engine?.release()
            val d = dir(ctx, id)
            val cfg = OfflineTtsConfig(
                model = OfflineTtsModelConfig(
                    vits = OfflineTtsVitsModelConfig(model = modelFile(d)!!.absolutePath, tokens = File(d, "tokens.txt").absolutePath, dataDir = File(d, "espeak-ng-data").absolutePath),
                    numThreads = 2, debug = false, provider = "cpu",
                ),
            )
            engine = OfflineTts(config = cfg)
            engineId = id
            KlarkLog.add("Voce neurale pronta: $id")
            return engine
        }
    }

    /**
     * Pronuncia il testo con la voce neurale, a pezzi (la prima frase parte subito).
     * Restituisce false se la voce neurale non è disponibile (si usa quella di Google).
     */
    fun speak(ctx: Context, text: String, rate: Float, onStart: () -> Unit, onDone: () -> Unit): Boolean {
        if (selected(ctx).isBlank()) return false
        stop()
        stopFlag = false
        thread(name = "klark-tts") {
            var started = false
            try {
                val tts = ensure(ctx) ?: throw IllegalStateException("voce non caricata")
                val sr = tts.sampleRate()
                val min = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
                val t = AudioTrack.Builder()
                    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    .setAudioFormat(AudioFormat.Builder().setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).build())
                    .setBufferSizeInBytes(maxOf(min * 4, sr))
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .build()
                track = t
                t.play()
                var written = 0
                // la velocità di Klark (1.0 = normale) diventa la velocità della voce neurale
                tts.generateWithCallback(text.take(2000), 0, rate.coerceIn(0.6f, 1.8f)) { samples ->
                    if (stopFlag) return@generateWithCallback 0
                    if (!started) { started = true; onStart() }
                    t.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
                    written += samples.size
                    if (stopFlag) 0 else 1
                }
                if (!stopFlag) {
                    // aspetto che finisca di suonare quello che è nel buffer
                    val end = System.currentTimeMillis() + 15000
                    while (!stopFlag && t.playbackHeadPosition < written && System.currentTimeMillis() < end) Thread.sleep(30)
                }
                try { t.stop() } catch (e: Exception) { }
                t.release()
            } catch (e: Throwable) {
                KlarkLog.add("Voce neurale: ${e.message}")
            } finally {
                track = null
                if (!started) onStart()
                onDone()
            }
        }
        return true
    }

    fun stop() {
        stopFlag = true
        try { track?.pause(); track?.flush() } catch (e: Exception) { }
    }
}
