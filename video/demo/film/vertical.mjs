// vertical.mjs — the 9:16 cut (1080x1920, about 30 s). Same screenshots, same numbers, same George clips as
// the master; re-framed for a phone. Writes vertical/index.html plus build/v-*.json for the sound mix.
// Usage: node vertical.mjs   (after node build.mjs, which checks the numbers)
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const man = JSON.parse(readFileSync(join(HERE, '../capture/screens/manifest.json'), 'utf8'));
const vo = JSON.parse(readFileSync(join(HERE, 'assets/vo/vo.json'), 'utf8'));
const NUM = JSON.parse(readFileSync(join(HERE, 'build/numbers.json'), 'utf8'));
const BEAT = 0.46875, B = (n) => Math.round(n * BEAT * 1000) / 1000, r2 = (n) => Math.round(n * 1000) / 1000;

// [id, first beat, last beat]
const SEG = [['logo', 0, 8], ['measure', 8, 20], ['route', 20, 32], ['crew', 32, 48], ['money', 48, 56], ['finish', 56, 68]];
const st = (id) => B(SEG.find((s) => s[0] === id)[1]);
const TOTAL = B(SEG.at(-1)[2]);
// George: clips from the master, re-timed
const VO = { '02': 0.25, '06': 3.9, '11': 9.85, '12': 15.2, '15': 19.6, '16': 22.7, '21': 26.75 };

const OPS = [], SFX = [], DEV = {}, ringN = {};
const o = (op, a) => OPS.push({ op, ...a, t: a.t === null ? null : r2(a.t) });
const fx = (t, cue, vol = 0.45) => SFX.push({ t: r2(t), cue, vol });
const mid = (r, ax = 0.5, ay = 0.5) => [r.x + r.w * ax, r.y + r.h * ay];
const show = (id, t, fade = 0) => o('show', { id, t, fade });
const hide = (id, t, fade = 0) => o('hide', { id, t, fade });
const cam = (dev, r, t, d = 0.8, ease) => o('cam', { dev, r, t, d, ease });
const tap = (dev, p, t) => { o('click', { dev, p, t }); fx(t, 'click-soft', 0.5); };
const curOn = (dev, p, t) => o('curOn', { dev, p, t });
const curOff = (dev, t) => o('curOff', { dev, t });
const curTo = (dev, p, t, d = 0.4, ease) => o('curTo', { dev, p, t, d, ease });
const ring = (dev, r, t, d, pad = 6, snd = 'pop') => { const n = (ringN[dev] = (ringN[dev] ?? 0) + 1); o('ring', { dev, id: `${dev}-g${n}`, r, t, d, pad }); if (snd) fx(t, snd, 0.38); };
const rings = (dev) => Array.from({ length: ringN[dev] ?? 0 }, (_, i) => `<div id="${dev}-g${i + 1}" class="ring"></div>`).join('');
const tw = (id, from, to, t, d, ease = 'power3.out') => o('tw', { id, from, to, t, d, ease });
const slam = (id, t, from) => o('slam', { id, t, from });
const J = (n) => `assets/shots/${n}.jpg`;
/** A framed crop of a desktop screenshot: `h` px tall, showing the region the camera is pointed at. */
const win = (id, h, shots, inner) => { DEV[id] = { k: 1, w: 1000 }; return () => `<div id="${id}" class="win" style="height:${h}px"><div id="${id}-page" class="wpage">${shots.map((n, i) => `<img id="${id}-s${i}" class="wshot${i === 0 ? ' on' : ''}" src="${J(n)}">`).join('')}${inner()}</div></div>`; };
const title = (id, kick, a, b) => `<div class="vkick" id="${id}-k">${kick}</div><div class="vtitle"><span id="${id}-a">${a}</span><span id="${id}-b" class="amber">${b}</span></div>`;
const titleIn = (id, t) => { tw(`${id}-k`, { opacity: 0 }, { opacity: 1 }, t, 0.25, 'none'); slam(`${id}-a`, t + 0.03, { x: -70 }); slam(`${id}-b`, t + 0.2, { x: -70 }); };
const seg = (id, inner) => { const [, a, z] = SEG.find((s) => s[0] === id); return `<div id="vs-${id}" class="clip scene" data-start="${B(a)}" data-duration="${r2(B(z) - B(a))}" data-track-index="${SEG.findIndex((s) => s[0] === id) % 2}"><div class="grid"></div>${inner}</div>`; };
const out = [];

// ── logo ──────────────────────────────────────────────────────────────────────
{
  const t0 = 0;
  fx(t0, 'impact-bass-1', 0.85); fx(t0 + 0.45, 'sparkle', 0.35);
  tw('vl-mark', { scale: 2.4, opacity: 0, rotation: -14 }, { scale: 1, opacity: 1, rotation: 0 }, t0 + 0.02, 0.3, 'power4.out');
  'LawnWatt'.split('').forEach((c, i) => tw(`vl-w${i}`, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, t0 + 0.22 + i * 0.045, 0.3, 'back.out(2)'));
  tw('vl-line', { scaleX: 0 }, { scaleX: 1 }, t0 + 0.75, 0.45); tw('vl-sub', { opacity: 0, y: 16 }, { opacity: 1, y: 0 }, t0 + 0.95, 0.35);
  out.push(() => seg('logo', `<div class="glow"></div><img id="vl-mark" class="vlmark" src="assets/mark-lawnwatt.svg">
    <div class="vlword">${'LawnWatt'.split('').map((c, i) => `<span id="vl-w${i}">${c}</span>`).join('')}</div>
    <div id="vl-line" class="vlline"></div><div id="vl-sub" class="vlsub">BUILT FOR TLC<br>LANDSCAPE MANAGEMENT</div>`));
}

// ── measure ───────────────────────────────────────────────────────────────────
{
  const t0 = st('measure'), W = 'vm';
  const shapes = man.measure.shapes;
  const COLORS = { turf: '#7CF29A', hardscape: '#E6EDF5', bed: '#F5A623', edging: '#6FD3FF' };
  const REG = { x: 575, y: 182, w: 770 };
  const w = win(W, 860, ['m03-plaza', 'm20-measured'], () => `<svg class="lines" viewBox="0 0 1920 1080" width="1920" height="1080">`
    + shapes.map((s) => { const line = s.kind === 'line'; const d = 'M' + s.pts.map((p) => p.join(' ')).join(' L') + (line ? '' : ' Z'); return `<path id="vt-f-${s.key}" d="${d}" fill="${line ? 'none' : COLORS[s.type]}" fill-opacity="0"/><path id="vt-${s.key}" d="${d}" fill="none" stroke="${COLORS[s.type]}" stroke-width="5" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`; }).join('') + `</svg>` + rings(W));
  cam(W, REG, null); titleIn('vm', t0); fx(t0 - 0.05, 'whoosh', 0.45);
  tw(W, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, t0, 0.4);
  const win_ = [[0.35, 1.2], [1.25, 1.75], [1.8, 2.3], [2.35, 2.65], [2.7, 3.0], [3.05, 3.4]];
  shapes.forEach((s, i) => {
    const [a, z] = win_[i].map((x) => t0 + x);
    o('dash', { id: `vt-${s.key}`, t: a, d: z - a }); fx(a, 'click-soft', 0.3); fx(z, 'pop', 0.4);
    if (s.kind !== 'line') tw(`vt-f-${s.key}`, { attr: { 'fill-opacity': 0 } }, { attr: { 'fill-opacity': 0.34 } }, z, 0.25);
  });
  tw('vm-hud', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, t0 + 0.3, 0.3);
  o('count', { id: 'vm-n', from: 0, to: Number(NUM.turf.replace(/,/g, '')), t: t0 + 0.4, d: 3.0, fmt: 'int' }); fx(t0 + 0.4, 'data-pulse', 0.35);
  const tCut = t0 + 3.5;
  show('vm-s1', tCut); fx(tCut, 'ui-lock', 0.6); tw('vm-hud', { scale: 1.1 }, { scale: 1 }, tCut, 0.3);
  shapes.forEach((s) => { hide(`vt-${s.key}`, tCut); hide(`vt-f-${s.key}`, tCut); });
  cam(W, { x: REG.x - 40, y: REG.y - 20, w: REG.w + 80 }, tCut, 2.0, 'power1.out');
  out.push(() => seg('measure', title('vm', 'MEASURE · ON SATELLITE', 'TRACE IT.', 'MEASURED.') + w()
    + `<div id="vm-hud" class="vhud"><small>TOTAL TURF</small><div><span id="vm-n">0</span><i>sq ft</i></div></div>`));
}

// ── route ─────────────────────────────────────────────────────────────────────
{
  const t0 = st('route'), r = man.route, W = 'vr';
  const order = (m) => [...m].sort((a, b) => Number(a.n) - Number(b.n));
  const path = (m) => 'M' + order(m).map((p) => `${p.x} ${p.y}`).join(' L');
  const after = order(r.after.markers);
  const w = win(W, 830, ['r02-before', 'r05-after'], () => `<svg class="lines" viewBox="0 0 1920 1080" width="1920" height="1080">`
    + `<path id="vr-red" d="${path(r.before.markers)}" fill="none" stroke="#E5484D" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`
    + `<path id="vr-grn" d="${path(r.after.markers)}" fill="none" stroke="#19c463" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`
    + after.map((m, i) => `<div id="vr-mk${i}" class="mk" style="left:${m.x}px;top:${m.y}px">${m.n}</div>`).join(''));
  cam(W, { x: 715, y: 30, w: 1170 }, null); titleIn('vr', t0); fx(t0 - 0.05, 'whoosh', 0.45);
  tw(W, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, t0, 0.4);
  o('dash', { id: 'vr-red', t: t0 + 0.2, d: 1.2, ease: 'power1.inOut' });
  tw('vr-hud', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, t0 + 0.3, 0.3);
  const tOpt = B(23.5);
  fx(tOpt - 1.2, 'riser', 0.4); fx(tOpt, 'impact-bass-2', 0.7);
  tw('vr-flash', { opacity: 0.85 }, { opacity: 0 }, tOpt, 0.45, 'power2.out');
  show('vr-s1', tOpt); tw('vr-red', null, { opacity: 0 }, tOpt, 0.15, 'none');
  hide('vr-a', tOpt); hide('vr-b', tOpt); slam('vr-c', tOpt + 0.03, { x: -70 }); slam('vr-d', tOpt + 0.2, { x: -70 });
  o('dash', { id: 'vr-grn', t: tOpt + 0.1, d: 1.6, ease: 'power1.inOut' });
  after.forEach((m, i) => { tw(`vr-mk${i}`, { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1 }, tOpt + 0.1 + (i * 1.6) / (after.length - 1), 0.22, 'back.out(2.4)'); fx(tOpt + 0.1 + (i * 1.6) / (after.length - 1), 'pop', 0.28); });
  o('count', { id: 'vr-time', from: NUM.minutesBefore, to: NUM.minutesAfter, t: tOpt + 0.2, d: 1.9, fmt: 'hm' });
  o('count', { id: 'vr-mi', from: NUM.milesBefore, to: NUM.milesAfter, t: tOpt + 0.2, d: 1.9, fmt: 'mi' });
  tw('vr-hud', { scale: 1.1 }, { scale: 1 }, tOpt + 2.1, 0.3); fx(tOpt + 2.1, 'award-chime', 0.45);
  out.push(() => seg('route', `<div class="vkick" id="vr-k">ROUTES · ${NUM.stops} STOPS</div><div class="vtitle"><span id="vr-a">BOOKED</span><span id="vr-b" class="amber">ORDER.</span><span id="vr-c" style="position:absolute;left:0;top:0">PRESS</span><span id="vr-d" class="amber" style="position:absolute;left:0;top:144px">OPTIMIZE.</span></div>` + w()
    + `<div id="vr-hud" class="vhud" style="top:1408px"><small>DRIVE TIME</small><div><span id="vr-time">${NUM.driveBefore}</span></div><span class="sub"><span id="vr-mi">${Number(NUM.milesBefore).toFixed(1)}</span> <i>miles</i></span></div><div id="vr-flash" class="flash"></div>`));
  tw('vr-k', { opacity: 0 }, { opacity: 1 }, t0, 0.25, 'none'); slam('vr-a', t0 + 0.03, { x: -70 }); slam('vr-b', t0 + 0.2, { x: -70 });
}

// ── crew phone, then the office board ─────────────────────────────────────────
{
  const t0 = st('crew'), c = man.route.crew, j = man.route.job, of = man.route.office, P = 'vc', W = 'vo';
  const names = ['c02-list', 'c03-en-route', 'c09-sign-0', 'c09-sign-1', 'c09-submit', 'c10-today-done'];
  DEV[P] = { k: 1, w: 390 };
  const id = Object.fromEntries(names.map((n, i) => [n, `${P}-s${i}`]));
  titleIn('vc', t0); fx(t0, 'whoosh', 0.5); fx(t0 + 0.3, 'notification', 0.4);
  tw(P, { y: 120, opacity: 0 }, { y: 0, opacity: 1 }, t0, 0.45);
  const tDir = t0 + 1.6;
  curOn(P, [200, 560], tDir - 0.6); tap(P, mid(c.directions), tDir); show(id['c03-en-route'], tDir + 0.06); curOff(P, tDir + 0.2);
  ring(P, c.enRouteBadge, tDir + 0.3, 1.3, 5, 'chime');
  const tSig = t0 + 3.4;
  show(id['c09-sign-0'], tSig); fx(tSig, 'card-snap', 0.45);
  const sig = j.signaturePath.map(([a, b]) => [j.signature.x + j.signature.w * a, j.signature.y + j.signature.h * b]);
  const g0 = tSig + 0.25, g1 = g0 + 0.75;
  curOn(P, sig[0], g0 - 0.1);
  sig.slice(1).forEach((pt, i) => curTo(P, pt, g0 + ((i + 1) * (g1 - g0)) / (sig.length - 1), (g1 - g0) / (sig.length - 1), 'none'));
  tw('vc-wipe', { width: 0 }, { width: j.signature.w }, g0, g1 - g0, 'none'); fx(g0, 'data-pulse', 0.3);
  show(id['c09-sign-1'], g1); hide('vc-wipe', g1 + 0.02);
  show(id['c09-submit'], g1 + 0.25);
  const tDone = g1 + 0.65;
  tap(P, mid(j.submit), tDone); show(id['c10-today-done'], tDone + 0.06); curOff(P, tDone + 0.15); fx(tDone + 0.08, 'award-chime', 0.5);
  ring(P, { x: 268, y: 207, w: 96, h: 32 }, tDone + 0.25, 0.9, 4, null);
  // the office board
  const tBoard = B(42.5);
  tw(P, null, { y: 160, opacity: 0 }, tBoard - 0.1, 0.3, 'power2.in');
  hide('vc-a', tBoard); hide('vc-b', tBoard); slam('vc-c', tBoard + 0.03, { x: -70 }); slam('vc-d', tBoard + 0.2, { x: -70 });
  const w = win(W, 720, ['o02-board-done'], () => rings(W));
  cam(W, { x: 270, y: 60, w: 760 }, null);
  o('set', { id: W, vars: { opacity: 0 }, t: null }); tw(W, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, tBoard, 0.4); fx(tBoard, 'whoosh-short', 0.45);
  ring(W, { x: of.chips.x, y: of.chips.y, w: 640, h: of.chips.h }, tBoard + 0.5, 1.6, 6);
  out.push(() => seg('crew', `<div class="vkick" id="vc-k">CREW APP · DISPATCH</div><div class="vtitle"><span id="vc-a">ON THE</span><span id="vc-b" class="amber">CREW'S PHONE.</span><span id="vc-c" style="position:absolute;left:0;top:0">THE OFFICE</span><span id="vc-d" class="amber" style="position:absolute;left:0;top:144px">SEES IT LIVE.</span></div>`
    + `<div id="${P}" class="ph vph"><div class="vp"><div id="${P}-page" class="page">` + names.map((n, i) => `<img id="${P}-s${i}" class="shot${i === 0 ? ' on' : ''}" src="${J(n)}">`).join('')
    + `<div id="vc-wipe" class="wipe" style="left:${j.signature.x}px;top:${j.signature.y}px;height:${j.signature.h}px"><img src="${J('c09-sign-1')}" style="left:${-j.signature.x}px;top:${-j.signature.y}px"></div>` + rings(P)
    + `<div id="${P}-rip" class="rip"></div><div id="${P}-cur" class="cur"></div></div></div></div>` + w()));
}

// ── money ─────────────────────────────────────────────────────────────────────
{
  const t0 = st('money'), f = man.office, W = 'vy';
  const w = win(W, 900, ['i05-paid', 'j01-costing'], () => rings(W));
  cam(W, { x: 258, y: 24, w: 700 }, null); titleIn('vy', t0); fx(t0 - 0.05, 'whoosh-short', 0.45);
  tw(W, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, t0, 0.4);
  ring(W, f.invPaidBadge.rect, t0 + 0.5, 1.0, 8, 'award-chime'); ring(W, f.invBalance.rect, t0 + 0.7, 0.9, 4, null);
  const t1 = B(52);
  show('vy-s1', t1); cam(W, { x: 280, y: 345, w: 790 }, t1, 0.01); fx(t1, 'card-snap', 0.45);
  ring(W, f.costMargin.rect, t1 + 0.45, 1.3, 6, 'ui-lock');
  out.push(() => seg('money', title('vy', 'INVOICES · JOB COSTING', 'GET PAID.', 'SEE THE MARGIN.') + w()));
}

// ── finish ────────────────────────────────────────────────────────────────────
{
  const t0 = st('finish');
  tw('vf-flash', { opacity: 0.9 }, { opacity: 0 }, t0, 0.5, 'power2.out'); fx(t0, 'impact-bass-1', 0.85); fx(t0 + 0.4, 'sparkle', 0.35);
  tw('vf-mark', { scale: 2.2, opacity: 0, rotation: -14 }, { scale: 1, opacity: 1, rotation: 0 }, t0 + 0.05, 0.3, 'power4.out');
  tw('vf-word', { y: 50, opacity: 0 }, { y: 0, opacity: 1 }, t0 + 0.2, 0.35);
  const v0 = VO['21'] + 0.95, step = vo['21'].dur * 0.16;
  [0, 1, 2, 3].forEach((i) => { slam(`vf-v${i}`, v0 + i * step, { y: 50 }); fx(v0 + i * step, 'card-snap', 0.5); });
  const ts = t0 + 0.9;
  [0, 1, 2, 3].forEach((i) => tw(`vf-st${i}`, { y: 40, opacity: 0 }, { y: 0, opacity: 1 }, ts + i * 0.12, 0.3));
  o('count', { id: 'vf-n0', from: 0, to: Number(NUM.turf.replace(/,/g, '')), t: ts, d: 1.0, fmt: 'int' });
  o('count', { id: 'vf-n1', from: 0, to: Number(NUM.annual.replace(/[$,]/g, '')), t: ts + 0.12, d: 1.0, fmt: 'money' });
  o('count', { id: 'vf-n2', from: NUM.minutesBefore, to: NUM.minutesAfter, t: ts + 0.24, d: 1.0, fmt: 'hm' });
  o('count', { id: 'vf-n3', from: NUM.milesBefore, to: NUM.milesAfter, t: ts + 0.36, d: 1.0, fmt: 'mi' });
  tw('vf-by', { y: 20, opacity: 0 }, { y: 0, opacity: 1 }, v0 + 4 * step + 0.2, 0.4); tw('vf-note', { opacity: 0 }, { opacity: 1 }, v0 + 4 * step + 0.5, 0.4, 'none');
  out.push(() => seg('finish', `<div class="glow"></div><img id="vf-mark" class="vfmark" src="assets/mark-lawnwatt.svg"><div id="vf-word" class="vfword">Lawn<b>Watt</b></div>
    <div class="vfstats">
      <div id="vf-st0" class="fstat"><small>MEASURED</small><b><span id="vf-n0">0</span></b><em>sq ft of turf</em></div>
      <div id="vf-st1" class="fstat"><small>PROPOSAL SIGNED</small><b><span id="vf-n1">$0</span></b><em>a year, on a phone</em></div>
      <div id="vf-st2" class="fstat"><small>DRIVE TIME · ${NUM.stops} STOPS</small><b><span id="vf-n2">${NUM.driveBefore}</span></b><em>was ${NUM.driveBefore} as booked</em></div>
      <div id="vf-st3" class="fstat"><small>MILES</small><b><span id="vf-n3">${Number(NUM.milesBefore).toFixed(1)}</span></b><em>was ${Number(NUM.milesBefore).toFixed(1)} as booked</em></div>
    </div>
    <div class="vfverbs">${['MEASURE IT.', 'PRICE IT.', 'ROUTE IT.', 'RUN IT.'].map((x, i) => `<span id="vf-v${i}">${x}</span>`).join('')}</div>
    <div id="vf-by" class="vfby">LawnWatt <b>by Watt Systems</b></div>
    <div id="vf-note" class="vfnote">EVERY FIGURE IS FROM THE APP, ON DEMO DATA:<br>MADE-UP COMPANY, CLIENTS AND CREWS</div><div id="vf-flash" class="flash"></div>`));
}

// ── captions ──────────────────────────────────────────────────────────────────
const captions = [];
for (const [key, start] of Object.entries(VO)) {
  const clip = vo[key]; const parts = clip.text.match(/[^.?!]+[.?!]+/g).map((s) => s.trim());
  const chars = parts.reduce((s, p) => s + p.length, 0); let t = start;
  for (const p of parts) { const d = (clip.dur * p.length) / chars; captions.push({ t: r2(t), d: r2(Math.max(0.6, d - 0.04)), text: p.replace(/T, L, C/g, 'TLC') }); t += d; }
}
const caps = captions.map((c, i) => `<div class="clip vcap" id="vcap${i}" data-start="${c.t}" data-duration="${c.d}" data-track-index="9"><span>${c.text}</span></div>`).join('\n');
const brand = `<div class="clip vbrand" data-start="${B(8)}" data-duration="${r2(B(56) - B(8))}" data-track-index="8"><img src="assets/mark-lawnwatt.svg"><span>LawnWatt <b>by Watt Systems</b></span><i>DEMO DATA<br>MADE-UP CLIENTS AND CREWS</i></div>`;

const css = readFileSync(join(HERE, 'film.css'), 'utf8').replaceAll('__VPW__', 1536).replaceAll('__VPH__', 864).replaceAll('__VPL__', 192).replaceAll('__VPT__', 92).replaceAll('__BAR__', 40) + `
html,body{width:1080px;height:1920px}
#root{width:1080px;height:1920px}
.scene{width:1080px;height:1920px}
.glow{background:radial-gradient(760px 900px at 50% 42%,rgba(61,107,44,.75),rgba(10,33,64,0) 70%)}
.vkick{position:absolute;left:60px;top:150px;font-family:"IBM Plex Mono";font-weight:700;font-size:30px;letter-spacing:.16em;color:#F5A623;opacity:0}
.vtitle{position:absolute;left:60px;top:200px;width:980px;height:320px;font-family:"Barlow Condensed";font-weight:800;font-size:150px;line-height:.96;color:#F3EEE3}
.vtitle span{display:block;white-space:nowrap;opacity:0}
.win{position:absolute;left:40px;top:560px;width:1000px;border-radius:26px;overflow:hidden;box-shadow:0 0 0 3px #2b4466,0 40px 90px rgba(0,0,0,.55);background:#F5F5F0}
.wpage{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0}
.wshot{position:absolute;left:0;top:0;width:1920px;height:1080px;opacity:0}.wshot.on{opacity:1}
.win .ring{border-width:5px}
.win .mk{width:56px;height:56px;margin:-28px 0 0 -28px;font-size:26px}
.vhud{position:absolute;left:60px;top:1444px;padding:14px 34px 14px;border-radius:26px;background:rgba(6,20,40,.94);border:2px solid rgba(245,166,35,.65);opacity:0;z-index:8}
.vhud small{display:block;font-family:"IBM Plex Mono";font-weight:700;font-size:26px;letter-spacing:.18em;color:#F5A623}
.vhud div{display:flex;align-items:baseline;gap:16px;font-family:"Barlow Condensed";font-weight:800;font-size:150px;line-height:1;color:#F3EEE3;font-variant-numeric:tabular-nums}
.vhud i{font-style:normal;font-family:"Plus Jakarta Sans";font-weight:700;font-size:44px;color:#b9c6d6}
.vhud .sub{display:block;font-family:"Plus Jakarta Sans";font-weight:800;font-size:52px;color:#9AD46F}.vhud .sub i{font-size:34px}
.vph{left:331px;top:532px;transform:scale(1.33);transform-origin:50% 0}
.vcap{left:0;top:1716px;width:1080px;text-align:center;z-index:20}
.vcap span{display:inline-block;max-width:1000px;padding:12px 30px 14px;border-radius:18px;background:rgba(6,20,40,.95);border:2px solid rgba(245,166,35,.5);font-family:"Plus Jakarta Sans";font-weight:700;font-size:44px;line-height:1.2;color:#F3EEE3}
.vbrand{left:0;top:60px;width:1080px;height:70px;z-index:15;display:flex;align-items:center;gap:16px;padding:0 60px}
.vbrand img{width:50px;height:50px}.vbrand span{font-family:"Plus Jakarta Sans";font-weight:800;font-size:30px;color:#F3EEE3;white-space:nowrap}.vbrand b{color:#F5A623}
.vbrand i{margin-left:auto;font-style:normal;font-family:"IBM Plex Mono";font-weight:500;font-size:15px;line-height:1.5;letter-spacing:.1em;color:#6f8db3;text-align:right;white-space:nowrap}
.vlmark{position:absolute;left:400px;top:520px;width:280px;height:280px;opacity:0}
.vlword{position:absolute;left:0;top:840px;width:1080px;text-align:center;font-family:"Plus Jakarta Sans";font-weight:800;font-size:196px;letter-spacing:-.02em;color:#F3EEE3;white-space:nowrap}
.vlword span{display:inline-block;opacity:0}.vlword span:nth-child(n+5){color:#9AD46F}
.vlline{position:absolute;left:240px;top:1110px;width:600px;height:7px;border-radius:4px;background:#9AD46F}
.vlsub{position:absolute;left:0;top:1150px;width:1080px;text-align:center;font-family:"IBM Plex Mono";font-weight:700;font-size:34px;line-height:1.5;letter-spacing:.2em;color:#F5A623;opacity:0}
.vfmark{position:absolute;left:60px;top:170px;width:150px;height:150px;opacity:0}
.vfword{position:absolute;left:236px;top:176px;font-family:"Plus Jakarta Sans";font-weight:800;font-size:150px;letter-spacing:-.02em;line-height:1;color:#F3EEE3;opacity:0}.vfword b{color:#9AD46F}
.vfstats{position:absolute;left:60px;top:400px;width:960px;display:grid;grid-template-columns:1fr 1fr;gap:24px}
.vfstats .fstat b{font-size:92px}.vfstats .fstat small{font-size:21px}.vfstats .fstat em{font-size:26px}
.vfverbs{position:absolute;left:60px;top:900px;font-family:"Barlow Condensed";font-weight:800;font-size:158px;line-height:.98;color:#F3EEE3}
.vfverbs span{display:block;opacity:0;white-space:nowrap}.vfverbs span:nth-child(even){color:#F5A623}
.vfby{position:absolute;left:60px;top:1560px;font-family:"Plus Jakarta Sans";font-weight:800;font-size:58px;color:#F3EEE3;opacity:0}.vfby b{color:#F5A623}
.vfnote{position:absolute;left:60px;top:1650px;font-family:"IBM Plex Mono";font-weight:500;font-size:21px;line-height:1.6;letter-spacing:.12em;color:#6f8db3;opacity:0}
`;
const runtime = `(function(){
  const $=(id)=>document.getElementById(id), tl=gsap.timeline({paused:true}), DEV=DATA.DEV;
  const FMT={int:(v)=>Math.round(v).toLocaleString('en-US'),money:(v)=>'$'+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),hm:(v)=>{const m=Math.round(v);return Math.floor(m/60)+'h '+(m%60)+'m';},mi:(v)=>v.toFixed(1)};
  for(const o of DATA.OPS){ const k=o.dev?DEV[o.dev].k:1;
    if(o.op==='show'){ o.fade?tl.to($(o.id),{opacity:1,duration:o.fade,ease:'none'},o.t):tl.set($(o.id),{opacity:1},o.t); }
    else if(o.op==='hide'){ o.fade?tl.to($(o.id),{opacity:0,duration:o.fade,ease:'none'},o.t):tl.set($(o.id),{opacity:0},o.t); }
    else if(o.op==='cam'){ const sc=DEV[o.dev].w/o.r.w, s={scale:sc,x:-o.r.x*k*sc,y:-o.r.y*k*sc}; if(o.t===null) gsap.set($(o.dev+'-page'),s); else tl.to($(o.dev+'-page'),{...s,duration:o.d,ease:o.ease||'power2.inOut'},o.t); }
    else if(o.op==='curOn'){ tl.set($(o.dev+'-cur'),{x:o.p[0]*k,y:o.p[1]*k},o.t); tl.to($(o.dev+'-cur'),{opacity:1,duration:.12,ease:'none'},o.t); }
    else if(o.op==='curOff') tl.to($(o.dev+'-cur'),{opacity:0,duration:.15,ease:'none'},o.t);
    else if(o.op==='curTo') tl.to($(o.dev+'-cur'),{x:o.p[0]*k,y:o.p[1]*k,duration:o.d,ease:o.ease||'power2.inOut'},o.t-o.d);
    else if(o.op==='click'){ const [x,y]=o.p; tl.to($(o.dev+'-cur'),{x:x*k,y:y*k,duration:.4,ease:'power2.inOut'},o.t-.4); tl.set($(o.dev+'-rip'),{x:x*k,y:y*k},o.t); tl.fromTo($(o.dev+'-rip'),{scale:.3,opacity:.85},{scale:1.9,opacity:0,duration:.5,ease:'power2.out',immediateRender:false},o.t); }
    else if(o.op==='ring'){ const p=o.pad; gsap.set($(o.id),{left:o.r.x*k-p,top:o.r.y*k-p,width:o.r.w*k+2*p,height:o.r.h*k+2*p}); tl.fromTo($(o.id),{opacity:0,scale:1.12},{opacity:1,scale:1,duration:.28,ease:'power3.out',immediateRender:false},o.t); if(o.d) tl.to($(o.id),{opacity:0,duration:.2,ease:'none'},o.t+o.d); }
    else if(o.op==='count'){ const v={v:o.from}, el=$(o.id), f=FMT[o.fmt]; tl.to(v,{v:o.to,duration:o.d,ease:'power2.inOut',onUpdate:()=>{el.textContent=f(v.v);}},o.t); }
    else if(o.op==='tw'){ if(o.from) tl.fromTo($(o.id),o.from,{...o.to,duration:o.d,ease:o.ease,immediateRender:false},o.t); else tl.to($(o.id),{...o.to,duration:o.d,ease:o.ease},o.t); }
    else if(o.op==='set'){ if(o.t===null) gsap.set($(o.id),o.vars); else tl.set($(o.id),o.vars,o.t); }
    else if(o.op==='slam') tl.fromTo($(o.id),{opacity:0,scale:1.25,...(o.from||{})},{opacity:1,scale:1,x:0,y:0,duration:.22,ease:'power4.out',immediateRender:false},o.t);
    else if(o.op==='dash') tl.fromTo($(o.id),{attr:{'stroke-dashoffset':1}},{attr:{'stroke-dashoffset':0},duration:o.d,ease:o.ease||'none',immediateRender:false},o.t);
  }
  tl.to({},{duration:.01},DATA.TOTAL-.01);
  window.__timelines=window.__timelines||{}; window.__timelines['main']=tl;
})();`;
const scenes = out.map((f) => f()).join('\n');
const html = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=1080, height=1920">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js" integrity="sha384-sG0Hv1tP1lZCk9KQmrIbY/XNwi+OY84GQqhMscbnsoBFqAz8KNCil1kvfL3Hbbk2" crossorigin="anonymous"></script>
<style>
${css}
</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1080" data-height="1920">
${scenes}
${brand}
${caps}
</div>
<script>
const DATA = ${JSON.stringify({ OPS, DEV, TOTAL })};
${runtime}
</script>
</body></html>
`;
const V = join(HERE, 'vertical'); mkdirSync(V, { recursive: true });
writeFileSync(join(V, 'index.html'), html);
for (const f of ['hyperframes.json', 'meta.json']) copyFileSync(join(HERE, f), join(V, f));
if (!existsSync(join(V, 'assets'))) symlinkSync('../assets', join(V, 'assets'));
mkdirSync(join(HERE, 'build'), { recursive: true });
writeFileSync(join(HERE, 'build/v-sfx-cues.json'), JSON.stringify([...SFX].sort((a, b) => a.t - b.t), null, 1));
writeFileSync(join(HERE, 'build/v-vo-cues.json'), JSON.stringify(Object.entries(VO).map(([key, t]) => ({ key, t, dur: vo[key].dur })), null, 1));
writeFileSync(join(HERE, 'build/v-captions.json'), JSON.stringify(captions, null, 1));
console.log(`vertical/index.html ${(html.length / 1024).toFixed(0)} KB · ${TOTAL}s · ${captions.length} captions · ${SFX.length} sound cues`);
