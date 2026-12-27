package it.klark.app

import android.content.Context

/**
 * Chi ospita l'interfaccia/cervello JavaScript.
 * - MainActivity: l'app aperta a schermo intero
 * - ServiceBrain: il cervello che vive nel servizio e parla anche ad app chiusa
 */
interface BridgeHost {
    val context: Context
    val voice: VoiceIO
    val device: DeviceActions
    val inService: Boolean
    fun js(code: String)
    fun onPageReady()
    fun wokeFromBackground(): Boolean
    fun goBackground()
    fun keepScreenOn(on: Boolean)
    fun requestPermissions()
    /** Apre la scelta di un file zip (voce personale). Solo l'app aperta può farlo. */
    fun pickVoiceZip(): Boolean = false
}
