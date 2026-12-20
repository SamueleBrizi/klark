package it.klark.app

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.RemoteException
import com.google.mediapipe.tasks.genai.llminference.LlmInference

/**
 * Il cervello IA gira in un PROCESSO SEPARATO (":ai").
 * Se il modello consuma troppa memoria o la scheda grafica dà problemi e il processo si chiude,
 * l'ascolto di "Klark", il pannello e tutti i comandi continuano a funzionare.
 * Comunicazione con il resto dell'app tramite messaggi (Messenger).
 */
class KlarkAIService : Service() {

    companion object {
        const val ASK = 1
        const val WARM = 2
        const val CANCEL = 3
        const val PARTIAL = 10
        const val DONE = 11
    }

    private lateinit var messenger: Messenger

    override fun onCreate() {
        super.onCreate()
        messenger = Messenger(Handler(Looper.getMainLooper()) { msg ->
            handle(msg)
            true
        })
    }

    override fun onBind(intent: Intent?): IBinder = messenger.binder

    private fun handle(msg: Message) {
        val b = msg.data ?: Bundle()
        val reply = msg.replyTo
        when (msg.what) {
            ASK -> {
                val id = b.getString("id") ?: return
                AIEngine.ask(
                    this,
                    b.getString("path") ?: "",
                    b.getBoolean("gpu"),
                    b.getString("prompt") ?: "",
                    { partial -> send(reply, PARTIAL, id, partial, null, 0, "") },
                    { text, err, ms, backend -> send(reply, DONE, id, text, err, ms, backend) }
                )
            }
            WARM -> {
                val path = b.getString("path") ?: return
                val gpu = b.getBoolean("gpu")
                Thread {
                    try {
                        AIEngine.ensure(this, path, gpu)
                        send(reply, DONE, "warm", "", null, 0, AIEngine.backend)
                    } catch (t: Throwable) {
                        send(reply, DONE, "warm", null, t.javaClass.simpleName, 0, "")
                    }
                }.start()
            }
            CANCEL -> AIEngine.cancel()
        }
    }

    private fun send(to: Messenger?, what: Int, id: String, text: String?, err: String?, ms: Long, backend: String) {
        if (to == null) return
        try {
            val m = Message.obtain(null, what)
            m.data = Bundle().apply {
                putString("id", id)
                putString("text", text)
                putString("err", err)
                putLong("ms", ms)
                putString("backend", backend)
            }
            to.send(m)
        } catch (e: RemoteException) {
        }
    }
}

/** Motore del modello (vive solo nel processo ":ai"). */
object AIEngine {
    private var llm: LlmInference? = null
    private var loadedKey = ""
    @Volatile var backend = ""
    @Volatile private var busy = false
    @Volatile private var cancelled = 0L
    @Volatile private var seq = 0L

    @Synchronized
    fun ensure(ctx: Context, path: String, gpu: Boolean): LlmInference {
        val key = "$path|$gpu"
        val cur = llm
        if (cur != null && loadedKey == key) return cur
        try { cur?.close() } catch (e: Exception) { }
        llm = null
        val created = if (gpu) {
            try {
                backend = "GPU"
                create(ctx, path, LlmInference.Backend.GPU)
            } catch (t: Throwable) {
                backend = "CPU"
                create(ctx, path, LlmInference.Backend.CPU)
            }
        } else {
            backend = "CPU"
            create(ctx, path, LlmInference.Backend.CPU)
        }
        llm = created
        loadedKey = key
        return created
    }

    private fun create(ctx: Context, path: String, be: LlmInference.Backend): LlmInference =
        LlmInference.createFromOptions(
            ctx.applicationContext,
            LlmInference.LlmInferenceOptions.builder()
                .setModelPath(path)
                .setMaxTokens(1024)
                .setPreferredBackend(be)
                .build()
        )

    fun cancel() {
        cancelled = seq
    }

    fun ask(
        ctx: Context, path: String, gpu: Boolean, prompt: String,
        onPartial: (String) -> Unit, onDone: (String?, String?, Long, String) -> Unit
    ) {
        if (busy) {
            onDone(null, "busy", 0, backend)
            return
        }
        busy = true
        val job = ++seq
        Thread {
            val t0 = System.currentTimeMillis()
            try {
                val model = ensure(ctx, path, gpu)
                val sb = StringBuilder()
                val future = model.generateResponseAsync(prompt) { partial, done ->
                    if (partial != null) sb.append(partial)
                    if (cancelled < job) onPartial(sb.toString())
                    if (done) {
                        busy = false
                        onDone(if (cancelled < job) sb.toString() else null, if (cancelled < job) null else "cancelled", System.currentTimeMillis() - t0, backend)
                    }
                }
                future.get()
            } catch (t: Throwable) {
                busy = false
                onDone(null, t.javaClass.simpleName + " " + (t.message ?: ""), System.currentTimeMillis() - t0, backend)
            }
        }.start()
    }
}
