#!/usr/bin/env python3
"""grid.py <shot.png> <out.jpg> x y w h [step] — crop a screenshot (CSS px at 2x) and draw a labelled CSS-pixel grid,
so polygon corners can be read off the real satellite image."""
import sys
from PIL import Image, ImageDraw, ImageFont
src, out, x, y, w, h = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7])
step = int(sys.argv[7]) if len(sys.argv) > 7 else 50
im = Image.open(src).convert('RGB').crop((x * 2, y * 2, (x + w) * 2, (y + h) * 2))
d = ImageDraw.Draw(im, 'RGBA')
try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
except Exception: f = ImageFont.load_default()
gx = (x // step + 1) * step
while gx < x + w:
    major = gx % (step * 2) == 0
    d.line([((gx - x) * 2, 0), ((gx - x) * 2, h * 2)], fill=(255, 255, 0, 150 if major else 70), width=1)
    if major: d.text(((gx - x) * 2 + 3, 2), str(gx), fill=(255, 255, 0, 255), font=f, stroke_width=2, stroke_fill=(0, 0, 0, 255))
    gx += step
gy = (y // step + 1) * step
while gy < y + h:
    major = gy % (step * 2) == 0
    d.line([(0, (gy - y) * 2), (w * 2, (gy - y) * 2)], fill=(0, 255, 255, 150 if major else 70), width=1)
    if major: d.text((3, (gy - y) * 2 + 2), str(gy), fill=(0, 255, 255, 255), font=f, stroke_width=2, stroke_fill=(0, 0, 0, 255))
    gy += step
im.save(out, quality=90)
