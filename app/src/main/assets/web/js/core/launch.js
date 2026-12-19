// Dice all'utente cosa è successo quando Klark prova ad aprire un'app o una chat.

export async function report(result, api) {
  if (!result || result.ok) return;
  const say = (t) => api.platform.speak(api.persona.fill(t), api.store.settings);
  if (result.msg === 'notified') {
    await say("Con l'app chiusa Android non mi lascia aprirla da solo, {h}: le ho messo una notifica, la tocchi. Per farlo in automatico attivi Mostra sopra altre app in SISTEMA.");
  } else if (result.msg === 'not_found') {
    await say('Non riesco ad aprirla, {h}: sembra che l\'app non sia installata.');
  }
}
