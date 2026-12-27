import json
cells = []
def md(t): cells.append({"cell_type": "markdown", "metadata": {}, "source": t.strip("\n")})
def code(t, title=None):
    src = ("#@title " + title + "\n" if title else "") + t.strip("\n")
    cells.append({"cell_type": "code", "metadata": {"cellView": "form"}, "execution_count": None, "outputs": [], "source": src})

md("""
# 🎙️ Klark — crea la tua voce

Questo laboratorio impara una voce da un file audio e crea il file da caricare in **Klark → SISTEMA → VOCE NEURALE → La mia voce → IMPORTA**.

**Come si usa (anche dal telefono):**
1. In alto: **Runtime → Cambia tipo di runtime → T4 GPU** → Salva.
2. Premi ▶ su ogni passo, **uno alla volta, in ordine** (aspetta la ✅ prima del successivo).
3. Al passo 2 carichi il file (o più file) con la voce: mp3, m4a, wav, ogg, anche note vocali di WhatsApp.
4. Il passo 4 dura circa 1–2 ore: **tieni questa pagina aperta** (con il salvataggio su Drive puoi riprendere se si interrompe).
5. Al passo 6 scarichi **klark-mia-voce.zip** e lo importi in Klark.

⚠️ Usa solo la tua voce o quella di una persona che ti ha dato il permesso.

💡 Più audio = voce più fedele: ideale **15–30 minuti** di parlato pulito, senza musica né rumori.
""")

code(r'''
import subprocess, sys, os, time
ok_gpu = subprocess.run("nvidia-smi", shell=True, capture_output=True).returncode == 0
if not ok_gpu:
    print("❌ Manca la GPU. In alto: Runtime → Cambia tipo di runtime → T4 GPU → Salva, poi ripremi ▶.")
else:
    print("⏳ Installo gli strumenti (5-8 minuti)...")
    def sh(c):
        r = subprocess.run(c, shell=True, capture_output=True, text=True)
        if r.returncode != 0:
            print(r.stdout[-2000:], r.stderr[-3000:]); raise SystemExit("❌ Installazione non riuscita al comando: " + c)
    sh("apt-get -qq update && apt-get -qq install -y build-essential cmake ninja-build ffmpeg > /dev/null")
    if not os.path.isdir("/content/piper1-gpl"):
        sh("cd /content && git clone -q https://github.com/OHF-Voice/piper1-gpl.git")
    # versione di PyTorch provata con Piper (le più recenti non sono compatibili)
    sh("pip -q install 'torch==2.8.*'")
    sh("cd /content/piper1-gpl && pip -q install -e '.[train]'")
    sh("cd /content/piper1-gpl && bash build_monotonic_align.sh")
    sh("cd /content/piper1-gpl && python3 setup.py build_ext --inplace")
    sh("pip -q install faster-whisper onnx sherpa-onnx==1.13.8 soundfile")
    print("✅ Strumenti pronti. Vai al passo 2.")
''', "1️⃣ Prepara gli strumenti")

code(r'''
SALVA_SU_DRIVE = True #@param {type:"boolean"}
import os, shutil
from google.colab import files
os.makedirs("/content/voce/originali", exist_ok=True)
if SALVA_SU_DRIVE:
    from google.colab import drive
    drive.mount("/content/drive")
    WORK = "/content/drive/MyDrive/Klark-voce"
else:
    WORK = "/content/voce/lavoro"
os.makedirs(WORK, exist_ok=True)
print("📤 Scegli il file (o i file) con la voce...")
up = files.upload()
for name, data in up.items():
    open(os.path.join("/content/voce/originali", name), "wb").write(data)
tot = len(os.listdir("/content/voce/originali"))
print(f"✅ Caricati {len(up)} file ({tot} in totale). Vai al passo 3.")
''', "2️⃣ Carica la voce")

code(r'''
import os, glob, subprocess, csv, re
import soundfile as sf, numpy as np
from faster_whisper import WhisperModel
ORIG = "/content/voce/originali"; DS = "/content/voce/dataset"; WAVS = DS + "/wavs"
os.makedirs(WAVS, exist_ok=True)
for f in glob.glob(WAVS + "/*.wav"): os.remove(f)
SR = 22050
print("⏳ Preparo l'audio e trascrivo quello che dice (qualche minuto)...")
try:
    model = WhisperModel("medium", device="cuda", compute_type="float16")
except Exception as e:
    print("(trascrizione su processore, un po' più lenta)")
    model = WhisperModel("medium", device="cpu", compute_type="int8")
rows, idx, total = [], 0, 0.0
for src in sorted(glob.glob(ORIG + "/*")):
    tmp = "/content/voce/tmp.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1", "-ar", str(SR), tmp], check=True)
    audio, _ = sf.read(tmp, dtype="float32")
    segs, _ = model.transcribe(tmp, language="it", word_timestamps=True, vad_filter=True)
    for s in segs:
        words = list(s.words or [])
        # spezzo i pezzi troppo lunghi sulle pause tra le parole
        chunks, cur = [], []
        for w in words:
            cur.append(w)
            if cur[-1].end - cur[0].start > 11 and len(cur) > 3:
                chunks.append(cur); cur = []
        if cur: chunks.append(cur)
        for ch in chunks:
            text = "".join(w.word for w in ch).strip()
            a, b = max(0.0, ch[0].start - 0.08), ch[-1].end + 0.12
            dur = b - a
            if dur < 1.0 or dur > 15 or len(text) < 3 or not re.search(r"[a-zA-Zàèéìòù]", text): continue
            clip = audio[int(a * SR):int(b * SR)]
            if len(clip) < SR * 0.8: continue
            peak = np.max(np.abs(clip)) or 1.0
            clip = (clip / peak * 0.9).astype("float32")
            name = f"c{idx:05d}.wav"; idx += 1
            sf.write(os.path.join(WAVS, name), clip, SR)
            rows.append((name, text.replace("|", " "))); total += dur
with open(DS + "/metadata.csv", "w", encoding="utf-8") as f:
    for n, t in rows: f.write(f"{n}|{t}\n")
print(f"✅ Pronti {len(rows)} pezzi, {total/60:.1f} minuti di voce.")
if total < 300: print("⚠️ Sono meno di 5 minuti: la voce verrà riconoscibile ma un po' robotica. Se puoi, carica più audio (passo 2) e ripeti questo passo.")
print("Esempi:"); [print("  •", t) for _, t in rows[:5]]
''', "3️⃣ Prepara i pezzi di voce (automatico)")

code(r'''
EPOCHE = 600 #@param {type:"slider", min:200, max:2000, step:100}
ORE_MASSIME = 2 #@param {type:"slider", min:0.5, max:4, step:0.5}
import os, glob, subprocess, urllib.request, sys, time, shutil, threading
CK_URL = "https://huggingface.co/datasets/rhasspy/piper-checkpoints/resolve/main/it/it_IT/serena/medium/epoch%3D14-step%3D83250.ckpt"
base = "/content/voce/base.ckpt"
logs = "/content/voce/allenamento"          # disco veloce di Colab
ripresa = WORK + "/ripresa.ckpt"            # copia di sicurezza (su Drive se attivo)
os.makedirs(logs, exist_ok=True)
args = []
if os.path.exists(ripresa):
    print("▶️ Riprendo l'allenamento da dove si era fermato.")
    args = ["--ckpt_path", ripresa]
else:
    if not os.path.exists(base):
        print("⏳ Scarico la voce italiana di partenza (circa 850 MB)...")
        urllib.request.urlretrieve(CK_URL, base)
    print("▶️ Parto dalla voce italiana di base.")
    args = ["--model.warmstart_ckpt", base]
h = int(ORE_MASSIME); m = int((ORE_MASSIME - h) * 60)
cmd = [sys.executable, "-m", "piper_tts.train", "fit",
       "--data.voice_name", "mia_voce",
       "--data.csv_path", "/content/voce/dataset/metadata.csv",
       "--data.audio_dir", "/content/voce/dataset/wavs",
       "--model.sample_rate", "22050",
       "--data.espeak_voice", "it",
       "--data.cache_dir", "/content/voce/cache",
       "--data.config_path", WORK + "/mia_voce.onnx.json",
       "--data.batch_size", "16",
       "--trainer.max_epochs", str(EPOCHE),
       "--trainer.max_time", f"00:{h:02d}:{m:02d}:00",
       "--trainer.default_root_dir", logs] + args

def ultimo():
    ck = glob.glob(logs + "/**/checkpoints/last.ckpt", recursive=True)
    return max(ck, key=os.path.getmtime) if ck else None

stop = False
def salva_ogni_tanto():
    # ogni 15 minuti copio l'ultimo salvataggio: se Colab si scollega, si riparte da lì
    while not stop:
        for _ in range(900):
            if stop: return
            time.sleep(1)
        u = ultimo()
        if u:
            shutil.copy(u, ripresa + ".tmp"); os.replace(ripresa + ".tmp", ripresa)
threading.Thread(target=salva_ogni_tanto, daemon=True).start()

print("⏳ Addestramento in corso: tieni aperta la pagina. Un aggiornamento al minuto qui sotto.")
t0 = time.time()
p = subprocess.Popen(cmd, cwd="/content/piper1-gpl", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
last, buf, shown, tail = "", "", 0.0, []
# la barra di avanzamento usa \r: leggo a caratteri e mostro un aggiornamento al minuto
while True:
    ch = p.stdout.read(1)
    if not ch: break
    if ch in "\r\n":
        line = buf.strip(); buf = ""
        if not line: continue
        tail = (tail + [line])[-15:]
        if "Epoch" in line: last = line[-150:]
        if "Error" in line or "error:" in line: print(line[-300:], flush=True)
        if time.time() - shown > 60 and last:
            shown = time.time(); print(f"[{(time.time()-t0)/60:5.1f} min] {last}", flush=True)
    else:
        buf += ch
p.wait(); stop = True
u = ultimo()
if u:
    shutil.copy(u, ripresa)
if p.returncode != 0 or not u:
    print("❌ L'addestramento si è fermato. Ultime righe:"); print("\n".join(tail))
else:
    print("✅ Addestramento finito (o tempo massimo raggiunto). Vai al passo 5.")
''', "4️⃣ Addestra la voce (1-2 ore)")

code(r'''
import glob, os, sys, subprocess, json, onnx, shutil, urllib.request, tarfile
from IPython.display import Audio, display
logs = "/content/voce/allenamento"
# preferisco il salvataggio che "suona meglio" (val_mos), altrimenti il più recente
mos = glob.glob(logs + "/**/checkpoints/*val_mos=*.ckpt", recursive=True)
if mos:
    ck = max(mos, key=lambda f: float(f.rsplit("val_mos=", 1)[1][:-5]))
else:
    cand = glob.glob(logs + "/**/checkpoints/last.ckpt", recursive=True)
    ck = max(cand, key=os.path.getmtime) if cand else WORK + "/ripresa.ckpt"
print("Uso:", os.path.basename(ck))
OUT = "/content/voce/klark"; shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
raw = "/content/voce/mia_voce.onnx"
subprocess.run([sys.executable, "-m", "piper_tts.train.export_onnx", "--checkpoint", ck, "--output-file", raw], cwd="/content/piper1-gpl", check=True)
cfg = json.load(open(WORK + "/mia_voce.onnx.json", encoding="utf-8"))
m = onnx.load(raw)
del m.metadata_props[:]
meta = {"model_type": "vits", "comment": "piper", "language": "Italian", "voice": cfg["espeak"]["voice"], "has_espeak": 1,
        "n_speakers": cfg.get("num_speakers", 1), "sample_rate": cfg["audio"]["sample_rate"]}
for k, v in meta.items():
    q = m.metadata_props.add(); q.key = k; q.value = str(v)
onnx.save(m, OUT + "/mia-voce.onnx")
with open(OUT + "/tokens.txt", "w", encoding="utf-8") as f:
    # Klark legge un simbolo per riga (i dittonghi a più lettere non servono all'italiano)
    for s, ids in cfg["phoneme_id_map"].items():
        if len(s) == 1: f.write(f"{s} {ids[0]}\n")
# dati della pronuncia italiana (stessi delle voci di Klark)
tb = "/content/voce/espeak.tar.bz2"
if not os.path.exists(tb):
    urllib.request.urlretrieve("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-it_IT-riccardo-x_low.tar.bz2", tb)
with tarfile.open(tb) as t:
    t.extractall("/content/voce/espeak_tmp")
shutil.copytree(glob.glob("/content/voce/espeak_tmp/*/espeak-ng-data")[0], OUT + "/espeak-ng-data")
# prova: la faccio parlare come farà Klark
import sherpa_onnx
tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
    vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=OUT + "/mia-voce.onnx", tokens=OUT + "/tokens.txt", data_dir=OUT + "/espeak-ng-data"), num_threads=2)))
a = tts.generate("Buongiorno signore. Sono Klark, e da oggi parlo con questa voce. Tutti i sistemi sono operativi.", sid=0, speed=1.0)
print("✅ Ecco come suona. Se ti piace vai al passo 6, altrimenti ripeti il passo 4 per allenarla ancora.")
display(Audio(a.samples, rate=a.sample_rate))
''', "5️⃣ Prepara il file per Klark e ascolta la prova")

code(r'''
import shutil, os
from google.colab import files
zipf = shutil.make_archive("/content/klark-mia-voce", "zip", "/content/voce/klark")
if 'WORK' in globals() and WORK.startswith("/content/drive"):
    shutil.copy(zipf, WORK + "/klark-mia-voce.zip")
    print("💾 Copia salvata anche su Google Drive, cartella Klark-voce.")
print(f"✅ File pronto ({os.path.getsize(zipf)/1e6:.0f} MB). Ora in Klark: SISTEMA → VOCE NEURALE → La mia voce → IMPORTA, e scegli klark-mia-voce.zip dai Download.")
files.download(zipf)
''', "6️⃣ Scarica la voce per Klark")

nb = {"nbformat": 4, "nbformat_minor": 0, "metadata": {"colab": {"provenance": [], "gpuType": "T4", "name": "Klark - crea la tua voce"}, "kernelspec": {"name": "python3", "display_name": "Python 3"}, "accelerator": "GPU"}, "cells": cells}
json.dump(nb, open("klark_voce.ipynb", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
# controllo sintassi del codice di ogni cella
import ast
for c in cells:
    if c["cell_type"] == "code":
        ast.parse(c["source"])
print("ok", len(cells), "celle")
