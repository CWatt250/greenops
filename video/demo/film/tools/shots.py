#!/usr/bin/env python3
"""shots.py — copy the capture screenshots (../capture/screens/*.png) into assets/shots as JPEGs for the film."""
import pathlib
from PIL import Image
HERE = pathlib.Path(__file__).resolve().parent.parent
SRC = HERE.parent / 'capture' / 'screens'; OUT = HERE / 'assets' / 'shots'
OUT.mkdir(parents=True, exist_ok=True)
n = 0
for p in sorted(SRC.glob('*.png')):
    if p.name.startswith('_') or p.name.endswith('-full.png'): continue
    out = OUT / (p.stem + '.jpg')
    if out.exists() and out.stat().st_mtime >= p.stat().st_mtime: continue
    Image.open(p).convert('RGB').save(out, quality=92, subsampling=0); n += 1
print(f'{n} shots converted → {OUT}')
