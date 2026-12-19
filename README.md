# KLARK — assistente vocale personale (versione a costo 0)

Klark è un'app Android in stile Jarvis. Ascolta sempre la parola **«Klark»**, anche a schermo spento e senza internet, accende lo schermo e risponde a voce. Non usa IA a pagamento né crediti: capisce i comandi con regole locali e prende le informazioni da servizi gratuiti (Open-Meteo, Wikipedia, ricerca web, Google News).

---

## 1. Creare l'APK (solo dal telefono, gratis)

1. Su **github.com** crea un nuovo repository chiamato `Klark` (**pubblico**, così GitHub Actions è gratuito e illimitato).
2. Nel repository: **Add file → Upload files** → carica `klark-progetto.zip` → **Commit changes**.
3. Ancora **Add file → Create new file**. Come nome scrivi esattamente `.github/workflows/build.yml`, incolla il contenuto del file `build.yml` e premi **Commit changes**.
4. Apri la scheda **Actions**: parte «Compila Klark» (circa 8-12 minuti). Quando diventa verde vai in **Releases** (sulla pagina principale del repository) e scarica `Klark.apk`.
5. Apri l'APK sul telefono e consenti l'installazione da «origini sconosciute».

Per aggiornare Klark: ricarica lo zip modificato (o i singoli file). La compilazione riparte da sola e il nuovo APK si installa sopra il vecchio senza perdere note e impostazioni.

## 2. Primo avvio (5 minuti, una volta sola)

Klark apre il pannello **SISTEMA**. Attiva tutto:

| Cosa | Perché |
|---|---|
| Microfono, telefono, SMS, contatti | Ascoltare, chiamare e scrivere per nome |
| Notifiche | Mostra che Klark è in ascolto |
| **Mostra sopra altre app** | Senza questo non può accendere lo schermo quando lo chiami |
| **Batteria senza limiti** | Altrimenti Android lo spegne dopo un po' |
| **Calibra «Klark»** | Impara come pronunci il nome. Fallo, migliora molto il riconoscimento |

**Sul Samsung, in più:**
- Impostazioni → Batteria → Limiti utilizzo in background → **App mai in sospensione** → aggiungi Klark.
- Per i comandi senza internet: app Google → Impostazioni → Voce → **Riconoscimento vocale offline** → scarica l'italiano.
- Facoltativo: Impostazioni → App → App predefinite → **App assistente digitale** → Klark. Così tenendo premuto il tasto laterale si apre Klark.

Dopo un riavvio del telefono, apri Klark una volta per riattivare l'ascolto (Android non permette di accendere il microfono da solo all'avvio).

## 3. Cosa puoi dirgli

- «Klark, che tempo fa a Civitavecchia?» … «e a Palermo?» … «e domani?»
- «Chi è Leonardo da Vinci?» · «Quanti anni ha Mattarella?» · «Notizie di sport»
- «Chiama mamma» · «Scrivi a Marco che arrivo tra 10 minuti» · «Manda un WhatsApp a Giulia: ci vediamo alle 8»
- «Apri WhatsApp» · «Metti Vasco Rossi su Spotify» · «Portami a piazza Navona»
- «Alza il volume» · «Volume al 30%» · «Accendi la torcia» · «Prossima canzone» · «Quanta batteria ho?»
- «Svegliami alle 7 e mezza» · «Timer di 5 minuti» · «Ricordami di comprare il latte alle 18»
- «Ricordati che ho parcheggiato in via Roma» … «Dove ho parcheggiato?»
- «Quanto fa 25 per 4» … «e diviso 5» · «Il 20% di 150»
- «Chiamami Samuele» · «Abito a Civitavecchia» · «Parla più lentamente» · «Usa WhatsApp per i messaggi»
- «Raccontami una barzelletta» · «Cosa sai fare?» · «Grazie» (chiude la conversazione)

## 4. Struttura del codice (dove mettere le mani)

```
app/src/main/java/it/klark/app/      ← parte Android (Kotlin)
  MainActivity.kt      schermata, collega l'interfaccia al telefono
  KlarkBridge.kt       elenco funzioni chiamabili dall'interfaccia (window.KlarkNative)
  WakeWordService.kt   ascolto continuo di «Klark» (Vosk, offline)
  VoiceIO.kt           riconoscimento comandi + voce di Klark
  DeviceActions.kt     chiamate, SMS, WhatsApp, app, volume, torcia, sveglie
  KlarkBus.kt          comunicazione servizio ↔ schermata, preferenze native

app/src/main/assets/web/             ← interfaccia e cervello (HTML/CSS/JS)
  index.html, css/hud.css             grafica HUD
  js/main.js                          avvio
  js/core/platform.js                 Android o browser
  js/core/session.js                  ciclo ascolta → capisce → risponde
  js/core/store.js                    salvataggio impostazioni, note, cronologia
  js/brain/router.js                  sceglie l'abilità giusta + contesto
  js/brain/context.js                 memoria della conversazione («e a Palermo?»)
  js/brain/personality.js             frasi e carattere di Klark
  js/brain/text.js, numbers.js        normalizzazione testo, numeri, orari
  js/skills/*.js                      UNA abilità per file (meteo, telefono, app…)
  js/ui/orb.js, hud.js, settings-panel.js   reattore animato, schermo, pannello SISTEMA

tools/test-brain.mjs                  56 conversazioni di prova (girano prima di ogni build)
.github/workflows/build.yml           compilazione automatica su GitHub
```

**Aggiungere un'abilità:** crea `js/skills/nome.js` con `id`, `match(u)` (riconosce la frase e restituisce un punteggio), `run(m, u, api)` (risponde con `{ say }`) e, se serve, `followUp` (frasi di seguito) e `resume` (risposte a una domanda di Klark). Poi aggiungila in `js/skills/index.js`.

**Cambiare il carattere:** modifica le frasi in `js/brain/personality.js` e `js/skills/smalltalk.js`.

## 5. Limiti onesti della versione a costo 0

- **Non è un'IA generativa.** Capisce bene i comandi previsti e risponde alle domande leggendo Wikipedia e i risultati di ricerca, ma non ragiona come ChatGPT. Su domande complesse o ambigue può rispondere in modo approssimativo o dire che non ha trovato nulla.
- **WhatsApp:** Klark apre la chat con il messaggio già scritto, ma l'invio finale va toccato a mano (WhatsApp non permette l'invio automatico alle app esterne). Gli SMS invece partono da soli.
- **Senza internet:** funzionano la parola «Klark», chiamate, SMS, app, volume, torcia, sveglie, timer, calcoli e note. Meteo, notizie e domande generali richiedono la rete.
- **Telefono bloccato:** le chiamate partono subito; per aprire altre app Android chiede prima lo sblocco.
- **Batteria:** l'ascolto continuo consuma un po' di batteria in più (di solito qualche punto percentuale al giorno).
- La chiave di firma è inclusa nel progetto per rendere semplici gli aggiornamenti: va bene per uso personale, non per pubblicare l'app sul Play Store.
