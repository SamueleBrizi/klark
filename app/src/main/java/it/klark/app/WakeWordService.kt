package it.klark.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.RecognitionListener
import org.vosk.android.SpeechService
import org.vosk.android.StorageService

/**
 * Servizio in primo piano che ascolta SEMPRE (anche a schermo spento e senza internet)
 * la parola "Klark" usando Vosk, un riconoscitore vocale offline e gratuito.
 * Quando la sente: bip, accende lo schermo e apre Klark in ascolto.
 */
class WakeWordService : Service(), RecognitionListener {

    companion object {
        private const val CHANNEL = "klark_wake"
        private const val CHANNEL_ALERT = "klark_alert"
        private const val NOTIF_ID = 7
        private const val ALERT_ID = 8

        @Volatile var instance: WakeWordService? = null

        fun start(ctx: Context) {
            ContextCompat.startForegroundService(ctx, Intent(ctx, WakeWordService::class.java))
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, WakeWordService::class.java))
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private var model: Model? = null
    private var recognizer: Recognizer? = null
    private var speech: SpeechService? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var triggers: List<String> = emptyList()
    private var onPartial = false
    private var lastWake = 0L
    private var sessionActive = false
    private var mode = "loading"
    private var brain: ServiceBrain? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        createChannels()
        if (!goForeground("Avvio in corso…")) return
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "klark:wake").apply {
            setReferenceCounted(false)
            acquire()
        }
        try { brain = ServiceBrain(this) } catch (e: Exception) { brain = null }
        loadModel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        goForeground(statusText())
        return START_STICKY
    }

    override fun onDestroy() {
        closeAudio()
        try { brain?.destroy() } catch (e: Exception) { }
        brain = null
        try { model?.close() } catch (e: Exception) { }
        model = null
        if (wakeLock?.isHeld == true) wakeLock?.release()
        instance = null
        mode = "off"
        KlarkBus.state("off")
        super.onDestroy()
    }

    // ---------- API usata dalla schermata (chiamabile da qualsiasi thread) ----------

    fun pauseForSession() = onMain {
        sessionActive = true
        if (mode == "listening" || mode == "calibrating") {
            closeAudio()
            mode = "paused"
            KlarkBus.state("paused")
        }
    }

    fun resumeWake() = onMain {
        sessionActive = false
        if (mode != "listening" && model != null) startWake()
    }

    fun startCalibration() = onMain {
        if (openRecognizer(null)) {
            mode = "calibrating"
            KlarkBus.state("calibrating")
        }
    }

    fun reload() = onMain {
        if (mode == "listening") startWake()
    }

    // ---------- Interni ----------

    private fun onMain(f: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) f() else main.post(f)
    }

    private fun statusText(): String = when (mode) {
        "listening" -> "Dica \"Klark\" per attivarmi"
        "paused" -> "In conversazione"
        "calibrating" -> "Calibrazione in corso"
        "error" -> "Errore: apra Klark"
        else -> "Avvio in corso…"
    }

    private fun buildNotification(text: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_klark)
            .setContentTitle("Klark è attivo")
            .setContentText(text)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(open)
            .build()
    }

    private fun goForeground(text: String): Boolean {
        return try {
            val type = if (Build.VERSION.SDK_INT >= 30) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
            ServiceCompat.startForeground(this, NOTIF_ID, buildNotification(text), type)
            true
        } catch (e: Exception) {
            KlarkBus.state("errore: apra Klark per riattivare l'ascolto")
            stopSelf()
            false
        }
    }

    private fun updateNotification() {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIF_ID, buildNotification(statusText()))
        } catch (e: Exception) { }
    }

    private fun createChannels() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Ascolto di Klark", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CHANNEL_ALERT, "Klark chiamato", NotificationManager.IMPORTANCE_HIGH))
    }

    private fun loadModel() {
        mode = "loading"
        KlarkBus.state("loading")
        StorageService.unpack(this, "model-it", "model",
            { m ->
                model = m
                startWake()
            },
            { e ->
                mode = "error"
                KlarkBus.state("errore modello: " + (e.message ?: ""))
                updateNotification()
            })
    }

    private fun openRecognizer(grammar: String?): Boolean {
        val m = model ?: return false
        closeAudio()
        return try {
            val r = if (grammar == null) Recognizer(m, 16000.0f) else Recognizer(m, 16000.0f, grammar)
            recognizer = r
            val s = SpeechService(r, 16000.0f)
            speech = s
            s.startListening(this)
            true
        } catch (e: Exception) {
            KlarkBus.state("errore microfono: " + (e.message ?: ""))
            closeAudio()
            false
        }
    }

    private fun startWake() {
        triggers = KlarkPrefs.wakeWords(this)
        onPartial = KlarkPrefs.wakeOnPartial(this)
        val grammar = JSONArray()
        triggers.forEach { grammar.put(it) }
        grammar.put("[unk]")
        if (openRecognizer(grammar.toString())) {
            mode = "listening"
            sessionActive = false
            KlarkBus.state("listening")
            updateNotification()
        }
    }

    private fun closeAudio() {
        try { speech?.stop() } catch (e: Exception) { }
        try { speech?.shutdown() } catch (e: Exception) { }
        speech = null
        try { recognizer?.close() } catch (e: Exception) { }
        recognizer = null
    }

    private fun parse(hypothesis: String?, key: String): String = try {
        JSONObject(hypothesis ?: "{}").optString(key, "")
    } catch (e: Exception) {
        ""
    }

    private fun inCall(): Boolean {
        val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return am.mode == AudioManager.MODE_IN_CALL || am.mode == AudioManager.MODE_IN_COMMUNICATION
    }

    private fun check(text: String) {
        if (text.isBlank() || inCall()) return
        val words = text.lowercase().split(" ")
        if (words.any { it != "[unk]" && it in triggers }) triggerWake()
    }

    override fun onPartialResult(hypothesis: String?) {
        if (mode == "listening" && onPartial) check(parse(hypothesis, "partial"))
    }

    override fun onResult(hypothesis: String?) {
        handleFinal(hypothesis)
    }

    override fun onFinalResult(hypothesis: String?) {
        handleFinal(hypothesis)
    }

    private fun handleFinal(hypothesis: String?) {
        val text = parse(hypothesis, "text")
        if (mode == "calibrating") {
            if (text.isNotBlank()) KlarkBus.calibration(text)
        } else if (mode == "listening") {
            check(text)
        }
    }

    override fun onError(exception: Exception?) {
        KlarkBus.state("errore: " + (exception?.message ?: "sconosciuto"))
        main.postDelayed({ if (mode == "listening") startWake() }, 2000)
    }

    override fun onTimeout() {
        if (mode == "listening") startWake()
    }

    private fun triggerWake() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastWake < 2500) return
        lastWake = now
        closeAudio()
        mode = "paused"
        KlarkBus.state("awake")
        updateNotification()
        beep()
        val cb = KlarkBus.onWake
        val b = brain
        when {
            KlarkBus.activityVisible && cb != null -> cb()   // app aperta: parla lì
            b != null -> b.startSession()                     // app chiusa: conversazione solo vocale
            else -> launchUi()
        }
        // Se la schermata non prende la conversazione entro 12 secondi, torno ad ascoltare.
        main.postDelayed({ if (mode == "paused" && !sessionActive) startWake() }, 12000)
    }

    private fun beep() {
        try {
            val tg = ToneGenerator(AudioManager.STREAM_MUSIC, 70)
            tg.startTone(ToneGenerator.TONE_PROP_ACK, 180)
            main.postDelayed({ tg.release() }, 500)
        } catch (e: Exception) { }
    }

    private fun launchUi() {
        val i = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("klark_wake", true)
        if (Settings.canDrawOverlays(this)) {
            try {
                startActivity(i)
                return
            } catch (e: Exception) { }
        }
        // Senza il permesso "Mostra sopra altre app" uso una notifica a schermo intero.
        try {
            val pi = PendingIntent.getActivity(this, 1, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val n = NotificationCompat.Builder(this, CHANNEL_ALERT)
                .setSmallIcon(R.drawable.ic_stat_klark)
                .setContentTitle("Klark")
                .setContentText("Mi ha chiamato? Tocchi per parlare")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setTimeoutAfter(15000)
                .setFullScreenIntent(pi, true)
                .setContentIntent(pi)
                .build()
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(ALERT_ID, n)
        } catch (e: Exception) { }
    }
}
