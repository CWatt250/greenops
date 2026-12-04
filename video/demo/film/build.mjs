// build.mjs — writes index.html (one HyperFrames composition) from the storyboard, the capture manifest
// (../capture/screens/manifest.json: every rect and number read from the real app) and George's clip lengths.
// Usage: node build.mjs      → index.html, build/sfx-cues.json, build/captions.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BEAT, B, SCENES, VO, T, SFX } from './storyboard.mjs';
import { buildLater } from './scenes2.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const man = JSON.parse(readFileSync(join(HERE, '../capture/screens/manifest.json'), 'utf8'));
const vo = existsSync(join(HERE, 'assets/vo/vo.json')) ? JSON.parse(readFileSync(join(HERE, 'assets/vo/vo.json'), 'utf8')) : {};
const TOTAL = B(SCENES.at(-1)[2]);
const r2 = (n) => Math.round(n * 1000) / 1000;

// ── numbers the film shows, all parsed from text the app rendered ─────────────
const shapes = man.measure.shapes.map((s, i, all) => {
  const grab = (txt, re) => Number((txt.match(re)?.[1] ?? '0').replace(/,/g, ''));
  const turf = grab(s.totals, /TOTAL TURF ([\d,]+)/), hard = grab(s.totals, /Hardscape ([\d,]+)/), bed = grab(s.totals, /Beds ([\d,]+)/);
  const p = i ? all[i - 1].totals : 'TOTAL TURF 0 Hardscape 0 Beds 0';
  const area = (turf - grab(p, /TOTAL TURF ([\d,]+)/)) + (hard - grab(p, /Hardscape ([\d,]+)/)) + (bed - grab(p, /Beds ([\d,]+)/));
  const feet = (s.rowText ?? '').match(/([\d,]+(?:\.\d+)?)\s*ft\b/)?.[1] ?? null;
  return { key: s.key, type: s.type, kind: s.kind ?? 'polygon', pts: s.pts, area, feet };
});
const last = man.measure.shapes.at(-1).totals;
const NUM = {
  turf: last.match(/TOTAL TURF ([\d,]+)/)[1],
  perVisitEstimate: last.match(/Mowing per visit (\$[\d,.]+)/)[1],
  qty: man.proposal.qty.value,
  visit: man.proposal.visit.text.match(/\$[\d,.]+/)[0],
  annual: man.proposal.totals.text.match(/Annual contract value (\$[\d,.]+)/)[1],
  jobsToday: man.home.stats["Today's jobs"].text.match(/JOBS (\d+)/)[1],
  revenue: man.home.stats['Revenue MTD'].text.match(/\$[\d,.]+/)[0],
  // route day: the builder's own summary bar, and the crew app's per-stop minutes and miles
  stops: man.route.after.bar.text.match(/(\d+) stops/)[1],
  driveBefore: man.route.before.bar.text.match(/stops (.+?) drive/)[1],
  driveAfter: man.route.after.bar.text.match(/stops (.+?) drive/)[1],
  minutesBefore: 0, milesBefore: man.route.booked.miles,
  minutesAfter: man.route.crew.minutes, milesAfter: man.route.crew.miles,
};
const hm = (m) => `${Math.floor(m / 60)}h ${m % 60}m`;
// The film must never show an optimizer result the app did not produce, and the crew app's minutes must
// agree with the builder's bar (the count-down runs between them).
if (!man.route.optimized) throw new Error('No optimized route in the manifest: run capture/02-route.mjs first.');
// "Before" minutes are the route builder's own bar on the film pass. The as-booked crew-app pass (which gives
// the before miles) is a separate run; drive times can differ by a minute between runs, more means a stale pass.
const toMin = (t) => { const m = t.match(/(?:(\d+)h)?\s*(?:(\d+)m)?/); return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0); };
NUM.minutesBefore = toMin(NUM.driveBefore);
if (Math.abs(man.route.booked.minutes - NUM.minutesBefore) > 2 || hm(NUM.minutesAfter) !== NUM.driveAfter) {
  throw new Error(`Drive times disagree: bar ${NUM.driveBefore} → ${NUM.driveAfter}, as-booked pass ${hm(man.route.booked.minutes)}, crew app ${hm(NUM.minutesAfter)}. Re-run the booked pass and the film pass on the same day.`);
}

// ── captions: each narration line split at sentence ends, timed by share of characters ──
const captions = [];
for (const [key, start] of Object.entries(VO)) {
  const clip = vo[key]; if (!clip) continue;
  const parts = clip.text.match(/[^.?!]+[.?!]+/g).map((s) => s.trim());
  const chars = parts.reduce((s, p) => s + p.length, 0);
  let t = start;
  for (const p of parts) {
    const d = (clip.dur * p.length) / chars;
    captions.push({ t: r2(t), d: r2(Math.max(0.6, d - 0.04)), text: p.replace(/T, L, C/g, 'TLC') });
    t += d;
  }
}

// ── devices ───────────────────────────────────────────────────────────────────
const VP = { left: 192, top: 92, w: 1536, h: 864, bar: 40 };
const K = VP.w / 1920;
const shot = (id, i, name, extra = '') => `<img id="${id}-s${i}" class="shot${i === 0 ? ' on' : ''}" src="assets/shots/${name}.jpg" ${extra}>`;
function strips(id, key, typing) {
  const c = typing.clip;
  return typing.frames.map((f, i) => `<img id="${id}-${key}${i}" class="strip" src="assets/shots/${f.file.replace('.png', '.jpg')}" style="left:${c.x * K}px;top:${c.y * K}px;width:${c.w * K}px;height:${c.h * K}px">`).join('');
}
function browser(id, { who, shots, inner = '' }) {
  return `<div id="${id}" class="dev">
  <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="url">lawnwatt.watt-systems.com</span><span class="who">${who}</span></div>
  <div class="vp"><div id="${id}-page" class="page">${shots.map((n, i) => shot(id, i, n)).join('')}${inner}
    <div id="${id}-rip" class="rip"></div>
    <div id="${id}-cur" class="cur"><svg viewBox="0 0 28 40" width="30" height="43"><path d="M2 2 L2 31 L9.5 24.5 L14.5 37 L20 34.6 L15 22.6 L25 22.6 Z" fill="#fff" stroke="#0B1F3A" stroke-width="2.4" stroke-linejoin="round"/></svg></div>
  </div></div></div>`;
}
const ring = (id) => `<div id="${id}" class="ring"></div>`;

// trace overlay: the same corner points the capture clicked, as SVG paths over the clean satellite shot
const COLORS = { turf: '#7CF29A', hardscape: '#E6EDF5', bed: '#F5A623', edging: '#6FD3FF' };
const LABEL = { turf: 'TURF', hardscape: 'WALK', bed: 'BED', edging: 'EDGE' };
const centroid = (pts) => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
const traceSvg = `<svg id="mb-trace" class="trace" viewBox="0 0 1920 1080" width="${VP.w}" height="${VP.h}">` + shapes.map((s) => {
  const d = 'M' + s.pts.map((p) => p.join(' ')).join(' L') + (s.kind === 'line' ? '' : ' Z');
  return `<path id="tr-fill-${s.key}" d="${d}" fill="${s.kind === 'line' ? 'none' : COLORS[s.type]}" fill-opacity="0" stroke="none"/><path id="tr-${s.key}" d="${d}" fill="none" stroke="${COLORS[s.type]}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`;
}).join('') + `</svg>` + shapes.map((s) => {
  // a line's chip sits beside its first run, clear of the lawn chips
  const [cx, cy] = s.kind === 'line' ? [s.pts[0][0] - 46, (s.pts[0][1] + s.pts[1][1]) / 2] : centroid(s.pts);
  return `<div id="chip-${s.key}" class="chip" style="left:${cx * K}px;top:${cy * K}px;--c:${COLORS[s.type]}"><b>${LABEL[s.type]}</b><span>${s.kind === 'line' ? s.feet : s.area.toLocaleString('en-US')}</span><i>${s.kind === 'line' ? 'ft' : 'sq ft'}</i></div>`;
}).join('');

// ── scenes ────────────────────────────────────────────────────────────────────
const scene = (id) => { const [, s, e] = SCENES.find((x) => x[0] === id); return { start: B(s), dur: r2(B(e) - B(s)) }; };
const clip = (id, track, inner) => { const { start, dur } = scene(id); return `<div id="sc-${id}" class="clip scene" data-start="${start}" data-duration="${dur}" data-track-index="${track}">${inner}</div>`; };

const cold = clip('cold', 0, `
  <div class="grid"></div>
  <div id="c-b1" class="cbeat">
    <div class="kin"><span>A MEASURING</span><span class="amber">WHEEL.</span></div>
    <svg class="cart" viewBox="0 0 800 520"><line x1="20" y1="430" x2="780" y2="430" stroke="#5f7da3" stroke-width="4" stroke-dasharray="2 26" stroke-linecap="round"/>
      <g id="c-wheelg"><line x1="0" y1="0" x2="150" y2="-300" stroke="#F3EEE3" stroke-width="10" stroke-linecap="round"/><g id="c-wheel"><circle r="110" fill="none" stroke="#F3EEE3" stroke-width="12"/><circle r="14" fill="#F5A623"/>
      ${[0, 45, 90, 135].map((a) => `<line x1="-104" y1="0" x2="104" y2="0" stroke="#F3EEE3" stroke-width="6" transform="rotate(${a})"/>`).join('')}</g></g></svg>
  </div>
  <div id="c-b2" class="cbeat">
    <div class="kin"><span>A PAPER</span><span class="amber">ROUTE SHEET.</span></div>
    <div id="c-paper" class="paper">${Array.from({ length: 9 }, (_, i) => `<p id="c-pl${i}"><b>${i + 1}</b><u style="width:${[62, 78, 54, 70, 84, 58, 74, 66, 80][i]}%"></u></p>`).join('')}
      <svg class="scrib" viewBox="0 0 520 620"><path id="c-scr1" d="M40 190 L470 176" /><path id="c-scr2" d="M40 388 L430 400" /><path id="c-scr3" d="M300 250 C 380 210, 470 300, 400 350 C 350 380, 300 330, 330 290" /></svg></div>
  </div>
  <div id="c-b3" class="cbeat">
    <div class="kin"><span>DRIVING BACK</span><span class="amber">AND FORTH.</span></div>
    <svg class="cart" viewBox="0 0 800 520"><rect x="10" y="10" width="780" height="500" rx="26" fill="#0d2a50" stroke="#2b4466" stroke-width="4"/>
      <path id="c-zig" d="M90 400 L700 120 L160 150 L640 420 L110 250 L720 300 L380 80" fill="none" stroke="#E5484D" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
      ${[[90, 400], [700, 120], [160, 150], [640, 420], [110, 250], [720, 300], [380, 80]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="#F3EEE3" stroke="#0A2140" stroke-width="5"/>`).join('')}</svg>
  </div>
  <div id="c-flash" class="flash"></div>`);

const logo = clip('logo', 1, `
  <div class="glow"></div><div class="grid"></div>
  <img id="l-mark" class="lmark" src="assets/mark-lawnwatt.svg">
  <div id="l-word" class="lword">${'LawnWatt'.split('').map((c, i) => `<span id="l-w${i}">${c}</span>`).join('')}</div>
  <div id="l-line" class="lline"></div>
  <div id="l-sub" class="lsub">BUILT FOR TLC LANDSCAPE MANAGEMENT</div>`);


const home = clip('home', 0, `
  <div class="grid"></div><div class="kicker" id="h-kick">THE HOME SCREEN · TODAY</div><div class="demo">DEMO DATA · MADE-UP CLIENTS AND CREWS</div>
  ${browser('hb', { who: 'OFFICE', shots: ['h01-home'], inner: ring('h-r1') + ring('h-r2') + ring('h-r3') })}`);

const measure = clip('measure', 1, `
  <div class="grid"></div><div class="kicker" id="m-kick">MEASURE · FROM THE OFFICE</div><div class="demo">DEMO DATA · A PUBLIC PLAZA, A MADE-UP CUSTOMER</div>
  ${browser('mb', { who: 'OFFICE', shots: ['m00-empty', 'm01-typed', 'm02-landing', 'm03-plaza', 'm20-measured', 'm20b-generate'],
    inner: strips('mb', 'ty', man.measure.typing) + traceSvg + ring('m-r1') + ring('m-r2') + ring('m-r3') })}
  <div id="m-hud" class="hud"><small>TOTAL TURF</small><div><span id="m-count">0</span><i>sq ft</i></div></div>`);

const proposal = clip('proposal', 0, `
  <div class="grid"></div><div class="kicker" id="p-kick">MEASUREMENT → PROPOSAL</div><div class="demo">DEMO DATA · MADE-UP CUSTOMER AND PRICE BOOK</div>
  ${browser('pb', { who: 'OFFICE', shots: ['m21-new-customer', 'm22-new-customer-filled', 'p01-lines', 'p03-review'],
    inner: strips('pb', 'ty', man.proposal.typing) + ring('p-r1') + ring('p-r2') + ring('p-r3') + `<div id="p-fly" class="fly">${NUM.turf} sq ft</div>` })}
  <div id="p-big" class="hud right"><small>ANNUAL VALUE</small><div><span id="p-annual">$0</span></div></div>`);

const later = buildLater({ man, clip, browser, K, VP, NUM, vo });
const ALL_SFX = [...SFX, ...later.SFX];
const caps = captions.map((c, i) => `<div class="clip cap" id="cap${i}" data-start="${c.t}" data-duration="${c.d}" data-track-index="9"><span>${c.text}</span></div>`).join('\n');

const css = readFileSync(join(HERE, 'film.css'), 'utf8').replaceAll('__VPW__', VP.w).replaceAll('__VPH__', VP.h).replaceAll('__VPL__', VP.left).replaceAll('__VPT__', VP.top).replaceAll('__BAR__', VP.bar);
const DATA = { K, BEAT, T, man: { home: man.home, measure: man.measure, proposal: man.proposal }, shapes, NUM, TOTAL, VP, OPS: later.OPS, DEV: later.DEV };
const html = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=1920, height=1080">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js" integrity="sha384-sG0Hv1tP1lZCk9KQmrIbY/XNwi+OY84GQqhMscbnsoBFqAz8KNCil1kvfL3Hbbk2" crossorigin="anonymous"></script>
<style>
${css}
</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1920" data-height="1080">
${cold}
${logo}
${home}
${measure}
${proposal}
${later.html}
${caps}
</div>
<script>
const DATA = ${JSON.stringify(DATA)};
${readFileSync(join(HERE, 'timeline.js'), 'utf8')}
</script>
</body></html>
`;
writeFileSync(join(HERE, 'index.html'), html);
mkdirSync(join(HERE, 'build'), { recursive: true });
writeFileSync(join(HERE, 'build/sfx-cues.json'), JSON.stringify([...ALL_SFX].sort((a, b) => a.t - b.t).map((c) => ({ ...c, t: r2(c.t) })), null, 1));
writeFileSync(join(HERE, 'build/captions.json'), JSON.stringify(captions, null, 1));
writeFileSync(join(HERE, 'build/vo-cues.json'), JSON.stringify(Object.entries(VO).filter(([k]) => vo[k]).map(([key, t]) => ({ key, t, dur: vo[key].dur })), null, 1));
writeFileSync(join(HERE, 'build/numbers.json'), JSON.stringify(NUM, null, 1));
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB · ${TOTAL}s · ${captions.length} captions · ${ALL_SFX.length} sound cues`);
console.log('numbers from the app:', JSON.stringify(NUM));
