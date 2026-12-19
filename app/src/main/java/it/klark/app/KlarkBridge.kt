package it.klark.app

import android.view.WindowManager
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Ponte JavaScript <-> Android: tutto ciò che l'interfaccia chiama come window.KlarkNative.xxx() */
class KlarkBridge(private val a: MainActivity) {

    private fun ui(f: () -> Unit) {
        a.runOnUiThread(f)
    }

    // ---------- Generale ----------
    @JavascriptInterface fun isNative(): Boolean = true
    @JavascriptInterface fun ready() = ui { a.onPageReady() }
    @JavascriptInterface fun wokeFromBackground(): Boolean = a.wokeFromBackground
    @JavascriptInterface fun goBackground() = ui {
        a.wokeFromBackground = false
        a.moveTaskToBack(true)
    }
    @JavascriptInterface fun keepScreenOn(on: Boolean) = ui {
        if (on) a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    // ---------- Voce ----------
    @JavascriptInterface fun speak(text: String, id: String, rate: Double, pitch: Double) =
        ui { a.voice.speak(text, id, rate.toFloat(), pitch.toFloat()) }
    @JavascriptInterface fun stopSpeaking() = ui { a.voice.stopSpeaking() }
    @JavascriptInterface fun listVoices(): String = a.voice.listVoices()
    @JavascriptInterface fun setVoice(name: String) {
        a.voice.voiceName = name.ifBlank { null }
    }
    @JavascriptInterface fun listen() = ui {
        WakeWordService.instance?.pauseForSession()
        a.voice.listen(!a.device.isOnline())
    }
    @JavascriptInterface fun stopListening() = ui { a.voice.stopListening() }
    @JavascriptInterface fun sessionStart() = ui { WakeWordService.instance?.pauseForSession() }
    @JavascriptInterface fun sessionEnd() = ui {
        a.voice.stopListening()
        WakeWordService.instance?.resumeWake()
    }

    // ---------- Parola di attivazione ----------
    @JavascriptInterface fun startWakeService() = ui {
        KlarkPrefs.setWakeEnabled(a, true)
        try { WakeWordService.start(a) } catch (e: Exception) { }
    }
    @JavascriptInterface fun stopWakeService() = ui {
        KlarkPrefs.setWakeEnabled(a, false)
        WakeWordService.stop(a)
    }
    @JavascriptInterface fun wakeEnabled(): Boolean = KlarkPrefs.wakeEnabled(a)
    @JavascriptInterface fun wakeState(): String = if (WakeWordService.instance == null) "off" else KlarkBus.lastState
    @JavascriptInterface fun getWakeWords(): String = JSONArray(KlarkPrefs.wakeWords(a)).toString()
    @JavascriptInterface fun setWakeWords(json: String) {
        KlarkPrefs.setWakeWords(a, json)
        WakeWordService.instance?.reload()
    }
    @JavascriptInterface fun getWakeSensitivity(): Boolean = KlarkPrefs.wakeOnPartial(a)
    @JavascriptInterface fun setWakeSensitivity(high: Boolean) {
        KlarkPrefs.setWakeOnPartial(a, high)
        WakeWordService.instance?.reload()
    }
    @JavascriptInterface fun calibrateStart() = ui { WakeWordService.instance?.startCalibration() }
    @JavascriptInterface fun calibrateStop() = ui { WakeWordService.instance?.resumeWake() }

    // ---------- Permessi ----------
    @JavascriptInterface fun permissions(): String = a.device.permissionStatus()
    @JavascriptInterface fun requestPermissions() = ui { a.device.requestPermissions() }
    @JavascriptInterface fun openSettings(which: String) = ui { a.device.openSettings(which) }

    // ---------- Rete (senza limiti CORS) ----------
    @JavascriptInterface fun isOnline(): Boolean = a.device.isOnline()
    @JavascriptInterface fun http(url: String, id: String) {
        thread {
            val res = fetch(url)
            a.js("Klark.native.onHttp(" + JSONObject.quote(id) + "," + JSONObject.quote(res) + ")")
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
    @JavascriptInterface fun findContacts(name: String): String = a.device.findContacts(name)
    @JavascriptInterface fun call(number: String): String = a.device.call(number)
    @JavascriptInterface fun sms(number: String, text: String): String = a.device.sms(number, text)
    @JavascriptInterface fun whatsapp(number: String, text: String): String = a.device.whatsapp(number, text)
    @JavascriptInterface fun findApp(name: String): String = a.device.findApp(name)
    @JavascriptInterface fun launchApp(pkg: String): String = a.device.launchApp(pkg)
    @JavascriptInterface fun openUri(uri: String): String = a.device.openUri(uri)
    @JavascriptInterface fun volume(action: String, value: Int): String = a.device.volume(action, value)
    @JavascriptInterface fun media(action: String): String = a.device.media(action)
    @JavascriptInterface fun torch(on: Boolean): String = a.device.torch(on)
    @JavascriptInterface fun battery(): String = a.device.battery()
    @JavascriptInterface fun alarm(hour: Int, minutes: Int, label: String): String = a.device.alarm(hour, minutes, label)
    @JavascriptInterface fun timer(seconds: Int, label: String): String = a.device.timer(seconds, label)
}
