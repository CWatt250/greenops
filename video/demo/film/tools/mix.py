#!/usr/bin/env python3
"""mix.py <picture.mp4> <out.mp4> — the film's sound: series music beds, UI sounds on picture events (build/sfx-cues.json)
and George (assets/vo/NN.wav at build/vo-cues.json). Music and effects duck under the voice (sidechain); picture is copied.
Music plan is at the bottom of this file and explained in MUSIC.md."""
import json, os, pathlib, subprocess, sys
P = pathlib.Path(__file__).resolve().parent.parent
src, out = sys.argv[1], sys.argv[2]
# MIX_PREFIX=v- and MIX_PLAN=music-plan-vertical.json mix the 9:16 cut
pre = os.environ.get('MIX_PREFIX', '')
sfx = json.load(open(P / f'build/{pre}sfx-cues.json')); vo = json.load(open(P / f'build/{pre}vo-cues.json'))
plan = json.load(open(P / os.environ.get('MIX_PLAN', 'music-plan.json')))
TOTAL = plan['total']
cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-i', src]; fc = []; n = 0
def add(path): 
    global n; cmd.extend(['-i', str(path)]); n += 1; return n
beds = []
for b in plan['beds']:
    i = add(P / 'assets/music' / b['file']); d = b['out'] - b['in']
    fc.append(f"[{i}:a]atrim=start={b.get('src', 0)}:duration={d},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,"
              f"afade=t=in:st=0:d={b.get('fade_in', 0.02)},afade=t=out:st={d - b.get('fade_out', 0.3)}:d={b.get('fade_out', 0.3)},"
              f"volume={b['vol']},adelay={int(b['in'] * 1000)}:all=1[b{i}]"); beds.append(f'[b{i}]')
fx = []
for c in sfx:
    i = add(P / 'assets/sfx' / (c['cue'] + '.mp3'))
    fc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={c['vol']},adelay={max(0, int(c['t'] * 1000))}:all=1[f{i}]"); fx.append(f'[f{i}]')
vs = []
for c in vo:
    i = add(P / 'assets/vo' / (c['key'] + '.wav'))
    fc.append(f"[{i}:a]aresample=48000,adelay={int(c['t'] * 1000)}:all=1[v{i}]"); vs.append(f'[v{i}]')
fc.append(''.join(beds) + f"amix=inputs={len(beds)}:normalize=0:dropout_transition=0,apad=whole_dur={TOTAL}[music]")
fc.append(''.join(fx) + f"amix=inputs={len(fx)}:normalize=0:dropout_transition=0,apad=whole_dur={TOTAL}[fx]")
fc.append(''.join(vs) + f"amix=inputs={len(vs)}:normalize=0:dropout_transition=0,apad=whole_dur={TOTAL},volume={plan['vo_gain']},asplit=2[vo][sc]")
fc.append("[music][fx]amix=inputs=2:normalize=0[bedfx]")
fc.append("[bedfx][sc]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=420:makeup=1[duck]")
fc.append("[vo]aformat=channel_layouts=stereo[vos]")
fc.append(f"[duck][vos]amix=inputs=2:normalize=0,alimiter=limit=0.9:level=0:latency=1,atrim=duration={TOTAL}[a]")
script = P / f'build/{pre}mix.filter'; script.write_text(';\n'.join(fc))
cmd += ['-filter_complex_script', str(script), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-t', str(TOTAL), out]
subprocess.run(cmd, check=True); print('wrote', out)
