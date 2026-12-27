package it.klark.app

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Ponte JavaScript <-> Android: tutto ciò che l'interfaccia chiama come window.KlarkNative.xxx() */
class KlarkBridge(private val h: BridgeHost) {

    private val main = Handler(Looper.getMainLooper())
    private val ctx get() = h.context

    private fun ui(f: () -> Unit) {
        main.post(f)
    }

    // ---------- Generale ----------
    @JavascriptInterface fun isNative(): Boolean = true
    @JavascriptInterface fun isService(): Boolean = h.inService
    @JavascriptInterface fun ready() = ui { h.onPageReady() }
    @JavascriptInterface fun wokeFromBackground(): Boolean = h.wokeFromBackground()
    @JavascriptInterface fun goBackground() = ui { h.goBackground() }
    @JavascriptInterface fun keepScreenOn(on: Boolean) = ui { h.keepScreenOn(on) }

    // ---------- Voce ----------
    @JavascriptInterface fun speak(text: String, id: String, rate: Double, pitch: Double) =
        ui { h.voice.speak(text, id, rate.toFloat(), pitch.toFloat()) }
    @JavascriptInterface fun stopSpeaking() = ui { h.voice.stopSpeaking() }

    // ---- Voci neurali (offline) ----
    @JavascriptInterface fun neuralStatus(): String = KlarkVoice.status(h.context)
    @JavascriptInterface fun neuralDownload(id: String): String = KlarkVoice.download(h.context, id)
    @JavascriptInterface fun neuralSelect(id: String) = KlarkVoice.select(h.context, id)
    @JavascriptInterface fun neuralDelete(id: String) = KlarkVoice.delete(h.context, id)
    @JavascriptInterface fun neuralImport(): Boolean { var ok = false; val l = java.util.concurrent.CountDownLatch(1); ui { ok = h.pickVoiceZip(); l.countDown() }; l.await(2, java.util.concurrent.TimeUnit.SECONDS); return ok }
    @JavascriptInterface fun listVoices(): String = h.voice.listVoices()
    @JavascriptInterface fun setVoice(name: String) {
        h.voice.voiceName = name.ifBlank { null }
    }
    @JavascriptInterface fun listen() = ui {
        WakeWordService.instance?.pauseForSession()
        h.voice.listen(!h.device.isOnline())
    }
    @JavascriptInterface fun stopListening() = ui { h.voice.stopListening() }
    @JavascriptInterface fun sessionStart() = ui { WakeWordService.instance?.pauseForSession() }
    @JavascriptInterface fun sessionEnd() = ui {
        h.voice.stopListening()
        WakeWordService.instance?.resumeWake()
    }

    // ---------- Parola di attivazione ----------
    @JavascriptInterface fun startWakeService() = ui {
        KlarkPrefs.setWakeEnabled(ctx, true)
        try { WakeWordService.start(ctx) } catch (e: Exception) { }
    }
    @JavascriptInterface fun stopWakeService() = ui {
        KlarkPrefs.setWakeEnabled(ctx, false)
        WakeWordService.stop(ctx)
    }
    @JavascriptInterface fun wakeEnabled(): Boolean = KlarkPrefs.wakeEnabled(ctx)
    @JavascriptInterface fun wakeState(): String = if (WakeWordService.instance == null) "off" else KlarkBus.lastState
    @JavascriptInterface fun getWakeWords(): String = JSONArray(KlarkPrefs.wakeWords(ctx)).toString()
    @JavascriptInterface fun setWakeWords(json: String) {
        KlarkPrefs.setWakeWords(ctx, json)
        WakeWordService.instance?.reload()
    }
    @JavascriptInterface fun getWakeSensitivity(): Boolean = KlarkPrefs.wakeOnPartial(ctx)
    @JavascriptInterface fun setWakeSensitivity(high: Boolean) {
        KlarkPrefs.setWakeOnPartial(ctx, high)
        WakeWordService.instance?.reload()
    }
    @JavascriptInterface fun calibrateStart() = ui { WakeWordService.instance?.startCalibration() }
    @JavascriptInterface fun calibrateStop() = ui { WakeWordService.instance?.resumeWake() }

    // ---------- Diagnostica ----------
    @JavascriptInterface fun diagnostics(): String =
        KlarkLog.json()
            .put("service", WakeWordService.instance != null)
            .put("state", if (WakeWordService.instance == null) "off" else KlarkBus.lastState)
            .put("words", JSONArray(KlarkPrefs.wakeWords(ctx)))
            .toString()
    @JavascriptInterface fun restartWake() = ui {
        KlarkLog.add("Riavvio ascolto richiesto")
        WakeWordService.stop(ctx)
        main.postDelayed({ try { WakeWordService.start(ctx) } catch (e: Exception) { KlarkLog.add("Riavvio fallito: " + e.message) } }, 800)
    }

    // ---------- Permessi ----------
    @JavascriptInterface fun permissions(): String = h.device.permissionStatus()
    @JavascriptInterface fun requestPermissions() = ui { h.requestPermissions() }
    @JavascriptInterface fun openSettings(which: String) = ui { h.device.openSettings(which) }

    // ---------- Rete (senza limiti CORS) ----------
    @JavascriptInterface fun isOnline(): Boolean = h.device.isOnline()
    @JavascriptInterface fun http(url: String, id: String) {
        thread {
            val res = fetch(url)
            h.js("Klark.native.onHttp(" + JSONObject.quote(id) + "," + JSONObject.quote(res) + ")")
        }
    }

    // ---- Aggiornamenti ----
    @JavascriptInterface fun updateStatus(): String = KlarkUpdate.status(h.context).toString()
    @JavascriptInterface fun updateCheck(id: String) = KlarkUpdate.check(h.context, true) { r ->
        h.js("Klark.native.onHttp(" + JSONObject.quote(id) + "," + JSONObject.quote(JSONObject().put("result", r).toString()) + ")")
    }
    @JavascriptInterface fun updateApk(): String = KlarkUpdate.installApk(h.context)

    @JavascriptInterface fun httpPost(url: String, body: String, headers: String, timeout: Int, id: String) {
        thread {
            val res = try {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 8000
                c.readTimeout = if (timeout > 0) timeout else 20000
                c.requestMethod = "POST"
                c.doOutput = true
                val hs = JSONObject(if (headers.isBlank()) "{}" else headers)
                hs.keys().forEach { k -> c.setRequestProperty(k, hs.getString(k)) }
                c.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                val code = c.responseCode
                val stream = if (code in 200..399) c.inputStream else c.errorStream
                val text = stream?.bufferedReader()?.use { it.readText() }?.take(800_000) ?: ""
                c.disconnect()
                JSONObject().put("ok", code in 200..299).put("status", code).put("body", text).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("status", 0).put("body", "").put("error", e.message ?: "").toString()
            }
            h.js("Klark.native.onHttp(" + JSONObject.quote(id) + "," + JSONObject.quote(res) + ")")
        }
    }

    private fun fetch(url: String): String = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 8000
        c.readTimeout = 10000
        c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36")
        c.setRequestProperty("Accept-Language", "it-IT,it;q=0.9")
        val code = c.responseCode
        val stream = if (code in 200..399) c.inputStream else c.errorStream
        val body = stream?.bufferedReader()?.use { it.readText() }?.take(800_000) ?: ""
        c.disconnect()
        JSONObject().put("ok", code in 200..299).put("status", code).put("body", body).toString()
    } catch (e: Exception) {
        JSONObject().put("ok", false).put("status", 0).put("body", "").put("error", e.message ?: "").toString()
    }

    // ---------- Telefono ----------
    @JavascriptInterface fun findContacts(name: String): String = h.device.findContacts(name)
    @JavascriptInterface fun call(number: String): String = h.device.call(number)
    @JavascriptInterface fun sms(number: String, text: String): String = h.device.sms(number, text)
    @JavascriptInterface fun whatsapp(number: String, text: String): String = h.device.whatsapp(number, text)
    @JavascriptInterface fun waCall(name: String, video: Boolean): String = h.device.waCall(name, video)
    @JavascriptInterface fun clipboard(text: String): String = h.device.clipboard(text)

    /** Condivide un testo (es. codice) con WhatsApp, email, Drive… */
    @JavascriptInterface fun share(text: String, title: String): String = try {
        val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain")
            .putExtra(android.content.Intent.EXTRA_TEXT, text).putExtra(android.content.Intent.EXTRA_SUBJECT, title)
        h.context.startActivity(android.content.Intent.createChooser(send, title.ifBlank { "Condividi" }).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
        "{\"ok\":true}"
    } catch (e: Exception) { "{\"ok\":false}" }

    /** Salva un file di testo nella cartella Download del telefono. */
    @JavascriptInterface fun saveFile(name: String, text: String): String = try {
        val safe = name.replace(Regex("[^A-Za-z0-9._ -]"), "_").ifBlank { "klark.txt" }
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            val values = android.content.ContentValues().apply {
                put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, safe)
                put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "text/plain")
                put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Klark")
            }
            val uri = h.context.contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("no uri")
            h.context.contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray(Charsets.UTF_8)) }
        } else {
            val dir = java.io.File(h.context.getExternalFilesDir(null), "Klark").apply { mkdirs() }
            java.io.File(dir, safe).writeText(text)
        }
        JSONObject().put("ok", true).put("path", "Download/Klark/$safe").toString()
    } catch (e: Exception) { JSONObject().put("ok", false).put("error", e.message ?: "").toString() }
    @JavascriptInterface fun armSend(pkgs: String, text: String): String = h.device.armSend(pkgs, text)
    @JavascriptInterface fun autoSendEnabled(): Boolean = KlarkAccess.enabled
    @JavascriptInterface fun findApp(name: String): String = h.device.findApp(name)
    @JavascriptInterface fun launchApp(pkg: String): String = h.device.launchApp(pkg)
    @JavascriptInterface fun openUri(uri: String): String = h.device.openUri(uri)
    @JavascriptInterface fun volume(action: String, value: Int): String = h.device.volume(action, value)
    @JavascriptInterface fun media(action: String): String = h.device.media(action)
    @JavascriptInterface fun torch(on: Boolean): String = h.device.torch(on)
    @JavascriptInterface fun battery(): String = h.device.battery()
    @JavascriptInterface fun alarm(hour: Int, minutes: Int, label: String): String = h.device.alarm(hour, minutes, label)
    @JavascriptInterface fun timer(seconds: Int, label: String): String = h.device.timer(seconds, label)
    @JavascriptInterface fun stopAlarm(): String = h.device.stopAlarm()
    @JavascriptInterface fun alarmList(): String = h.device.alarmList()
    @JavascriptInterface fun alarmCancel(id: Int): String = h.device.alarmCancel(id)
    @JavascriptInterface fun alarmCancelAll(kind: String): String = h.device.alarmCancelAll(kind)
    @JavascriptInterface fun nextSystemAlarm(): String = h.device.nextSystemAlarm()
    @JavascriptInterface fun clockDismiss(hour: Int, minutes: Int): String = h.device.clockDismiss(hour, minutes)

    // ---------- Cervello IA sul telefono ----------
    @JavascriptInterface fun aiStatus(): String = KlarkAI.status(ctx)
    @JavascriptInterface fun aiDownload(id: String): String = KlarkAI.startDownload(ctx, id.ifBlank { "fast" })
    @JavascriptInterface fun aiDelete(id: String) { thread { KlarkAI.delete(ctx, id) } }
    @JavascriptInterface fun aiSelect(id: String) { KlarkAI.select(ctx, id); KlarkAI.warmUp(ctx) }
    @JavascriptInterface fun aiCancel() = KlarkAI.cancel(ctx)
    @JavascriptInterface fun aiGpu(on: Boolean) = KlarkAI.setGpu(ctx, on)
    @JavascriptInterface fun aiAsk(prompt: String, id: String) {
        val q = JSONObject.quote(id)
        var lastSent = 0L
        KlarkAI.ask(ctx, prompt,
            { partial ->
                val now = System.currentTimeMillis()
                if (now - lastSent > 250) { // non intaso l'interfaccia
                    lastSent = now
                    h.js("Klark.native.onAiPartial($q," + JSONObject.quote(partial) + ")")
                }
            },
            { text, err ->
                val res = if (text != null) JSONObject().put("ok", true).put("text", text)
                else JSONObject().put("ok", false).put("error", err ?: "error")
                h.js("Klark.native.onAi($q," + JSONObject.quote(res.toString()) + ")")
            })
    }

    // ---------- Interruzione: "Klark" anche mentre parla o pensa ----------
    @JavascriptInterface fun bargeIn(on: Boolean, speaking: String) = ui {
        if (on) WakeWordService.instance?.startBarge(h, speaking) else WakeWordService.instance?.pauseForSession()
    }
}
