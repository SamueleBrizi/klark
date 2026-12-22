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

        /** Sicurezza minima (0-1) con cui deve sentire "Klark" per attivarsi. */
        private const val MIN_CONF = 0.92
        /** Durante la risposta serve ancora più certezza: la voce di Klark e i rumori non devono fermarlo. */
        private const val BARGE_CONF = 0.94
        /** "Klark" detto per bene dura almeno un quarto di secondo: i suoni brevi e le sillabe vengono ignorati. */
        private const val MIN_DUR = 0.25

        /**
         * Parole "civetta": quando qualcuno parla di altro, il riconoscitore sceglie queste
         * invece di forzare "Klark". Riduce moltissimo le attivazioni sbagliate.
         */
        private val FILLER = listOf(
            "che", "non", "sono", "per", "con", "una", "come", "cosa", "casa", "ciao", "bene", "allora", "quando", "dove",
            "oggi", "domani", "grazie", "perché", "va", "sì", "no", "poi", "anche", "molto", "tutto", "fare", "dire", "adesso",
            "ancora", "marco", "carla", "chiara", "clara", "carta", "parco", "porta", "classe", "calcio", "chiaro", "caro", "cara",
            "carlo", "club", "bar", "mare", "sole", "cane", "mamma", "papà", "amore", "tempo", "sera", "notte", "lavoro", "scuola",
            "macchina", "telefono", "messaggio", "video", "musica", "gioco", "parla", "ascolta", "guarda", "senti", "dimmi", "fammi",
            "metti", "apri", "chiama", "manda", "scrivi", "ehi", "eh", "ah", "oh", "beh", "mah", "lara", "laura", "luca", "paolo",
            "andrea", "giulia", "sara", "alex", "max", "black", "track", "park", "dark", "mark", "clarissa", "lacrima", "quasi",
            "qua", "là", "quello", "questo", "niente", "sempre", "mai", "vero", "cioè", "proprio", "comunque", "stasera",
            "clan", "clacson", "quark", "clic", "click", "classico", "clarinetto", "carica", "calma", "cloro", "clima",
            "claudio", "claudia", "clero", "crack", "clark kent", "larga", "largo", "parla", "barca", "marca", "sarda", "guardia",
            "arca", "arco", "carico", "chiama", "clara mia", "ok", "okay", "google", "alexa", "siri",
            "basta", "stop", "zitto", "zitta", "silenzio", "fermati"
        ).flatMap { it.split(" ") }.distinct()

        /** Mentre Klark parla, queste parole lo fermano anche senza dire "Klark". */
        private val STOP_WORDS = setOf("basta", "stop", "zitto", "zitta", "silenzio", "fermati")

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
        KlarkLog.add("Servizio di ascolto avviato")
        loadModel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        goForeground(statusText())
        return START_STICKY
    }

    override fun onDestroy() {
        KlarkLog.add("Servizio di ascolto fermato")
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

    /** Durante risposta/elaborazione: ascolta "Klark" per poter interrompere. */
    /** Parole che Klark sta pronunciando in questo momento: non devono interromperlo. */
    @Volatile private var ownWords: Set<String> = emptySet()
    @Volatile private var ownWordsUntil = 0L

    fun startBarge(host: BridgeHost, ignore: String = "") = onMain {
        KlarkBus.bargeHost = host
        val words = ignore.lowercase().split(Regex("[^\\p{L}]+")).filter { it.length > 1 }.toSet()
        if (words.isNotEmpty()) { ownWordsUntil = Long.MAX_VALUE; ownWords = words }
        else ownWordsUntil = System.currentTimeMillis() + 1800 // l'eco della mia voce arriva con un po' di ritardo
        if (mode == "barge") return@onMain // già in ascolto: aggiorno solo le parole da ignorare
        if (model == null) return@onMain
        startWake()
        sessionActive = true
        mode = "barge"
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
            KlarkLog.add("Android ha bloccato il riavvio in background: " + (e.message ?: ""))
            KlarkBus.state("errore: apra Klark per riattivare l'ascolto")
            postRestartNotice()
            stopSelf()
            false
        }
    }

    private fun postRestartNotice() {
        try {
            val pi = PendingIntent.getActivity(
                this, 2,
                Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            val n = NotificationCompat.Builder(this, CHANNEL_ALERT)
                .setSmallIcon(R.drawable.ic_stat_klark)
                .setContentTitle("Klark si è fermato")
                .setContentText("Tocchi qui per riattivare l'ascolto")
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ALERT_ID + 1, n)
        } catch (e: Exception) { }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        KlarkLog.add("App chiusa dalle recenti: il servizio resta attivo")
        super.onTaskRemoved(rootIntent)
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
                KlarkLog.add("Modello vocale caricato, parole: " + KlarkPrefs.wakeWords(this).joinToString(", "))
                startWake()
                KlarkAI.warmUp(this) // carica il cervello IA in anticipo
            },
            { e ->
                mode = "error"
                KlarkBus.state("errore modello: " + (e.message ?: ""))
                updateNotification()
            })
    }

    /** Il cervello vocale (pagina nascosta) si crea solo dopo che il microfono è già in ascolto. */
    private fun ensureBrain(): ServiceBrain? {
        if (brain == null) {
            try {
                brain = ServiceBrain(this)
                KlarkLog.add("Cervello vocale pronto")
            } catch (t: Throwable) {
                KlarkLog.add("Cervello vocale non disponibile: " + t.javaClass.simpleName + " " + (t.message ?: ""))
                brain = null
            }
        }
        return brain
    }

    private fun openRecognizer(grammar: String?): Boolean {
        val m = model ?: return false
        closeAudio()
        return try {
            val r = if (grammar == null) Recognizer(m, 16000.0f) else Recognizer(m, 16000.0f, grammar)
            if (grammar != null) r.setWords(true) // ci dà la "sicurezza" di ogni parola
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
        FILLER.filter { it !in triggers }.forEach { grammar.put(it) }
        grammar.put("[unk]")
        if (openRecognizer(grammar.toString())) {
            mode = "listening"
            sessionActive = false
            KlarkBus.state("listening")
            updateNotification()
            if (brain == null) main.postDelayed({ ensureBrain() }, 1500)
            main.postDelayed({ KlarkUpdate.check(this, false) }, 20000) // aggiornamenti anche ad app chiusa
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

    private var lastLogged = ""

    /** Sicurezza con cui è stata sentita una delle parole nel risultato finale (0 se assente o troppo breve). */
    private fun wordConfidence(hypothesis: String?, set: Collection<String> = triggers): Double {
        return try {
            val arr = JSONObject(hypothesis ?: "{}").optJSONArray("result") ?: return 0.0
            var best = 0.0
            for (i in 0 until arr.length()) {
                val w = arr.getJSONObject(i)
                if (w.optString("word") !in set) continue
                if (mode == "barge" && w.optString("word") in ownWords) continue
                val dur = w.optDouble("end", 1.0) - w.optDouble("start", 0.0)
                if (dur < MIN_DUR && w.optString("word") in triggers) continue
                best = maxOf(best, w.optDouble("conf", 0.0))
            }
            best
        } catch (e: Exception) {
            0.0
        }
    }

    private fun check(text: String, final: Boolean, hypothesis: String? = null) {
        if (text.isBlank() || inCall()) return
        val words = text.lowercase().split(" ").filter { it.isNotBlank() }
        val real = words.filter { it != "[unk]" }
        if (real.isNotEmpty()) {
            KlarkLog.lastHeard = text
            KlarkBus.heard(text)
        }
        if (mode == "barge" && System.currentTimeMillis() > ownWordsUntil) ownWords = emptySet()
        if (mode == "barge") {
            // la voce di Klark rientra nel microfono: ignoro le parole che sta dicendo lui
            val mine = real.filter { it in ownWords }
            if (mine.isNotEmpty() && real.all { it in ownWords || it == "[unk]" }) return
        }
        // Mentre parla: decide SOLO sul risultato finale, con sicurezza molto alta.
        // (prima reagiva anche ai parziali e si interrompeva da solo per rumori o per la sua stessa voce)
        if (mode == "barge") {
            if (!final) return
            if (real.size <= 2 && real.any { it in STOP_WORDS && it !in ownWords } && wordConfidence(hypothesis, STOP_WORDS) >= BARGE_CONF) {
                KlarkLog.add("Sentito \"$text\" mentre parlavo → mi fermo")
                triggerWake("stop")
                return
            }
            if (real.size <= 3 && wordConfidence(hypothesis) >= BARGE_CONF) triggerWake()
            else if (real.any { it in triggers }) KlarkLog.add("Sentito \"$text\" mentre parlavo → ignorato (non abbastanza sicuro)")
            return
        }
        if (!real.any { it in triggers }) return
        if (final) {
            val conf = wordConfidence(hypothesis)
            // "Klark" deve essere detto da solo o quasi (es. "ehi Klark"), non in mezzo a una frase
            val ok = conf >= MIN_CONF && real.size <= 3
            if (text != lastLogged) {
                lastLogged = text
                KlarkLog.add("Sentito \"$text\" (sicurezza ${(conf * 100).toInt()}%)" + if (ok) "" else " → ignorato")
            }
            if (ok) triggerWake()
        } else {
            // modalità reattiva (facoltativa): solo se "Klark" è l'unica parola sentita
            if (real.size == 1) triggerWake()
        }
    }

    override fun onPartialResult(hypothesis: String?) {
        if (mode == "listening" && onPartial) check(parse(hypothesis, "partial"), false)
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
        } else if (mode == "listening" || mode == "barge") {
            check(text, true, hypothesis)
        }
    }

    override fun onError(exception: Exception?) {
        KlarkLog.add("Errore microfono: " + (exception?.message ?: "sconosciuto"))
        KlarkBus.state("errore: " + (exception?.message ?: "sconosciuto"))
        main.postDelayed({ if (mode == "listening") startWake() }, 2000)
    }

    override fun onTimeout() {
        if (mode == "listening") startWake()
    }

    private fun triggerWake(kind: String = "wake") {
        val now = SystemClock.elapsedRealtime()
        if (now - lastWake < 2500) return
        lastWake = now
        if (mode == "barge") {
            // interruzione: blocco la risposta in corso e la conversazione riparte in ascolto
            KlarkLog.add(if (kind == "stop") "INTERROTTO con \"basta/stop\"" else "INTERROTTO con \"Klark\"")
            closeAudio()
            mode = "paused"
            beep()
            KlarkBus.bargeHost?.js("Klark.native.onBarge('$kind')")
            return
        }
        KlarkLog.add("ATTIVATO (app aperta: ${KlarkBus.activityVisible})")
        closeAudio()
        mode = "paused"
        KlarkBus.state("awake")
        updateNotification()
        beep()
        val cb = KlarkBus.onWake
        val b = if (KlarkBus.activityVisible && cb != null) null else ensureBrain()
        when {
            KlarkBus.activityVisible && cb != null -> cb()   // app aperta: parla lì
            b != null -> b.startSession()                     // app chiusa: conversazione solo vocale
            else -> launchUi()
        }
        // Se la conversazione non parte entro 5 secondi: notifica di riserva e torno ad ascoltare.
        main.postDelayed({
            if (mode == "paused" && !sessionActive) {
                KlarkLog.add("La conversazione non è partita: uso la notifica di riserva")
                launchUi()
                startWake()
            }
        }, 5000)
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
