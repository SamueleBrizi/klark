package it.klark.app

import android.Manifest
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Bundle
import android.os.Build
import android.os.PowerManager
import android.provider.AlarmClock
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.Settings
import android.telecom.TelecomManager
import android.telephony.SmsManager
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import kotlin.math.roundToInt

/** Tutto quello che Klark può fare sul telefono. Ogni metodo restituisce un JSON {ok, msg, ...}. */
class DeviceActions(private val ctx: Context, private val activity: () -> MainActivity?) {

    private companion object {
        // Colonne della rubrica (valori fissi di ContactsContract.CommonDataKinds.Phone)
        const val COL_NAME = "display_name"
        const val COL_NUMBER = "data1"
        const val COL_TYPE = "data2"
        const val TYPE_MOBILE = 2
    }

    private fun ok(msg: String = "", extra: JSONObject.() -> Unit = {}): String =
        JSONObject().put("ok", true).put("msg", msg).apply(extra).toString()

    private fun fail(msg: String): String = JSONObject().put("ok", false).put("msg", msg).toString()

    private fun has(p: String) = ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED

    // ---------- Permessi e impostazioni ----------

    fun permissionStatus(): String {
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
        return JSONObject()
            .put("mic", has(Manifest.permission.RECORD_AUDIO))
            .put("phone", has(Manifest.permission.CALL_PHONE))
            .put("sms", has(Manifest.permission.SEND_SMS))
            .put("contacts", has(Manifest.permission.READ_CONTACTS))
            .put("notifications", if (Build.VERSION.SDK_INT >= 33) has(Manifest.permission.POST_NOTIFICATIONS) else true)
            .put("overlay", Settings.canDrawOverlays(ctx))
            .put("battery", pm.isIgnoringBatteryOptimizations(ctx.packageName))
            .put("autosend", KlarkAccess.enabled)
            .toString()
    }

    fun requestPermissions(act: MainActivity) {
        val wanted = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CALL_PHONE,
            Manifest.permission.SEND_SMS,
            Manifest.permission.READ_CONTACTS
        )
        if (Build.VERSION.SDK_INT >= 33) wanted.add(Manifest.permission.POST_NOTIFICATIONS)
        val missing = wanted.filter { !has(it) }
        if (missing.isEmpty()) {
            act.js("Klark.native.onPermissions(" + JSONObject.quote(permissionStatus()) + ")")
        } else {
            act.requestPermissions(missing.toTypedArray(), 42)
        }
    }

    fun openSettings(which: String) {
        val pkg = Uri.parse("package:" + ctx.packageName)
        val intent = when (which) {
            "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg)
            "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)
            "assistant" -> Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)
            "voice" -> Intent(Settings.ACTION_VOICE_INPUT_SETTINGS)
            "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        }
        try {
            ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            try {
                ctx.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e2: Exception) { }
        }
    }

    fun isOnline(): Boolean {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    // ---------- Rubrica, chiamate, messaggi ----------

    fun findContacts(query: String): String {
        if (!has(Manifest.permission.READ_CONTACTS)) return fail("no_permission")
        val found = LinkedHashMap<String, String>()
        fun search(term: String) {
            val cursor = ctx.contentResolver.query(
                Phone.CONTENT_URI,
                arrayOf(COL_NAME, COL_NUMBER, COL_TYPE),
                "$COL_NAME LIKE ?",
                arrayOf("%$term%"),
                "$COL_NAME ASC"
            ) ?: return
            cursor.use { c ->
                while (c.moveToNext()) {
                    val name = c.getString(0) ?: continue
                    val number = c.getString(1) ?: continue
                    val type = c.getInt(2)
                    if (!found.containsKey(name) || type == TYPE_MOBILE) found[name] = number
                }
            }
        }
        val q = query.trim()
        search(q)
        if (found.isEmpty()) q.split(" ").filter { it.length > 2 }.forEach { search(it) }
        val arr = JSONArray()
        found.entries.take(8).forEach { arr.put(JSONObject().put("name", it.key).put("number", it.value)) }
        return ok { put("contacts", arr) }
    }

    fun call(number: String): String {
        val uri = Uri.parse("tel:" + Uri.encode(number))
        return try {
            if (has(Manifest.permission.CALL_PHONE)) {
                // TelecomManager avvia la chiamata anche quando Klark non è in primo piano
                val tm = ctx.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
                tm.placeCall(uri, Bundle())
                ok("calling")
            } else {
                if (launch(Intent(Intent.ACTION_DIAL, uri), "Chiama")) ok("dial") else blocked()
            }
        } catch (e: Exception) {
            fail(e.message ?: "error")
        }
    }

    fun sms(number: String, text: String): String {
        if (!has(Manifest.permission.SEND_SMS)) {
            val i = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(number)))
                .putExtra("sms_body", text)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return if (launch(i)) ok("opened") else blocked()
        }
        return try {
            val sm: SmsManager = if (Build.VERSION.SDK_INT >= 31) {
                ctx.getSystemService(SmsManager::class.java)
            } else {
                SmsManager.getDefault()
            }
            val parts = sm.divideMessage(text)
            if (parts.size > 1) sm.sendMultipartTextMessage(number, null, parts, null, null)
            else sm.sendTextMessage(number, null, text, null, null)
            ok("sent")
        } catch (e: Exception) {
            fail(e.message ?: "error")
        }
    }

    fun whatsapp(number: String, text: String): String {
        var n = number.filter { it.isDigit() }
        if (n.startsWith("00")) n = n.substring(2)
        if (n.length == 10 && n.startsWith("3")) n = "39$n"
        val uri = Uri.parse("https://api.whatsapp.com/send?phone=$n&text=" + Uri.encode(text))
        for (pkg in listOf("com.whatsapp", "com.whatsapp.w4b")) {
            val i = Intent(Intent.ACTION_VIEW, uri).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (ctx.packageManager.getLaunchIntentForPackage(pkg) != null && launch(i, "Apri WhatsApp")) return ok("opened")
        }
        return if (launch(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), "Apri WhatsApp")) ok("opened") else blocked()
    }

    /** Chiamata o videochiamata WhatsApp a un contatto (per nome come in rubrica). */
    fun waCall(name: String, video: Boolean): String {
        if (!has(Manifest.permission.READ_CONTACTS)) return fail("no_permission")
        val mime = if (video) "vnd.android.cursor.item/vnd.com.whatsapp.video.call" else "vnd.android.cursor.item/vnd.com.whatsapp.voip.call"
        val c = ctx.contentResolver.query(
            android.provider.ContactsContract.Data.CONTENT_URI,
            arrayOf("_id", COL_NAME),
            "mimetype=? AND $COL_NAME LIKE ?",
            arrayOf(mime, "%$name%"),
            "$COL_NAME ASC"
        ) ?: return fail("not_found")
        c.use {
            if (!it.moveToFirst()) return fail("not_on_whatsapp")
            val id = it.getLong(0)
            val shown = it.getString(1) ?: name
            val i = Intent(Intent.ACTION_VIEW)
                .setDataAndType(Uri.parse("content://com.android.contacts/data/$id"), mime)
                .setPackage("com.whatsapp")
            return if (launch(i, "Apri WhatsApp")) ok(shown) else blocked()
        }
    }

    fun clipboard(text: String): String {
        return try {
            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
            cm.setPrimaryClip(android.content.ClipData.newPlainText("Klark", text))
            ok()
        } catch (e: Exception) {
            fail("error")
        }
    }

    fun armSend(pkgsCsv: String, text: String): String {
        if (!KlarkAccess.enabled) return fail("disabled")
        KlarkAccess.arm(pkgsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() }.toSet(), text.ifBlank { null })
        return ok()
    }

    // ---------- App e link ----------

    fun findApp(query: String): String {
        val pm = ctx.packageManager
        val q = simplify(query)
        if (q.isEmpty()) return fail("not_found")
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        var bestLabel = ""
        var bestPkg = ""
        var bestScore = 0.0
        for (ri in pm.queryIntentActivities(launcher, 0)) {
            val label = ri.loadLabel(pm).toString()
            val s = score(q, simplify(label))
            if (s > bestScore) {
                bestScore = s
                bestLabel = label
                bestPkg = ri.activityInfo.packageName
            }
        }
        if (bestScore < 0.6 || bestPkg.isEmpty()) return fail("not_found")
        return ok(bestLabel) {
            put("label", bestLabel)
            put("pkg", bestPkg)
        }
    }

    fun launchApp(pkg: String): String {
        val i = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return fail("not_found")
        val label = try { ctx.packageManager.getApplicationLabel(ctx.packageManager.getApplicationInfo(pkg, 0)).toString() } catch (e: Exception) { "l'app" }
        return if (launch(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), "Apri $label")) ok() else blocked()
    }

    fun openUri(uri: String): String {
        val i = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val title = when {
            uri.contains("instagram") || uri.contains("ig.me") -> "Apri Instagram"
            uri.contains("t.me") -> "Apri Telegram"
            uri.contains("navigation") || uri.contains("maps") -> "Apri il navigatore"
            uri.contains("youtube") -> "Apri YouTube"
            uri.startsWith("spotify") -> "Apri Spotify"
            else -> "Apri"
        }
        return if (launch(i, title)) ok() else blocked()
    }

    /** True se Android ci lascia aprire altre schermate (app in primo piano o pannello Klark visibile). */
    private fun canStartActivities(): Boolean = KlarkBus.activityVisible || Settings.canDrawOverlays(ctx)

    /** Avvia un'altra app; se il telefono è bloccato e l'app è aperta chiede prima di sbloccarlo. */
    private fun launch(i: Intent, title: String = "Klark"): Boolean {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (!canStartActivities()) {
            notifyLaunch(i, title)
            return false
        }
        return try {
            val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            val act = activity()
            if (km.isKeyguardLocked && act != null && KlarkBus.activityVisible) {
                act.runOnUiThread { act.dismissKeyguard { try { act.startActivity(i) } catch (e: Exception) { } } }
            } else {
                ctx.startActivity(i)
                // a telefono bloccato Android la apre solo dopo lo sblocco: lascio anche una notifica
                if (km.isKeyguardLocked) notifyLaunch(i, title)
            }
            true
        } catch (e: ActivityNotFoundException) {
            false
        } catch (e: Exception) {
            notifyLaunch(i, title)
            false
        }
    }

    @Volatile private var lastNotified = false

    /** Piano B: notifica da toccare per aprire l'app (sempre consentita da Android). */
    private fun notifyLaunch(i: Intent, title: String) {
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
            nm.createNotificationChannel(android.app.NotificationChannel("klark_alert", "Klark chiamato", android.app.NotificationManager.IMPORTANCE_HIGH))
            val pi = android.app.PendingIntent.getActivity(
                ctx, (System.currentTimeMillis() % 100000).toInt(), i,
                android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT
            )
            val n = androidx.core.app.NotificationCompat.Builder(ctx, "klark_alert")
                .setSmallIcon(R.drawable.ic_stat_klark)
                .setContentTitle(title)
                .setContentText("Tocchi qui per aprire")
                .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setTimeoutAfter(60000)
                .setContentIntent(pi)
                .build()
            nm.notify(99, n)
            lastNotified = true
        } catch (e: Exception) { }
    }

    private fun blocked(): String = fail(if (canStartActivities()) "not_found" else "notified")

    private fun simplify(s: String): String =
        Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .replace(Regex("[^a-z0-9 ]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

    private fun score(q: String, label: String): Double {
        if (label.isEmpty()) return 0.0
        if (q == label) return 1.0
        val qs = q.replace(" ", "")
        val ls = label.replace(" ", "")
        if (qs == ls) return 0.97
        if (label.startsWith(q)) return 0.9
        if (q.startsWith(label) && label.length >= 3) return 0.85
        if (label.split(" ").any { it == q }) return 0.85
        if (label.contains(q) && q.length >= 3) return 0.75
        val d = levenshtein(qs, ls)
        return 1.0 - d.toDouble() / maxOf(qs.length, ls.length)
    }

    private fun levenshtein(x: String, y: String): Int {
        val dp = IntArray(y.length + 1) { it }
        for (i in 1..x.length) {
            var prev = dp[0]
            dp[0] = i
            for (j in 1..y.length) {
                val tmp = dp[j]
                dp[j] = minOf(dp[j] + 1, dp[j - 1] + 1, prev + if (x[i - 1] == y[j - 1]) 0 else 1)
                prev = tmp
            }
        }
        return dp[y.length]
    }

    // ---------- Sistema ----------

    fun volume(action: String, value: Int): String {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val s = AudioManager.STREAM_MUSIC
        val max = am.getStreamMaxVolume(s)
        val ui = AudioManager.FLAG_SHOW_UI
        when (action) {
            "up" -> repeat(maxOf(1, value)) { am.adjustStreamVolume(s, AudioManager.ADJUST_RAISE, if (it == 0) ui else 0) }
            "down" -> repeat(maxOf(1, value)) { am.adjustStreamVolume(s, AudioManager.ADJUST_LOWER, if (it == 0) ui else 0) }
            "set" -> am.setStreamVolume(s, (max * value.coerceIn(0, 100) / 100.0).roundToInt(), ui)
            "max" -> am.setStreamVolume(s, max, ui)
            "mute" -> am.adjustStreamVolume(s, AudioManager.ADJUST_MUTE, ui)
            "unmute" -> am.adjustStreamVolume(s, AudioManager.ADJUST_UNMUTE, ui)
        }
        val pct = if (max > 0) (am.getStreamVolume(s) * 100.0 / max).roundToInt() else 0
        return ok { put("percent", pct) }
    }

    fun media(action: String): String {
        val code = when (action) {
            "play" -> KeyEvent.KEYCODE_MEDIA_PLAY
            "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE
            "toggle" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
            "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
            "stop" -> KeyEvent.KEYCODE_MEDIA_STOP
            else -> return fail("unknown")
        }
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
        return ok()
    }

    fun torch(on: Boolean): String {
        return try {
            val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val id = cm.cameraIdList.firstOrNull {
                cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: return fail("no_flash")
            cm.setTorchMode(id, on)
            ok()
        } catch (e: Exception) {
            fail(e.message ?: "error")
        }
    }

    fun battery(): String {
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        val charging = bm.isCharging
        return ok {
            put("level", level)
            put("charging", charging)
        }
    }

    /** Sveglia: sempre quella interna di Klark, così può elencarle, spostarle e cancellarle. */
    fun alarm(hour: Int, minutes: Int, label: String): String {
        val cal = java.util.Calendar.getInstance()
        cal.set(java.util.Calendar.HOUR_OF_DAY, hour)
        cal.set(java.util.Calendar.MINUTE, minutes)
        cal.set(java.util.Calendar.SECOND, 0)
        cal.set(java.util.Calendar.MILLISECOND, 0)
        if (cal.timeInMillis <= System.currentTimeMillis()) cal.add(java.util.Calendar.DAY_OF_YEAR, 1)
        return if (KlarkAlarm.schedule(ctx, cal.timeInMillis, label.ifBlank { "Sveglia" }, "alarm")) ok("internal") { put("at", cal.timeInMillis) } else fail("error")
    }

    fun timer(seconds: Int, label: String): String {
        val at = System.currentTimeMillis() + seconds * 1000L
        val l = if (label.isBlank() || label == "Klark") "Timer scaduto" else label
        return if (KlarkAlarm.schedule(ctx, at, l, "timer")) ok("internal") { put("at", at) } else fail("error")
    }

    fun alarmList(): String = ok { put("list", KlarkAlarm.list(ctx)) }

    fun alarmCancel(id: Int): String = if (KlarkAlarm.cancel(ctx, id)) ok() else fail("not_found")

    fun alarmCancelAll(kind: String): String = ok { put("count", KlarkAlarm.cancelAll(ctx, kind)) }

    /** Prossima sveglia di qualsiasi app (anche Orologio), in millisecondi; 0 se nessuna. */
    fun nextSystemAlarm(): String {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
        val next = am.nextAlarmClock
        return ok { put("at", next?.triggerTime ?: 0L); put("mine", next?.showIntent?.creatorPackage == ctx.packageName) }
    }

    /** Spegne anche le sveglie dell'app Orologio (tutte, o quella a un certo orario). */
    fun clockDismiss(hour: Int, minutes: Int): String {
        val i = Intent(AlarmClock.ACTION_DISMISS_ALARM)
        if (hour < 0) i.putExtra(AlarmClock.EXTRA_ALARM_SEARCH_MODE, AlarmClock.ALARM_SEARCH_MODE_ALL)
        else {
            i.putExtra(AlarmClock.EXTRA_ALARM_SEARCH_MODE, AlarmClock.ALARM_SEARCH_MODE_TIME)
            i.putExtra(AlarmClock.EXTRA_HOUR, hour)
            i.putExtra(AlarmClock.EXTRA_MINUTES, minutes)
        }
        return if (launch(i, "Gestisci sveglie")) ok() else blocked()
    }

    fun stopAlarm(): String {
        KlarkAlarm.stop(ctx)
        return ok()
    }
}
