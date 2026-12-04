# George narrates the film: Kokoro-82M, voice bm_george, speed 0.95, British English, offline (same call as the
# AI Timeline repo's scripts/make.py). One clip per line in lines.json -> assets/vo/NN.wav + vo.json (durations).
# Usage: ~/.venvs/kokoro/bin/python narration/narrate.py [keys...]
import json, os, pathlib, subprocess, sys
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / 'assets' / 'vo'
MODELS = pathlib.Path(os.environ.get('KOKORO_MODELS', os.path.expanduser('~/AI_Agent/models/kokoro')))
spec = json.load(open(HERE / 'lines.json'))
assert spec['voice'] == 'bm_george' and spec['speed'] == 0.95 and spec['lang'] == 'en-gb'
OUT.mkdir(parents=True, exist_ok=True)
try: man = json.load(open(OUT / 'vo.json'))
except Exception: man = {}
only = set(sys.argv[1:])
k = None
for line in spec['lines']:
    key, text = line['key'], line['text']
    if only and key not in only: continue
    if not only and man.get(key, {}).get('text') == text and (OUT / f'{key}.wav').exists(): continue
    k = k or Kokoro(str(MODELS / 'kokoro-v1.0.onnx'), str(MODELS / 'voices-v1.0.bin'))
    samples, sr = k.create(text, voice=spec['voice'], speed=spec['speed'], lang=spec['lang'])
    raw = OUT / f'{key}.raw.wav'; sf.write(raw, samples, sr)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(raw), '-af', 'loudnorm=I=-16:TP=-1.5',
                    '-ar', '48000', '-ac', '1', str(OUT / f'{key}.wav')], check=True)
    raw.unlink()
    man[key] = {'text': text, 'dur': round(len(samples) / sr, 2), 'scene': line['scene']}
man = {key: man[key] for key in sorted(man) if any(l['key'] == key for l in spec['lines'])}
json.dump(man, open(OUT / 'vo.json', 'w'), indent=1)
total = 0
for key, m in man.items():
    total += len(m['text'].split()); print(key, f"{m['dur']:5.2f}s", '|', m['text'])
print('words:', total)
