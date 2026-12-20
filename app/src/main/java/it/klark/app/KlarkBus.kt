package it.klark.app

import android.content.Context
import org.json.JSONArray

/** Canale di comunicazione tra il servizio di ascolto e la schermata (stesso processo). */
object KlarkBus {
    @Volatile var activityVisible = false
    @Volatile var lastState = "off"

    var onWake: (() -> Unit)? = null
    var onState: ((String) -> Unit)? = null
    var onCalibration: ((String) -> Unit)? = null
    var onHeard: ((String) -> Unit)? = null
    @Volatile var bargeHost: BridgeHost? = null

    fun heard(text: String) {
        onHeard?.invoke(text)
    }

    fun state(s: String) {
        if (s != lastState) KlarkLog.add("Stato: $s")
        lastState = s
        onState?.invoke(s)
    }

    fun calibration(text: String) {
        onCalibration?.invoke(text)
    }
}

/** Impostazioni native salvate (parole di attivazione, sensibilità). */
object KlarkPrefs {
    private fun sp(c: Context) = c.getSharedPreferences("klark", Context.MODE_PRIVATE)

    val DEFAULT_WORDS = listOf("klark", "clark")

    /** Nomi comuni da NON usare mai come parola di attivazione (troppi falsi allarmi). */
    val BANNED = setOf("clara", "chiara", "carla", "carlo", "marco", "che", "e", "a", "la", "il")

    fun wakeWords(c: Context): List<String> {
        val raw = sp(c).getString("wake_words", null) ?: return DEFAULT_WORDS
        return try {
            val arr = JSONArray(raw)
            val list = (0 until arr.length()).map { arr.getString(it).lowercase().trim() }.filter { it.isNotEmpty() && it !in BANNED }
            if (list.isEmpty()) DEFAULT_WORDS else list
        } catch (e: Exception) {
            DEFAULT_WORDS
        }
    }

    fun setWakeWords(c: Context, json: String) {
        sp(c).edit().putString("wake_words", json).apply()
    }

    fun wakeOnPartial(c: Context): Boolean = sp(c).getBoolean("wake_partial", false)

    fun setWakeOnPartial(c: Context, v: Boolean) {
        sp(c).edit().putBoolean("wake_partial", v).apply()
    }

    fun wakeEnabled(c: Context): Boolean = sp(c).getBoolean("wake_enabled", true)

    fun setWakeEnabled(c: Context, v: Boolean) {
        sp(c).edit().putBoolean("wake_enabled", v).apply()
    }
}
