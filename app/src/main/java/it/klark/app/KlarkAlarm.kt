package it.klark.app

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Sveglie e timer interni di Klark: funzionano anche quando Android non lascia aprire
 * l'app Orologio (app chiusa / schermo spento). Suonano con la suoneria sveglia del telefono.
 */
object KlarkAlarm {
    const val ACTION_FIRE = "it.klark.app.ALARM_FIRE"
    const val ACTION_STOP = "it.klark.app.ALARM_STOP"
    private const val CHANNEL = "klark_sveglie"
    private const val NOTIF_ID = 77

    private var player: MediaPlayer? = null
    private val main = Handler(Looper.getMainLooper())

    private fun prefs(ctx: Context) = ctx.getSharedPreferences("klark_alarms", Context.MODE_PRIVATE)

    /** Elenco delle sveglie/timer programmati da Klark (JSON: id, at, label, kind). */
    @Synchronized
    fun list(ctx: Context): JSONArray {
        val now = System.currentTimeMillis()
        val arr = try { JSONArray(prefs(ctx).getString("list", "[]")) } catch (e: Exception) { JSONArray() }
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            if (o.optLong("at") > now - 60000) out.put(o)
        }
        prefs(ctx).edit().putString("list", out.toString()).apply()
        return out
    }

    @Synchronized
    private fun save(ctx: Context, arr: JSONArray) {
        prefs(ctx).edit().putString("list", arr.toString()).apply()
    }

    private fun firePi(ctx: Context, id: Int, label: String, flags: Int): PendingIntent? =
        PendingIntent.getBroadcast(
            ctx, id,
            Intent(ctx, KlarkAlarmReceiver::class.java).setAction(ACTION_FIRE).putExtra("label", label).putExtra("id", id),
            PendingIntent.FLAG_IMMUTABLE or flags
        )

    /** Cancella una sveglia/timer per id. */
    @Synchronized
    fun cancel(ctx: Context, id: Int): Boolean {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val arr = list(ctx)
        val keep = JSONArray()
        var found = false
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            if (o.optInt("id") == id) {
                found = true
                firePi(ctx, id, o.optString("label"), PendingIntent.FLAG_UPDATE_CURRENT)?.let { am.cancel(it) }
            } else keep.put(o)
        }
        save(ctx, keep)
        return found
    }

    /** Cancella tutte quelle di un tipo ("alarm", "timer" o "" per tutte). Restituisce quante. */
    fun cancelAll(ctx: Context, kind: String): Int {
        val arr = list(ctx)
        var n = 0
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            if (kind.isEmpty() || o.optString("kind") == kind) {
                if (cancel(ctx, o.optInt("id"))) n++
            }
        }
        return n
    }

    fun schedule(ctx: Context, atMillis: Long, label: String, kind: String = "alarm"): Boolean {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val id = ((atMillis / 1000) % 1000000).toInt()
        val fire = firePi(ctx, id, label, PendingIntent.FLAG_UPDATE_CURRENT)!!
        val show = PendingIntent.getActivity(ctx, id, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, fire)
            } else {
                am.setAlarmClock(AlarmManager.AlarmClockInfo(atMillis, show), fire)
            }
            val arr = list(ctx)
            arr.put(JSONObject().put("id", id).put("at", atMillis).put("label", label).put("kind", kind))
            save(ctx, arr)
            KlarkLog.add("Programmata ($kind): $label")
            true
        } catch (e: Exception) {
            KlarkLog.add("Sveglia interna non programmata: " + (e.message ?: ""))
            false
        }
    }

    fun ring(ctx: Context, label: String) {
        stop(ctx)
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Sveglie e timer di Klark", NotificationManager.IMPORTANCE_HIGH))
        try {
            val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                setDataSource(ctx, uri)
                isLooping = true
                prepare()
                start()
            }
        } catch (e: Exception) {
            KlarkLog.add("Suoneria non disponibile: " + (e.message ?: ""))
        }
        val stopPi = PendingIntent.getBroadcast(
            ctx, 1, Intent(ctx, KlarkAlarmReceiver::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val openPi = PendingIntent.getActivity(ctx, 2, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_klark)
            .setContentTitle("Klark · " + label)
            .setContentText("Tocchi FERMA per spegnere")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .setFullScreenIntent(openPi, true)
            .addAction(0, "FERMA", stopPi)
            .setDeleteIntent(stopPi)
            .build()
        try { nm.notify(NOTIF_ID, n) } catch (e: Exception) { }
        // si ferma da sola dopo 2 minuti
        main.postDelayed({ stop(ctx) }, 120000)
    }

    fun stop(ctx: Context) {
        try {
            player?.stop()
            player?.release()
        } catch (e: Exception) { }
        player = null
        try {
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIF_ID)
        } catch (e: Exception) { }
    }
}

class KlarkAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            KlarkAlarm.ACTION_FIRE -> {
                val id = intent.getIntExtra("id", -1)
                if (id >= 0) KlarkAlarm.cancel(context.applicationContext, id) // tolgo dall'elenco
                KlarkAlarm.ring(context.applicationContext, intent.getStringExtra("label") ?: "Sveglia")
            }
            KlarkAlarm.ACTION_STOP -> KlarkAlarm.stop(context.applicationContext)
        }
    }
}
