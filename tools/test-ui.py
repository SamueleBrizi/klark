# Prova automatica dell'interfaccia (app e pannello fluttuante) con un "Android finto".
# Simula: avvio, parola "Klark", ascolto di una frase, risposta, interruzione, chiusura del pannello.
import asyncio, json, sys, subprocess, os, time
from playwright.async_api import async_playwright

WEB = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'assets', 'web')

FAKE = r"""
window.__log = [];
window.__heard = ['che ore sono', 'aggiungi pane alla lista della spesa'];
window.KlarkNative = new Proxy({}, { get(_, name) {
  const J = (o) => JSON.stringify(o);
  const ok = J({ ok: true });
  const impl = {
    isNative: () => true, isService: () => location.pathname.includes('overlay'),
    ready: () => __log.push('ready'), wokeFromBackground: () => true,
    goBackground: () => __log.push('goBackground'), keepScreenOn: () => {},
    speak: (text, id) => { __log.push('speak:' + text); setTimeout(() => Klark.native.onSpeakDone(id), window.__speakMs || 30); },
    stopSpeaking: () => __log.push('stopSpeaking'),
    listVoices: () => '[]', setVoice: () => {},
    listen: () => { const t = __heard.shift(); __log.push('listen'); setTimeout(() => (t && t !== '__silence') ? Klark.native.onListenResult(t) : Klark.native.onListenError('7'), 60); },
    stopListening: () => {}, sessionStart: () => __log.push('sessionStart'), sessionEnd: () => __log.push('sessionEnd'),
    bargeIn: (on) => __log.push('barge:' + on),
    startWakeService: () => {}, stopWakeService: () => {}, wakeEnabled: () => true, wakeState: () => 'listening',
    getWakeWords: () => '["klark"]', setWakeWords: () => {}, getWakeSensitivity: () => false, setWakeSensitivity: () => {},
    calibrateStart: () => {}, calibrateStop: () => {},
    permissions: () => J({ mic: true, phone: true, sms: true, contacts: true, notifications: true, overlay: true, battery: true, autosend: false }),
    requestPermissions: () => {}, openSettings: () => {}, isOnline: () => !!window.__online,
    neuralStatus: () => J({ selected: 'riccardo', progress: {}, voices: [{ id: 'riccardo', name: 'Riccardo', desc: 'Voce maschile italiana', size: 26, installed: true }, { id: 'paola', name: 'Paola', desc: 'Voce femminile italiana', size: 67, installed: false }, { id: 'mia', name: 'La mia voce', desc: 'Creata con il laboratorio', installed: false, custom: true }] }),
    neuralSelect: (id) => __log.push('neural:' + id), neuralDownload: (id) => 'downloading', neuralDelete: () => {}, neuralImport: () => true,
    clipboard: (t) => { __log.push('clipboard:' + t.slice(0, 20)); return ok; },
    httpPost: (url, body, headers, t, id) => {
      const b = JSON.parse(body);
      const last = b.contents[b.contents.length - 1];
      const fr = last.parts.find((x) => x.functionResponse);
      const parts = fr ? [{ text: 'Ecco lo script, signore: conta le righe di un file.' }]
        : [{ functionCall: { name: 'mostra_codice', args: { linguaggio: 'python', nome_file: 'conta.py', codice: 'import sys\nprint(len(open(sys.argv[1]).readlines()))' } } }];
      setTimeout(() => Klark.native.onHttp(id, J({ ok: true, status: 200, body: J({ candidates: [{ content: { role: 'model', parts } }] }) })), 50);
    },
    http: (url, id) => setTimeout(() => Klark.native.onHttp(id, J({ ok: false, status: 0, body: '' })), 10),
    battery: () => J({ ok: true, level: 80, charging: false }),
    alarmList: () => J({ ok: true, list: [] }),
    aiStatus: () => J({ installed: true, active: 'fast', lastMs: 2400, backend: 'GPU', free: 5e9, fast: {}, full: {} }),
    diagnostics: () => J({ lines: ['test'], service: true, state: 'listening', words: ['klark'] }),
    autoSendEnabled: () => false,
  };
  return impl[name] || (() => ok);
}});
"""

async def run_page(p, page_name, steps):
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    pg = await b.new_page(viewport={'width': 390, 'height': 844 if page_name == 'index.html' else 210}, device_scale_factor=2)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None)
    await pg.add_init_script(FAKE)
    await pg.goto(f'http://localhost:8766/{page_name}')
    await pg.wait_for_timeout(800)
    res = await steps(pg)
    await pg.screenshot(path=f'/tmp/ui-{page_name}.png')
    log = await pg.evaluate('window.__log')
    await b.close()
    return errs, log, res

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd=WEB, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fails = 0
    try:
        async with async_playwright() as p:
            # 1) App: parola di attivazione -> ascolto -> risposta -> seconda frase -> fine
            async def app_steps(pg):
                await pg.evaluate('Klark.native.onWake(false)')
                await pg.wait_for_timeout(2500)
                return await pg.evaluate("document.getElementById('klark-text').textContent")
            errs, log, txt = await run_page(p, 'index.html', app_steps)
            ok = not errs and 'sessionStart' in log and any(l.startswith('speak:Sono le') or l.startswith("speak:È") for l in log) and any('lista della spesa' in l for l in log) and 'sessionEnd' in log
            print(('✅' if ok else '❌'), 'App: "Klark" → domanda → risposta → seconda domanda → fine', '| errori:', errs[:3]); fails += not ok
            print('     log:', [l for l in log if l.startswith('speak') or l.startswith('barge') or l in ('sessionStart','sessionEnd')][:10])

            # 2) Pannello fluttuante: attivazione da servizio, risposta, chiusura automatica
            async def ov_steps(pg):
                await pg.evaluate("window.__heard = ['che giorno è']")
                await pg.evaluate('Klark.native.onWake(true)')
                await pg.wait_for_timeout(3500)
                return await pg.evaluate("document.getElementById('klark-text').textContent")
            errs, log, txt = await run_page(p, 'overlay.html', ov_steps)
            ok = not errs and any(l.startswith('speak:Oggi è') for l in log) and 'goBackground' in log
            print('     log:', log[:10])
            print(('✅' if ok else '❌'), 'Pannello: attivazione ad app chiusa → risposta → si chiude da solo', '| errori:', errs[:3]); fails += not ok

            # 3) Interruzione con "Klark" mentre pensa/parla + chiusura con ✕ annulla tutto
            async def barge_steps(pg):
                await pg.evaluate("window.__heard = ['raccontami una storia', 'che ore sono']")
                await pg.evaluate("window.__speakMs = 2500")
                await pg.evaluate('Klark.native.onWake(true)')
                await pg.wait_for_timeout(3200)
                await pg.evaluate('Klark.native.onBarge()')
                await pg.wait_for_timeout(1500)
                await pg.click('#ov-close')
                await pg.wait_for_timeout(500)
                return True
            errs, log, _ = await run_page(p, 'overlay.html', barge_steps)
            i_stop = log.index('stopSpeaking') if 'stopSpeaking' in log else -1
            ok = not errs and i_stop > 0 and 'listen' in log[i_stop:] and log[-2:] == ['goBackground', 'sessionEnd'] and 'stopSpeaking' in log[-4:]
            print(('✅' if ok else '❌'), 'Interruzione con "Klark" e chiusura con ✕', '| errori:', errs[:3]); fails += not ok
            print('     log:', [x[:40] for x in log[:16]])

            # 4) Gioco: se l'utente sta in silenzio o risponde a caso, Klark NON chiude la conversazione
            async def quiz_steps(pg):
                await pg.evaluate("window.__heard = ['facciamo un quiz', '__silence', 'la mia bicicletta rossa', '__silence', 'basta', 'vai in stand by']")
                await pg.evaluate('Klark.native.onWake(true)')
                await pg.wait_for_timeout(5000)
                return True
            errs, log, _ = await run_page(p, 'overlay.html', quiz_steps)
            heard_after = [l for l in log if l.startswith('speak:')]
            ok = not errs and any('quiz' in l.lower() and ('fine' in l.lower() or 'interrotto' in l.lower()) for l in log) and any('Le opzioni erano' in l for l in log) and 'sessionEnd' in log and log.count('listen') >= 4
            print(('✅' if ok else '❌'), 'Quiz: silenzi e risposte fuori tema non chiudono; chiude solo con "stand by"', '| errori:', errs[:3]); fails += not ok
            print('     log:', [x[:45] for x in heard_after])

            # 5) "basta" detto mentre parla lo ferma (senza dire Klark)
            async def stop_steps(pg):
                await pg.evaluate("window.__heard = ['raccontami una storia', 'che giorno è']; window.__speakMs = 2500")
                await pg.evaluate('Klark.native.onWake(true)')
                await pg.wait_for_timeout(3200)
                await pg.evaluate("Klark.native.onBarge('stop')")
                await pg.wait_for_timeout(3500)
                return True
            errs, log, _ = await run_page(p, 'overlay.html', stop_steps)
            ok = not errs and 'stopSpeaking' in log and any(l.startswith('speak:Oggi è') for l in log)
            print(('✅' if ok else '❌'), '"Basta" mentre parla: si ferma e ascolta la domanda dopo', '| errori:', errs[:3]); fails += not ok

            # 6) Pannello SISTEMA si apre senza errori
            async def settings_steps(pg):
                await pg.click('#btn-settings'); await pg.wait_for_timeout(600)
                return await pg.evaluate("(document.getElementById('settings-body').innerText.includes('non disponibile') ? -1 : document.getElementById('settings-body').innerText.length)")
            errs, log, n = await run_page(p, 'index.html', settings_steps)
            ok = not errs and n > 500
            print(('✅' if ok else '❌'), 'Pannello SISTEMA (permessi, IA, diagnostica)', '| errori:', errs[:3]); fails += not ok

            # 7) Codice da Gemini: riquadro completo nell'app, voce senza codice, COPIA funziona, salvato nel REGISTRO
            async def code_steps(pg):
                await pg.evaluate("localStorage.setItem('klark.v1', JSON.stringify({settings: {geminiKey: 'AQ.test', firstRunDone: true}}))")
                await pg.reload()
                await pg.wait_for_timeout(800)
                await pg.evaluate("document.querySelectorAll('.panel.open').forEach((x) => x.classList.remove('open'))")
                await pg.evaluate("window.__online = true; window.__heard = ['scrivimi uno script python che conta le righe di un file', '__silence']")
                await pg.evaluate('Klark.native.onWake(false)')
                await pg.wait_for_timeout(2500)
                has = await pg.evaluate("!!document.querySelector('#klark-code .code-pre') && document.querySelector('#klark-code .code-pre').textContent.includes('readlines')")
                await pg.click('#klark-code [data-code-act=copy]')
                await pg.wait_for_timeout(200)
                await pg.screenshot(path='/tmp/ui-code.png')
                await pg.click('#btn-log')
                await pg.wait_for_timeout(400)
                inlog = await pg.evaluate("!!document.querySelector('#log-body .code-box')")
                return has, inlog
            errs, log, (has, inlog) = await run_page(p, 'index.html', code_steps)
            ok = not errs and has and inlog and any(l.startswith('clipboard:import sys') for l in log) and not any('import sys' in l for l in log if l.startswith('speak:'))
            print(('✅' if ok else '❌'), 'Codice: riquadro completo + COPIA + REGISTRO, a voce solo la spiegazione', '| errori:', errs[:3]); fails += not ok

    finally:
        srv.terminate()
    print('\nTutte le prove interfaccia superate' if not fails else f'\n{fails} prove interfaccia fallite')
    sys.exit(1 if fails else 0)

asyncio.run(main())
