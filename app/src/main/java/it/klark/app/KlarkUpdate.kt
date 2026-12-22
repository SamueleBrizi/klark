package it.klark.app

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.webkit.WebResourceResponse
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.ZipInputStream
import kotlin.concurrent.thread

/**
 * Aggiornamenti automatici.
 *  - Cervello, comandi e interfaccia (file in assets/web) si aggiornano da soli, senza reinstallare:
 *    Klark scarica klark-web.zip dall'ultima release di GitHub e lo usa al posto dei file interni.
 *  - Se cambia la parte nativa (Kotlin), serve il nuovo APK: Klark lo scarica e Android chiede "Installa".
 *
 * REGOLA: ogni volta che si modifica il codice Kotlin o i metodi di KlarkNative, aumentare NATIVE_API.
 * Così i telefoni con l'app vecchia non ricevono file web che usano funzioni native che non hanno.
 */
object KlarkUpdate {
    const val NATIVE_API = 21
    private const val BASE = "https://github.com/SamueleBrizi/klark/releases/latest/download/"
    private const val PREFS = "klark_update"
    private const val CHECK_EVERY = 3 * 3600_000L

    private val main = Handler(Looper.getMainLooper())
    @Volatile private var checking = false
    val listeners = mutableSetOf<(String) -> Unit>()

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun webDir(ctx: Context) = File(ctx.filesDir, "webupd/current")

    fun appVersion(ctx: Context): Long = try {
        val p = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else @Suppress("DEPRECATION") p.versionCode.toLong()
    } catch (e: Exception) { 0L }

    /** Versione dei file web in uso: quella scaricata se più nuova dell'app, altrimenti quella interna. */
    fun webVersion(ctx: Context): Long {
        val p = prefs(ctx)
        val v = p.getLong("web", 0)
        return if (v > appVersion(ctx) && p.getInt("native", 0) <= NATIVE_API && File(webDir(ctx), "web/index.html").exists()) v else appVersion(ctx)
    }

    private fun useDownloaded(ctx: Context) = webVersion(ctx) > appVersion(ctx)

    /** Serve i file: prima quelli aggiornati scaricati, poi quelli interni all'app. */
    fun pathHandler(ctx: Context): WebViewAssetLoader.PathHandler {
        val assets = WebViewAssetLoader.AssetsPathHandler(ctx)
        return WebViewAssetLoader.PathHandler { path ->
            if (useDownloaded(ctx)) {
                val f = File(webDir(ctx), path)
                if (f.isFile && f.canonicalPath.startsWith(webDir(ctx).canonicalPath)) {
                    return@PathHandler WebResourceResponse(mime(path), "utf-8", FileInputStream(f))
                }
            }
            assets.handle(path)
        }
    }

    private fun mime(p: String) = when (p.substringAfterLast('.').lowercase()) {
        "html" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        else -> "application/octet-stream"
    }

    private fun get(url: String, limit: Int = 30_000_000): ByteArray? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 10000
        c.readTimeout = 30000
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", "Klark")
        var conn = c
        // GitHub reindirizza su un altro dominio: seguo a mano fino a 5 salti
        repeat(5) {
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location") ?: return null
                conn.disconnect()
                conn = (URL(URL(conn.url, loc).toString()).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000; readTimeout = 30000; setRequestProperty("User-Agent", "Klark")
                }
            }
        }
        if (conn.responseCode != 200) null else conn.inputStream.use { it.readBytes().takeIf { b -> b.size <= limit } }
    } catch (e: Exception) { null }

    /** Stato da mostrare nelle impostazioni. */
    fun status(ctx: Context): JSONObject {
        val p = prefs(ctx)
        return JSONObject()
            .put("app", appVersion(ctx))
            .put("web", webVersion(ctx))
            .put("native", NATIVE_API)
            .put("latest", p.getLong("latest", 0))
            .put("apkNeeded", p.getBoolean("apkNeeded", false))
            .put("lastCheck", p.getLong("lastCheck", 0))
            .put("canInstall", if (Build.VERSION.SDK_INT >= 26) ctx.packageManager.canRequestPackageInstalls() else true)
    }

    /**
     * Controlla se c'è un aggiornamento. Risultato: "web_updated", "apk_needed", "up_to_date" o "error".
     * force=false: controlla al massimo ogni 3 ore.
     */
    fun check(ctx: Context, force: Boolean, done: ((String) -> Unit)? = null) {
        val app = ctx.applicationContext
        val p = prefs(app)
        if (checking || (!force && System.currentTimeMillis() - p.getLong("lastCheck", 0) < CHECK_EVERY)) {
            done?.let { main.post { it("skipped") } }
            return
        }
        checking = true
        thread {
            val result = try { doCheck(app) } catch (e: Exception) { KlarkLog.add("Aggiornamento: errore ${e.message}"); "error" }
            checking = false
            main.post {
                done?.invoke(result)
                if (result == "web_updated" || result == "apk_needed") listeners.toList().forEach { it(result) }
            }
        }
    }

    private fun doCheck(ctx: Context): String {
        val p = prefs(ctx)
        val info = get(BASE + "update.json", 100_000)?.let { JSONObject(String(it)) } ?: return "error"
        p.edit().putLong("lastCheck", System.currentTimeMillis()).apply()
        val latest = info.optLong("version", 0)
        val needNative = info.optInt("native", 0)
        p.edit().putLong("latest", latest).apply()
        if (needNative > NATIVE_API) {
            // i nuovi file hanno bisogno della nuova app
            p.edit().putBoolean("apkNeeded", latest > appVersion(ctx)).apply()
            return if (latest > appVersion(ctx)) "apk_needed" else "up_to_date"
        }
        p.edit().putBoolean("apkNeeded", false).apply()
        if (latest <= webVersion(ctx)) return "up_to_date"
        val zip = get(BASE + "klark-web.zip") ?: return "error"
        val tmp = File(ctx.filesDir, "webupd/tmp")
        tmp.deleteRecursively()
        tmp.mkdirs()
        ZipInputStream(zip.inputStream()).use { zis ->
            var e = zis.nextEntry
            while (e != null) {
                val out = File(tmp, e.name)
                if (!out.canonicalPath.startsWith(tmp.canonicalPath)) throw SecurityException("zip non valido")
                if (e.isDirectory) out.mkdirs() else { out.parentFile?.mkdirs(); out.outputStream().use { zis.copyTo(it) } }
                e = zis.nextEntry
            }
        }
        if (!File(tmp, "web/index.html").exists() || !File(tmp, "web/overlay.html").exists()) return "error"
        val cur = webDir(ctx)
        cur.deleteRecursively()
        cur.parentFile?.mkdirs()
        if (!tmp.renameTo(cur)) return "error"
        p.edit().putLong("web", latest).putInt("native", needNative).apply()
        KlarkLog.add("Aggiornato da solo alla versione 1.0.$latest")
        return "web_updated"
    }

    /** Scarica il nuovo APK e apre l'installazione (Android chiede conferma). */
    fun installApk(ctx: Context): String {
        if (Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
            ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "need_permission"
        }
        val dir = ctx.getExternalFilesDir(null) ?: return "error"
        val file = File(dir, "Klark-update.apk")
        file.delete()
        val dm = ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val id = dm.enqueue(
            DownloadManager.Request(Uri.parse(BASE + "Klark.apk"))
                .setTitle("Aggiornamento Klark")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationUri(Uri.fromFile(file))
        )
        val app = ctx.applicationContext
        val rx = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                if (i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != id) return
                try { app.unregisterReceiver(this) } catch (e: Exception) { }
                if (!file.exists() || file.length() < 1_000_000) { KlarkLog.add("Aggiornamento: download non riuscito"); return }
                val uri = FileProvider.getUriForFile(app, app.packageName + ".files", file)
                app.startActivity(
                    Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        }
        val f = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(rx, f, Context.RECEIVER_EXPORTED) else app.registerReceiver(rx, f)
        return "downloading"
    }
}
