package it.klark.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * Voce di Klark: ascolto dei comandi (riconoscimento vocale del telefono, gratuito,
 * funziona anche offline se è scaricato il pacchetto italiano) e sintesi vocale.
 * Tutti i metodi vanno chiamati sul thread principale.
 */
class VoiceIO(private val ctx: Context, private val js: (String) -> Unit) : RecognitionListener {

    private val main = Handler(Looper.getMainLooper())

    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var queued: Array<Any>? = null
    private var lastLevel = 0L
    @Volatile var voiceName: String? = null

    init {
        tts = TextToSpeech(ctx.applicationContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true
                tts?.setLanguage(Locale.ITALIAN)
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        js("Klark.native.onSpeakStart(" + JSONObject.quote(utteranceId ?: "") + ")")
                    }

                    override fun onDone(utteranceId: String?) {
                        js("Klark.native.onSpeakDone(" + JSONObject.quote(utteranceId ?: "") + ")")
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        onDone(utteranceId)
                    }

                    override fun onError(utteranceId: String?, errorCode: Int) {
                        onDone(utteranceId)
                    }

                    override fun onStop(utteranceId: String?, interrupted: Boolean) {
                        onDone(utteranceId)
                    }
                })
                val q = queued
                queued = null
                if (q != null) main.post { speak(q[0] as String, q[1] as String, q[2] as Float, q[3] as Float) }
            } else {
                js("Klark.native.onTtsError()")
            }
        }
    }

    // ---------- Sintesi vocale ----------

    fun speak(text: String, id: String, rate: Float, pitch: Float) {
        // voce neurale scelta nelle impostazioni: parla lei (offline, naturale)
        val q = JSONObject.quote(id)
        if (KlarkVoice.speak(ctx, text, rate,
                onStart = { main.post { js("Klark.native.onSpeakStart($q)") } },
                onDone = { main.post { js("Klark.native.onSpeakDone($q)") } })) return
        val t = tts
        if (t == null || !ttsReady) {
            queued = arrayOf<Any>(text, id, rate, pitch)
            return
        }
        t.setSpeechRate(rate)
        t.setPitch(pitch)
        val wanted = voiceName
        if (wanted != null) {
            try {
                t.voices?.firstOrNull { it.name == wanted }?.let { v -> t.setVoice(v) }
            } catch (e: Exception) { }
        }
        t.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
    }

    fun stopSpeaking() {
        KlarkVoice.stop()
        try { tts?.stop() } catch (e: Exception) { }
    }

    fun listVoices(): String {
        val arr = JSONArray()
        try {
            tts?.voices?.filter { it.locale.language == "it" }?.sortedBy { it.name }?.forEach { v ->
                arr.put(
                    JSONObject()
                        .put("name", v.name)
                        .put("network", v.isNetworkConnectionRequired)
                        .put("quality", v.quality)
                )
            }
        } catch (e: Exception) { }
        return arr.toString()
    }

    // ---------- Ascolto comandi ----------

    fun listen(preferOffline: Boolean) {
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) {
            js("Klark.native.onListenError('unavailable')")
            return
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(ctx).also { it.setRecognitionListener(this) }
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "it-IT")
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "it-IT")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
            // lascia fare pause naturali mentre si parla
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1600L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1300L)
            if (preferOffline) putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        try {
            recognizer?.startListening(intent)
        } catch (e: Exception) {
            js("Klark.native.onListenError('start')")
        }
    }

    fun stopListening() {
        try { recognizer?.cancel() } catch (e: Exception) { }
    }

    fun shutdown() {
        try { recognizer?.destroy() } catch (e: Exception) { }
        recognizer = null
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (e: Exception) { }
        tts = null
    }

    override fun onReadyForSpeech(params: Bundle?) {
        js("Klark.native.onListenState('ready')")
    }

    override fun onBeginningOfSpeech() {
        js("Klark.native.onListenState('speech')")
    }

    override fun onRmsChanged(rmsdB: Float) {
        val now = System.currentTimeMillis()
        if (now - lastLevel > 70 && !rmsdB.isNaN()) {
            lastLevel = now
            js("Klark.native.onLevel($rmsdB)")
        }
    }

    override fun onBufferReceived(buffer: ByteArray?) {}

    override fun onEndOfSpeech() {
        js("Klark.native.onListenState('end')")
    }

    override fun onError(error: Int) {
        js("Klark.native.onListenError('$error')")
    }

    override fun onResults(results: Bundle?) {
        val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: arrayListOf()
        val best = list.firstOrNull() ?: ""
        val alts = JSONArray()
        list.drop(1).take(3).forEach { alts.put(it) }
        js("Klark.native.onListenResult(" + JSONObject.quote(best) + "," + JSONObject.quote(alts.toString()) + ")")
    }

    override fun onPartialResults(partialResults: Bundle?) {
        val p = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
        js("Klark.native.onListenPartial(" + JSONObject.quote(p) + ")")
    }

    override fun onEvent(eventType: Int, params: Bundle?) {}
}
