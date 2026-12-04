// scenes2.mjs — the walkthrough after the proposal: customer sign-off, schedule, records, route optimizer,
// crew phone, dispatch board, money, hours, chemical log, profit, customer portal, finish card.
// Each scene is markup plus a list of timed steps (OPS) that timeline.js plays. Every rect and number comes
// from the capture manifest (read from the real app); overlays only point at things or count to app figures.
import { B, SCENES, VO } from './storyboard.mjs';

export function buildLater({ man, clip, browser, K, VP, NUM, vo }) {
  const OPS = [], SFX = [], DEV = {}, ringN = {};
  const r2 = (n) => Math.round(n * 1000) / 1000;
  const st = (id) => B(SCENES.find((x) => x[0] === id)[1]);
  const en = (id) => B(SCENES.find((x) => x[0] === id)[2]);
  const o = (op, a) => OPS.push({ op, ...a, t: a.t === null ? null : r2(a.t) });
  const fx = (t, cue, vol = 0.45) => SFX.push({ t: r2(t), cue, vol });
  const mid = (r, ax = 0.5, ay = 0.5) => [r.x + r.w * ax, r.y + r.h * ay];
  const show = (id, t, fade = 0) => o('show', { id, t, fade });
  const hide = (id, t, fade = 0) => o('hide', { id, t, fade });
  const cam = (dev, r, t, d = 0.8, ease) => o('cam', { dev, r, t, d, ease });
  const curOn = (dev, p, t) => o('curOn', { dev, p, t });
  const curOff = (dev, t) => o('curOff', { dev, t });
  const curTo = (dev, p, t, d = 0.4, ease) => o('curTo', { dev, p, t, d, ease });
  const click = (dev, p, t, snd = 'click', vol = 0.5) => { o('click', { dev, p, t }); if (snd) fx(t, snd, vol); };
  const tap = (dev, p, t) => click(dev, p, t, 'click-soft', 0.5);
  const ring = (dev, r, t, d, pad = 6, snd = 'pop') => {
    if (!r) return;
    const n = (ringN[dev] = (ringN[dev] ?? 0) + 1);
    o('ring', { dev, id: `${dev}-g${n}`, r, t, d, pad }); if (snd) fx(t, snd, 0.38);
  };
  const rings = (dev) => Array.from({ length: ringN[dev] ?? 0 }, (_, i) => `<div id="${dev}-g${i + 1}" class="ring"></div>`).join('');
  const tw = (id, from, to, t, d, ease = 'power3.out') => o('tw', { id, from, to, t, d, ease });
  const set = (id, vars, t = null) => o('set', { id, vars, t });
  const slam = (id, t, from) => o('slam', { id, t, from });
  const devIn = (dev, t, from = { y: 70 }) => { tw(dev, { ...from, opacity: 0 }, { x: 0, y: 0, opacity: 1 }, t, 0.4); };
  const ids = (dev, list) => Object.fromEntries(list.map((n, i) => [n, `${dev}-s${i}`]));
  const J = (name) => `assets/shots/${name}.jpg`;
  const strips = (dev, key, typing, k) => typing.frames.map((f, i) => {
    const c = typing.clip;
    return `<img id="${dev}-${key}${i}" class="strip" src="${J(f.file.replace('.png', ''))}" style="left:${c.x * k}px;top:${c.y * k}px;width:${c.w * k}px;height:${c.h * k}px;z-index:2">`;
  }).join('');
  /** Play typing strips one after another, then hide them all at `end`. */
  const type = (dev, key, typing, t, step, end, snd = true) => {
    typing.frames.forEach((f, i) => { show(`${dev}-${key}${i}`, t + i * step); if (snd && i % 2 === 0) fx(t + i * step, 'key-press', 0.24); });
    typing.frames.forEach((f, i) => hide(`${dev}-${key}${i}`, end));
  };
  const web = (id, shots, who, inner) => { DEV[id] = { k: K, w: 1920 }; return browser(id, { who, shots, inner: inner() }); };
  const phone = (id, { left, who, shots, inner = () => '', fix = '' }) => {
    DEV[id] = { k: 1, w: 390 };
    return () => `<div id="${id}" class="ph" style="left:${left}px"><div class="phwho">${who}</div><div class="vp"><div id="${id}-page" class="page">`
      + shots.map((n, i) => `<img id="${id}-s${i}" class="shot${i === 0 ? ' on' : ''}" src="${J(n)}">`).join('') + inner()
      + `<div id="${id}-rip" class="rip"></div><div id="${id}-cur" class="cur"></div></div>${fix}</div></div>`;
  };
  const head = (kick, demo) => `<div class="grid"></div><div class="kicker">${kick}</div><div class="demo">${demo}</div>`;
  const FULL = { x: 0, y: 0, w: 1920 };
  // times below were first laid out against an earlier cut; these keep them relative to each scene's start
  const rb = (id, orig) => (n) => B(n - orig + SCENES.find((x) => x[0] === id)[1]);
  const rs = (id, orig) => (x) => st(id) + (x - orig);
  const out = [];

  // ── SERVICES: what each measured area feeds ────────────────────────────────
  {
    const t0 = st('services'), m = man.measure, W = 'vb';
    const d = vo['22']?.dur ?? 10;
    const tot = m.shapes.at(-1).totals;
    const n = (re) => tot.match(re)?.[1] ?? '';
    const C = { turf: '#7CF29A', edging: '#6FD3FF', bed: '#F5A623', hardscape: '#E6EDF5' };
    const cen = (key) => { const p = m.shapes.find((x) => x.key === key).pts; return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]; };
    const curb = m.shapes.find((x) => x.key === 'curb');
    // [chip id, shape keys to light up, x, y, colour, label, value, service, start as a share of George's line]
    const chips = [
      ['sv-turf', ['bowl', 'northwest', 'northeast'], cen('northeast')[0] + 20, cen('northeast')[1] + 150, C.turf, 'TURF', `${n(/TOTAL TURF ([\d,]+)/)} sq ft`, '→ Mowing · Fertilizer', 0.25],
      ['sv-curb', ['curb'], (curb.pts[1][0] + curb.pts[2][0]) / 2, curb.pts[1][1] + 34, C.edging, 'CURB LINE', `${n(/Total line length ([\d,]+)/)} ft`, '→ Edging', 0.45],
      ['sv-bed', ['bed'], cen('bed')[0] + 10, cen('bed')[1], C.bed, 'BEDS', `${n(/Beds ([\d,]+)/)} sq ft`, '→ Mulch', 0.69],
      ['sv-walk', ['walk'], cen('walk')[0], cen('walk')[1] - 10, C.hardscape, 'WALKS', `${n(/Hardscape ([\d,]+)/)} sq ft`, '→ Hardscape care', 0.81],
    ];
    devIn(W, t0); cam(W, FULL, null); fx(t0 - 0.1, 'whoosh-short', 0.45);
    cam(W, { x: 400, y: 190, w: 1100 }, t0 + 0.2, 0.9);
    chips.forEach(([id, keys, , , , , , , share]) => {
      const t = VO['22'] + d * share;
      keys.forEach((k) => tw(`hl-${k}`, { opacity: 0 }, { opacity: 1 }, t, 0.25));
      tw(id, { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1 }, t + 0.1, 0.28, 'back.out(2.2)'); fx(t + 0.1, 'pop', 0.45);
    });
    cam(W, { x: 330, y: 150, w: 1260 }, VO['22'] + d * 0.93, 1.2, 'power1.inOut');
    out.push(() => clip('services', 0, head('MEASURE · ONE LOT, SEVERAL SERVICES', 'DEMO DATA · A PUBLIC PLAZA, A MADE-UP CUSTOMER')
      + web(W, ['m20-measured'], 'OFFICE', () => `<svg class="hl" viewBox="0 0 1920 1080" width="${VP.w}" height="${VP.h}">`
        + m.shapes.map((x) => { const line = x.kind === 'line'; const c = C[x.type] ?? C.turf; return `<path id="hl-${x.key}" d="M${x.pts.map((q) => q.join(' ')).join(' L')}${line ? '' : ' Z'}" fill="${line ? 'none' : c}" fill-opacity="0.32" stroke="${c}" stroke-width="${line ? 8 : 5}" stroke-linejoin="round" stroke-linecap="round" opacity="0"/>`; }).join('') + `</svg>`
        + chips.map(([id, , x, y, c, label, value, svc]) => `<div id="${id}" class="svc" style="left:${x * K}px;top:${y * K}px;--c:${c}"><small>${label} · ${value}</small><b>${svc}</b></div>`).join(''))));
  }

  // ── PRICING: the proposal, line by line ────────────────────────────────────
  {
    const t0 = st('pricing'), p = man.proposal, W = 'qb';
    const d = vo['23']?.dur ?? 12;
    const row = (name) => p.rows.find((r) => r.text.toLowerCase().startsWith(name));
    const money = (txt, re) => Number((txt.match(re)?.[1] ?? '0').replace(/,/g, ''));
    const perVisit = money(p.reviewText, /Total per visit[^$]*\$([\d,.]+)/) || money(p.totals.text, /Per-visit subtotal \$([\d,.]+)/);
    const annual = money(p.totals.text, /Annual contract value \$([\d,.]+)/);
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 150, w: 1500 }, t0 + 0.2, 0.8); fx(t0 - 0.1, 'whoosh-short', 0.45);
    const at = (share) => VO['23'] + d * share;
    // "every service on its own schedule": the rows tick down the table
    p.rows.forEach((r, i) => ring(W, r.rect, at(0.03) + i * 0.3, 0.45, 2, i % 2 ? null : 'click-soft'));
    // "Mowing and edging each week" / "Fertilizer by the season" / "Aeration once a year"
    [['weekly mowing', 0.29, 1.9, 'EVERY WEEK'], ['edging', 0.33, 1.6, null], ['fertilization', 0.455, 1.7, 'EACH SEASON'], ['aeration', 0.60, 1.7, 'ONCE A YEAR']].forEach(([name, share, len, tag], i) => {
      const r = row(name); if (!r) return;
      ring(W, r.rect, at(share), len, 2, 'pop');
      if (tag) { const id = `qb-tag${i}`; slam(id, at(share) + 0.05, { x: 40 }); hide(id, at(share) + len + 0.1); }
    });
    // "Priced per visit, and for the whole year."
    ring(W, p.perVisit, at(0.745), 2.6, 3, 'chime'); tw('qb-h0', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, at(0.745), 0.3);
    o('count', { id: 'qb-n0', from: 0, to: perVisit, t: at(0.745), d: 0.9, fmt: 'money' });
    ring(W, p.annual, at(0.86), 2.2, 3, 'award-chime'); tw('qb-h1', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, at(0.86), 0.3);
    o('count', { id: 'qb-n1', from: 0, to: annual, t: at(0.86), d: 1.0, fmt: 'money' });
    const tags = [['EVERY WEEK', 0], ['EACH SEASON', 2], ['ONCE A YEAR', 3]];
    out.push(() => clip('pricing', 1, head('PROPOSAL · EVERY SERVICE PRICED', 'DEMO DATA · MADE-UP CUSTOMER AND PRICE BOOK')
      + web(W, ['p03-review'], 'OFFICE', () => rings(W))
      + tags.map(([txt, i]) => `<div id="qb-tag${i}" class="tag" style="left:640px;top:${[258, 0, 330, 440][i]}px;font-size:76px">${txt}</div>`).join('')
      + `<div class="duo"><div id="qb-h0" class="hud"><small>A VISIT</small><div><span id="qb-n0">$0</span></div></div><div id="qb-h1" class="hud"><small>A YEAR</small><div><span id="qb-n1">$0</span></div></div></div>`));
  }

  // ── ACCEPT: share link → the customer signs on their own phone ─────────────
  {
    const t0 = st('accept'), bb = rb('accept', 92), p = man.proposal, q = man.customer, W = 'ab', P = 'ap';
    const ws = ids(W, ['p04-detail', 'p05-link', 'p06-accepted']);
    const ps = ids(P, ['q02-sign-0', 'q02-sign-1', 'q03-signed', 'q04-accepted']);
    const ph = phone(P, { left: 1180, who: "THE CUSTOMER'S PHONE", shots: Object.keys(ps),
      inner: () => strips(P, 'ty', q.typing, 1)
        + `<div id="ap-wipe" class="wipe" style="left:${q.pad.x}px;top:${q.pad.y}px;height:${q.pad.h}px"><img src="${J('q02-sign-1')}" style="left:${-q.pad.x}px;top:${-q.pad.y}px"></div>` + rings(P) });
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1500 }, t0 + 0.15, 0.6);
    curOn(W, [1100, 420], t0 + 0.2);
    const tLink = bb(94.2);
    click(W, mid(p.linkButton), tLink);
    show(ws['p05-link'], tLink + 0.06); cam(W, FULL, tLink + 0.1, 0.45);
    ring(W, p.linkToast.rect, tLink + 0.45, 1.1, 6, 'send-swoosh');
    curOff(W, tLink + 0.5);
    // the phone slides in over a dimmed office screen
    const tPh = t0 + 2.0;
    tw('ab-scrim', null, { opacity: 1 }, tPh - 0.1, 0.3, 'none');
    set(P, { opacity: 0 }); tw(P, { x: 420, opacity: 0 }, { x: 0, opacity: 1 }, tPh, 0.45); fx(tPh, 'whoosh-short', 0.45);
    // signature: the finger rides the stroke the capture drew; the real signed screenshot is wiped in under it
    const sig = q.signaturePath.map(([fx_, fy]) => [q.pad.x + q.pad.w * fx_, q.pad.y + q.pad.h * fy]);
    const s0 = tPh + 0.55, s1 = s0 + 0.85;
    curOn(P, sig[0], s0 - 0.1);
    sig.slice(1).forEach((pt, i) => curTo(P, pt, s0 + ((i + 1) * (s1 - s0)) / (sig.length - 1), (s1 - s0) / (sig.length - 1), 'none'));
    tw('ap-wipe', { width: 0 }, { width: q.pad.w }, s0, s1 - s0, 'none'); fx(s0, 'data-pulse', 0.3);
    show(ps['q02-sign-1'], s1); hide('ap-wipe', s1 + 0.02);
    type(P, 'ty', q.typing, s1 + 0.15, 0.085, s1 + 0.15 + q.typing.frames.length * 0.085 + 0.1);
    show(ps['q03-signed'], s1 + 0.15 + q.typing.frames.length * 0.085 + 0.1);
    const tAcc = bb(101.6);
    tap(P, mid(q.accept), tAcc);
    show(ps['q04-accepted'], tAcc + 0.06); curOff(P, tAcc + 0.15); fx(tAcc + 0.08, 'award-chime', 0.5);
    ring(P, { x: 16, y: 612, w: 358, h: 150 }, tAcc + 0.2, 1.5, 4, null);
    // back to the office: accepted, with who signed
    const tBack = bb(105);
    tw(P, null, { x: 420, opacity: 0 }, tBack, 0.35, 'power2.in'); tw('ab-scrim', null, { opacity: 0 }, tBack, 0.3, 'none');
    show(ws['p06-accepted'], tBack); cam(W, { x: 256, y: 40, w: 1400 }, tBack + 0.05, 0.5);
    ring(W, p.accepted.trail ? { x: p.accepted.trail.x - 30, y: p.accepted.trail.y - 8, w: p.accepted.trail.w + 60, h: p.accepted.trail.h + 16 } : null, tBack + 0.5, 1.6, 4, 'chime');
    out.push(() => clip('accept', 1, head('PROPOSAL · SENT AND SIGNED', 'DEMO DATA · MADE-UP CUSTOMER')
      + web(W, Object.keys(ws), 'OFFICE', () => rings(W)) + `<div id="ab-scrim" class="scrim"></div>` + ph()));
  }

  // ── SCHEDULE: the week board ───────────────────────────────────────────────
  {
    const t0 = st('schedule'), f = man.office, W = 'sb';
    devIn(W, t0); cam(W, FULL, null); fx(t0 - 0.1, 'whoosh-short', 0.45);
    cam(W, { x: 256, y: 110, w: 1180 }, t0 + 0.4, 0.8);
    cam(W, { x: 740, y: 110, w: 1180 }, t0 + 1.6, 2.2, 'power1.inOut');
    const td = f.schedToday?.rect;
    ring(W, td ? { x: td.x - 4, y: td.y - 16, w: td.w + 8, h: 64 } : null, t0 + 2.6, 1.3);
    cam(W, { x: 256, y: 60, w: 1664 }, t0 + 4.2, 0.8);
    out.push(() => clip('schedule', 0, head('SCHEDULE · THE WEEK', 'DEMO DATA · MADE-UP CLIENTS AND CREWS') + web(W, ['s01-week'], 'OFFICE', () => rings(W))));
  }

  // ── RECORDS: four flashes on the beat ──────────────────────────────────────
  {
    const W = 'kb', shots = ['k01-clients', 'k02-services', 'k03-templates', 'k04-forms'];
    const labels = ['CLIENTS', 'SERVICES + PRICES', 'JOB TEMPLATES', 'FORMS + CHECKLISTS'];
    const b0 = SCENES.find((x) => x[0] === 'records')[1];
    cam(W, { x: 256, y: 0, w: 1664 }, null);
    shots.forEach((n, i) => {
      const t = B(b0 + i * 2);
      if (i) show(`${W}-s${i}`, t);
      fx(t, 'card-snap', 0.5);
      tw(`${W}-page`, { scale: 1920 / 1664 * 1.05 }, { scale: 1920 / 1664 }, t, 0.5, 'power3.out');
      slam(`kb-tag${i}`, t + 0.05, { y: 40 }); hide(`kb-tag${i}`, B(b0 + i * 2 + 2) - 0.02);
    });
    out.push(() => clip('records', 1, head('RECORDS · EVERYTHING IN ONE PLACE', 'DEMO DATA · MADE-UP CLIENTS AND PRICES')
      + web(W, shots, 'OFFICE', () => '') + labels.map((l, i) => `<div id="kb-tag${i}" class="tag">${l}</div>`).join('')));
  }

  // ── ROUTE: booked order → Optimize → clean loop → Dispatch ─────────────────
  {
    const t0 = st('route'), bb = rb('route', 128), ss = rs('route', 60), r = man.route, W = 'rb';
    const s = ids(W, ['r01-crew-picked', 'r02-before', 'r03-optimizing', 'r05-after', 'r06-dispatched']);
    const order = (markers) => [...markers].sort((a, b) => Number(a.n) - Number(b.n));
    const path = (markers) => 'M' + order(markers).map((m) => `${m.x} ${m.y}`).join(' L');
    const after = order(r.after.markers);
    devIn(W, t0); cam(W, FULL, null); fx(t0 - 0.1, 'whoosh', 0.45);
    curOn(W, [900, 420], t0 + 0.1);
    const tLoad = bb(129.2);
    click(W, mid(r.autoLoad, 0.4), tLoad);
    show(s['r02-before'], tLoad + 0.06); curOff(W, tLoad + 0.3);
    cam(W, { x: 256, y: 0, w: 1664 }, tLoad + 0.1, 0.6);
    // the tangle: straight lines through the pins in the order the jobs were booked
    const tTangle = ss(61.3);
    o('dash', { id: 'rt-red', t: tTangle, d: 2.7, ease: 'power1.inOut' }); fx(tTangle, 'data-pulse', 0.35);
    tw('rt-hud', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, ss(64.3), 0.3); fx(ss(64.3), 'ui-lock', 0.55);
    ring(W, r.before.bar.rect, ss(64.7), 1.6, 4);
    // Optimize
    const tOpt = bb(144);
    curOn(W, [560, 420], tOpt - 0.7);
    click(W, mid(r.optimize), tOpt, 'click', 0.6);
    show(s['r03-optimizing'], tOpt + 0.06); tw('rt-red', null, { opacity: 0 }, tOpt + 0.1, 0.5, 'none');
    fx(tOpt - 1.9, 'riser', 0.5);
    const tDone = bb(146);
    show(s['r05-after'], tDone); tw('rb-flash', { opacity: 0.85 }, { opacity: 0 }, tDone, 0.45, 'power2.out'); fx(tDone, 'impact-bass-2', 0.7);
    curOff(W, tDone);
    o('dash', { id: 'rt-grn', t: tDone + 0.1, d: 2.0, ease: 'power1.inOut' });
    after.forEach((m, i) => { tw(`rt-mk${i}`, { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1 }, tDone + 0.1 + (i * 2.0) / (after.length - 1), 0.22, 'back.out(2.4)'); fx(tDone + 0.1 + (i * 2.0) / (after.length - 1), 'pop', 0.3); });
    o('count', { id: 'rt-time', from: NUM.minutesBefore, to: NUM.minutesAfter, t: tDone + 0.2, d: 2.2, fmt: 'hm' });
    o('count', { id: 'rt-mi', from: NUM.milesBefore, to: NUM.milesAfter, t: tDone + 0.2, d: 2.2, fmt: 'mi' });
    tw('rt-hud', { scale: 1.1 }, { scale: 1 }, tDone + 2.4, 0.3); fx(tDone + 2.4, 'award-chime', 0.45);
    ring(W, r.after.bar.rect, tDone + 2.7, 1.6, 4);
    // the stop list, re-ordered
    cam(W, { x: 256, y: 320, w: 1000 }, ss(72.3), 0.6); tw('rt-hud', null, { opacity: 0, y: 30 }, ss(72.2), 0.25, 'power2.in');
    after.forEach((m, i) => hide(`rt-mk${i}`, ss(72.2))); tw('rt-grn', null, { opacity: 0 }, ss(72.2), 0.2, 'none');
    cam(W, { x: 256, y: 0, w: 1664 }, ss(73.5), 0.6);
    // Dispatch
    const tDis = bb(159);
    curOn(W, [800, 500], tDis - 0.7);
    click(W, mid(r.dispatch), tDis, 'click', 0.6);
    show(s['r06-dispatched'], tDis + 0.06); curOff(W, tDis + 0.2); fx(tDis + 0.05, 'send-swoosh', 0.5);
    out.push(() => clip('route', 0, head('ROUTES · BUILD AND OPTIMIZE', 'DEMO DATA · REAL DRIVE TIMES, MADE-UP CLIENTS')
      + web(W, Object.keys(s), 'DISPATCH', () =>
        `<svg class="lines" viewBox="0 0 1920 1080" width="${VP.w}" height="${VP.h}">`
        + `<path id="rt-red" d="${path(r.before.markers)}" fill="none" stroke="#E5484D" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`
        + `<path id="rt-grn" d="${path(r.after.markers)}" fill="none" stroke="#19c463" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`
        + after.map((m, i) => `<div id="rt-mk${i}" class="mk" style="left:${m.x * K}px;top:${m.y * K}px">${m.n}</div>`).join('') + rings(W))
      + `<div id="rb-flash" class="flash"></div>`
      + `<div id="rt-hud" class="hud rt"><small>DRIVE TIME</small><div><span id="rt-time">${NUM.driveBefore}</span></div><span class="sub"><span id="rt-mi">${Number(NUM.milesBefore).toFixed(1)}</span> <i>miles</i></span></div>`));
  }

  // ── PHONE: the crew lead's day ─────────────────────────────────────────────
  {
    const t0 = st('phone'), ss = rs('phone', 76.875), c = man.route.crew, j = man.route.job, P = 'cp';
    const names = ['c01-brief', 'c02-list', 'c03-en-route', 'c04-job', 'c04b-job-forms', 'c05-form-0', 'c05-form-1', 'c05-form-2', 'c05-form-3',
      'c06-ready', 'c07-clocked', 'c08-complete', 'c09-sign-0', 'c09-sign-1', 'c09-submit', 'c10-today-done'];
    const s = ids(P, names);
    const ph = phone(P, { left: 300, who: "THE CREW LEAD'S PHONE", shots: names,
      inner: () => strips(P, 'nt', j.noteTyping, 1)
        + `<div id="cp-wipe" class="wipe" style="left:${j.signature.x}px;top:${j.signature.y}px;height:${j.signature.h}px"><img src="${J('c09-sign-1')}" style="left:${-j.signature.x}px;top:${-j.signature.y}px"></div>` + rings(P) });
    set(P, { opacity: 0 }); tw(P, { y: 90, opacity: 0 }, { y: 0, opacity: 1 }, t0, 0.45); fx(t0, 'whoosh', 0.5); fx(t0 + 0.3, 'notification', 0.4);
    const side = (id, t) => slam(id, t, { x: 60 });
    // today's stops
    const tStart = ss(77.95);
    curOn(P, [200, 600], t0 + 0.5); tap(P, mid(c.start), tStart);
    show(s['c02-list'], tStart + 0.06); curOff(P, tStart + 0.2);
    side('cs-a0', ss(78.2)); side('cs-a1', ss(78.55)); side('cs-a2', ss(78.9));
    // push in on the stop cards, then on the drive time between stops 1 and 2
    cam(P, { x: 20, y: 150, w: 340 }, ss(79.2), 1.0);
    ring(P, { x: 18, y: c.list[1].y + 2, w: 354, h: 36 }, ss(80.3), 1.5, 3);
    cam(P, { x: 0, y: 0, w: 390 }, ss(82.0), 0.7);
    // Get Directions → En Route
    const tDir = ss(83.1);
    curOn(P, [200, 520], tDir - 0.5); tap(P, mid(c.directions), tDir);
    show(s['c03-en-route'], tDir + 0.06); curOff(P, tDir + 0.2);
    ['cs-a0', 'cs-a1', 'cs-a2'].forEach((id) => hide(id, tDir));
    side('cs-b0', tDir + 0.1); side('cs-b1', tDir + 0.5);
    ring(P, c.enRouteBadge, tDir + 0.3, 2.0, 5, 'chime');
    // on site: safety check → clock in → signature → done
    let t = ss(86.0);
    curOn(P, [200, 520], t - 0.4); tap(P, mid(j.detailsButton), t); show(s['c04-job'], t + 0.06);
    ['cs-b0', 'cs-b1'].forEach((id) => hide(id, t)); side('cs-c0', t + 0.1);
    t = ss(86.5); show(s['c04b-job-forms'], t);
    t = ss(86.85); tap(P, mid(j.formButton, 0.4), t); show(s['c05-form-0'], t + 0.06);
    j.boxes.forEach((b, i) => { const tt = ss(87.2) + i * 0.3; tap(P, mid(b), tt); show(s[`c05-form-${i + 1}`], tt + 0.05); });
    t = ss(88.2); tap(P, mid(j.formSubmit), t); show(s['c06-ready'], t + 0.06); side('cs-c1', t + 0.1); fx(t + 0.1, 'ui-lock', 0.45);
    t = ss(88.75); tap(P, mid(j.clockInReady), t); show(s['c07-clocked'], t + 0.06); side('cs-c2', t + 0.1); fx(t + 0.1, 'ui-lock', 0.45);
    t = ss(89.35); tap(P, mid(j.complete), t); show(s['c08-complete'], t + 0.06); curOff(P, t + 0.2);
    type(P, 'nt', j.noteTyping, ss(89.55), 0.055, ss(90.3));
    show(s['c09-sign-0'], ss(90.3));
    const sig = j.signaturePath.map(([fx_, fy]) => [j.signature.x + j.signature.w * fx_, j.signature.y + j.signature.h * fy]);
    const g0 = ss(90.45), g1 = ss(91.15);
    curOn(P, sig[0], g0 - 0.1);
    sig.slice(1).forEach((pt, i) => curTo(P, pt, g0 + ((i + 1) * (g1 - g0)) / (sig.length - 1), (g1 - g0) / (sig.length - 1), 'none'));
    tw('cp-wipe', { width: 0 }, { width: j.signature.w }, g0, g1 - g0, 'none'); fx(g0, 'data-pulse', 0.3);
    show(s['c09-sign-1'], g1); hide('cp-wipe', g1 + 0.02); side('cs-c3', g1 + 0.05);
    show(s['c09-submit'], ss(91.35));
    t = ss(91.7); tap(P, mid(j.submit), t); show(s['c10-today-done'], t + 0.06); curOff(P, t + 0.15); side('cs-c4', t + 0.1); fx(t + 0.08, 'award-chime', 0.5);
    ring(P, { x: 268, y: 207, w: 96, h: 32 }, t + 0.25, 0.8, 4, null);
    out.push(() => clip('phone', 1, head('CREW APP', 'DEMO DATA · NO TEXTS OR EMAILS ARE SENT') + ph()
      + `<div class="side" style="left:800px;top:250px"><span id="cs-a0" class="big">TODAY'S ROUTE</span><span id="cs-a1" class="mid">${c.list.length} STOPS · ${c.minutes} MIN · ${c.miles} MI</span><span id="cs-a2" class="sm">IN ROUTE ORDER · DRIVE TIME BETWEEN STOPS</span></div>`
      + `<div class="side" style="left:800px;top:290px"><span id="cs-b0" class="big">EN ROUTE</span><span id="cs-b1" class="mid">THE OFFICE SEES IT</span></div>`
      + `<div class="side" style="left:800px;top:190px"><span id="cs-c0" class="big">ON SITE</span><span id="cs-c1" class="mid">SAFETY CHECK ✓</span><span id="cs-c2" class="mid">CLOCKED IN ✓</span><span id="cs-c3" class="mid">CUSTOMER SIGNED ✓</span><span id="cs-c4" class="mid" style="color:#9AD46F">JOB COMPLETE ✓</span></div>`));
  }

  // ── BOARD: the office watches, live ────────────────────────────────────────
  {
    const t0 = st('board'), bb = rb('board', 198), f = man.route.office, W = 'ob';
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.6); fx(t0 - 0.1, 'whoosh-short', 0.45);
    ring(W, f.badge, t0 + 0.55, 1.1, 6);
    const tFlip = bb(202);
    show('ob-s1', tFlip); fx(tFlip, 'card-snap', 0.45);
    ring(W, f.doneBadge, tFlip + 0.15, 2.0, 6, 'chime');
    ring(W, f.chips ? { x: f.chips.x, y: f.chips.y, w: 640, h: f.chips.h } : null, tFlip + 0.6, 1.6, 6);
    out.push(() => clip('board', 0, head('DISPATCH · LIVE', 'DEMO DATA · MADE-UP CLIENTS AND CREWS') + web(W, ['o01-board', 'o02-board-done'], 'OFFICE', () => rings(W))));
  }

  // ── CREWS: mowing belongs to one crew → one Optimize for both crews ────────
  {
    const t0 = st('crews'), g = man.crews, W = 'gb';
    const s = ids(W, ['g01-services', 'g02-restrict-0', 'g02-restrict-1', 'g03-restricted', 'g04-crew-0', 'g04-crew-1', 'g06-crews-picked', 'g07-before', 'g08-optimizing', 'g10-after']);
    // who got what, read from the stop cards the app rendered after Optimize
    const tally = {};
    for (const stop of g.after.stops) {
      const crew = stop.text.match(/(Mateo's Crew|Riley's Crew)/)?.[1]; if (!crew) continue;
      const kind = /Fertilize$|Fertilize /.test(stop.text.replace(crew, '')) && !/Mow/.test(stop.text) ? 'fert' : 'mow';
      tally[crew] = tally[crew] ?? { mow: 0, fert: 0 }; tally[crew][kind] += 1;
    }
    const mowTotal = Object.values(tally).reduce((a, x) => a + x.mow, 0);
    if (!g.optimized || (tally["Mateo's Crew"]?.mow ?? 0) !== mowTotal) throw new Error('Two-crew capture: not every mowing stop went to the certified crew. Re-run capture/04-crews.mjs.');
    const drive = (crew) => g.toast.text.match(new RegExp(crew.replace("'", "'") + ': (\\d+) stops? · (\\d+)m drive'));
    const mt = drive("Mateo's Crew"), rl = drive("Riley's Crew");
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.5); fx(t0 - 0.1, 'whoosh', 0.45);
    curOn(W, [900, 500], t0 + 0.2);
    let t = t0 + 0.9; click(W, mid(g.editButton), t); show(s['g02-restrict-0'], t + 0.06); cam(W, FULL, t + 0.06, 0.4);
    t = t0 + 1.9; click(W, [g.restrictBox.x + 22, g.restrictBox.y + 24], t); show(s['g02-restrict-1'], t + 0.06); ring(W, g.restrictBox, t + 0.15, 1.2, 4, 'ui-lock');
    t = t0 + 3.2; click(W, mid(g.restrictSave), t); show(s['g03-restricted'], t + 0.06);
    t = t0 + 3.6; show(s['g04-crew-0'], t); fx(t, 'card-snap', 0.45); cam(W, { x: 256, y: 0, w: 1400 }, t, 0.01);
    t = t0 + 4.4; click(W, mid(g.certBox), t); show(s['g04-crew-1'], t + 0.06); ring(W, g.certRow, t + 0.15, 1.1, 4, 'ui-lock'); curOff(W, t + 0.4);
    // the route builder: next Monday, both crews
    t = t0 + 5.8; show(s['g06-crews-picked'], t); fx(t, 'card-snap', 0.45); cam(W, FULL, t, 0.01); cam(W, { x: 256, y: 0, w: 1664 }, t + 0.05, 0.5);
    curOn(W, [800, 520], t + 0.1);
    t = t0 + 6.5; click(W, mid(g.autoLoad, 0.4), t); show(s['g07-before'], t + 0.06);
    const tOpt = t0 + 8.0;
    fx(tOpt - 1.4, 'riser', 0.45);
    click(W, mid(g.optimize), tOpt, 'click', 0.6); show(s['g08-optimizing'], tOpt + 0.06);
    const tDone = tOpt + 0.75;
    show(s['g10-after'], tDone); tw('gb-flash', { opacity: 0.85 }, { opacity: 0 }, tDone, 0.45, 'power2.out'); fx(tDone, 'impact-bass-2', 0.7); curOff(W, tDone);
    const d25 = vo['25']?.dur ?? 6.7;
    const tTag = Math.max(VO['25'] + d25 * 0.36, tDone + 0.45);
    slam('gb-t0', tTag, { x: 60 }); fx(tTag, 'ui-lock', 0.55);
    slam('gb-t1', VO['25'] + d25 * 0.74, { x: 60 }); fx(VO['25'] + d25 * 0.74, 'ui-lock', 0.55);
    out.push(() => clip('crews', 0, head('CREWS · WHO DOES WHAT', 'DEMO DATA · MADE-UP CREWS AND CLIENTS')
      + web(W, Object.keys(s), 'OFFICE', () => rings(W)) + `<div id="gb-flash" class="flash"></div>`
      + `<div id="gb-t0" class="ctag" style="top:640px;--c:#F15A24"><small>MATEO'S CREW · ${mt ? mt[2] + ' MIN DRIVE' : ''}</small>${tally["Mateo's Crew"].mow} MOWING STOPS</div>`
      + `<div id="gb-t1" class="ctag" style="top:796px;--c:#5B8DEF"><small>RILEY'S CREW · ${rl ? rl[2] + ' MIN DRIVE' : ''}</small>${(tally["Riley's Crew"]?.fert ?? 0) + (tally["Riley's Crew"]?.mow ?? 0)} FERTILIZER STOPS</div>`));
  }

  // ── MONEY: invoices → record a payment → billing ───────────────────────────
  {
    const t0 = st('money'), bb = rb('money', 208), f = man.office, W = 'ib';
    const s = ids(W, ['i01-invoices', 'i02-overdue', 'i03-invoice', 'i04-pay-dialog', 'i05-paid', 'i06-billing']);
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.5); fx(t0 - 0.1, 'whoosh-short', 0.45);
    ring(W, f.invOutstanding.rect, t0 + 0.5, 0.8); ring(W, f.invOverdue.rect, t0 + 0.8, 0.8);
    curOn(W, [1300, 520], t0 + 0.6);
    let t = bb(211); click(W, mid(f.invOverdueChip.rect), t); show(s['i02-overdue'], t + 0.06);
    t = bb(212.2); click(W, mid(f.invView.rect), t); show(s['i03-invoice'], t + 0.06);
    t = bb(213.6); click(W, mid(f.invPayBtn.rect), t); show(s['i04-pay-dialog'], t + 0.06);
    t = bb(215); click(W, mid(f.paySave.rect), t); show(s['i05-paid'], t + 0.06); curOff(W, t + 0.2); fx(t + 0.08, 'award-chime', 0.45);
    ring(W, f.invPaidBadge.rect, t + 0.2, 1.2, 8, null); ring(W, f.invBalance.rect, t + 0.35, 1.1, 4, null);
    t = bb(218); show(s['i06-billing'], t); fx(t, 'card-snap', 0.45); cam(W, { x: 256, y: 120, w: 1664 }, t, 0.01);
    ring(W, f.qbExport.rect, t + 0.3, 1.3, 2); ring(W, f.arAging.rect, t + 0.9, 0.9, 2);
    out.push(() => clip('money', 1, head('INVOICES · PAYMENTS · BILLING', 'DEMO DATA · MADE-UP INVOICES') + web(W, Object.keys(s), 'OFFICE', () => rings(W))));
  }

  // ── HOURS: timesheets from the clock-ins ───────────────────────────────────
  {
    const t0 = st('hours'), f = man.office, W = 'tb';
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.5); fx(t0 - 0.1, 'whoosh-short', 0.45);
    ring(W, f.tsRow.rect, t0 + 0.6, 1.2, 4);
    cam(W, { x: 256, y: 230, w: 1664 }, t0 + 1.2, 0.7);
    cam(W, { x: 256, y: 40, w: 1664 }, t0 + 2.6, 0.6);
    ring(W, f.tsFlag.rect, t0 + 2.9, 0.9, 2); ring(W, f.tsCsv.rect, t0 + 3.5, 1.0, 6, 'ui-lock');
    out.push(() => clip('hours', 0, head('TIMESHEETS · FROM THE CLOCK-INS', 'DEMO DATA · MADE-UP CREW AND HOURS') + web(W, ['t02-open'], 'OFFICE', () => rings(W))));
  }

  // ── CHEM: the application log ──────────────────────────────────────────────
  {
    const t0 = st('chem'), bb = rb('chem', 232), f = man.office, W = 'xb';
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.7); fx(t0 - 0.1, 'whoosh-short', 0.45);
    ring(W, f.chemExport.rect, t0 + 1.8, 1.1, 6, 'ui-lock');
    show('xb-s1', bb(239)); fx(bb(239), 'card-snap', 0.4); show('xb-s2', bb(240.5)); fx(bb(240.5), 'card-snap', 0.4);
    out.push(() => clip('chem', 1, head('CHEMICALS · APPLICATION LOG', 'DEMO DATA · INVENTED PRODUCTS AND LICENSE NUMBERS') + web(W, ['x01-chemicals', 'x02-products', 'x03-licenses'], 'OFFICE', () => rings(W))));
  }

  // ── PROFIT: job costing → profitability → analytics ────────────────────────
  {
    const t0 = st('profit'), bb = rb('profit', 242), f = man.office, W = 'fb';
    const s = ids(W, ['j01-costing', 'a02-profit', 'a01-analytics']);
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 300, w: 1100 }, t0 + 0.2, 0.7); fx(t0 - 0.1, 'whoosh-short', 0.45);
    ring(W, f.costMargin.rect, t0 + 0.9, 1.3, 6, 'chime');
    let t = bb(247); show(s['a02-profit'], t); cam(W, { x: 256, y: 60, w: 1664 }, t, 0.01); fx(t, 'card-snap', 0.45);
    ring(W, { x: f.prLoss.rect.x - 14, y: f.prLoss.rect.y - 12, w: f.prLoss.rect.w + 28, h: 92 }, t + 0.9, 1.7, 2, 'ui-lock');
    t = bb(252.5); show(s['a01-analytics'], t); fx(t, 'card-snap', 0.45); cam(W, { x: 256, y: 262, w: 1664 }, t, 0.01);
    cam(W, { x: 270, y: 272, w: 1320 }, t + 0.1, 1.2, 'power1.inOut');
    ring(W, f.anRevenue.rect, t + 0.5, 1.0, 2);
    out.push(() => clip('profit', 0, head('JOB COSTING · PROFITABILITY · ANALYTICS', 'DEMO DATA · MADE-UP REVENUE AND COSTS') + web(W, Object.keys(s), 'OFFICE', () => rings(W))));
  }

  // ── PRODUCTION: actual pace per service → the next proposal priced from it ──
  {
    const t0 = st('production'), f = man.office, p = man.proposal, W = 'nb';
    const s = ids(W, ['n01-production', 'p01-lines', 'p03-review']);
    const cards = f.prodCards ?? [];
    const mow = cards.find((c) => /mowing/i.test(c.service)) ?? cards[0];
    const fert = cards.find((c) => /fertiliz/i.test(c.service));
    if (!mow?.rate) throw new Error('No production rate for mowing in the manifest: run capture/03-office.mjs on the seeded day.');
    const rateNum = Number(mow.rate.text.match(/([\d,]+)/)[1].replace(/,/g, ''));
    const unit = mow.rate.text.replace(/^[\d,.]+\s*/, '');
    const d26 = vo['26']?.dur ?? 4.8;
    devIn(W, t0); cam(W, FULL, null); fx(t0 - 0.1, 'whoosh', 0.45);
    cam(W, { x: 256, y: Math.max(0, mow.rect.y - 150), w: 1664 }, t0 + 0.2, 0.6);
    const tRate = VO['26'] + d26 * 0.3;
    ring(W, mow.rate.rect, tRate, 2.4, 8, 'chime');
    tw('nb-hud', { opacity: 0, y: 40 }, { opacity: 1, y: 0 }, tRate, 0.3);
    o('count', { id: 'nb-n', from: 0, to: rateNum, t: tRate, d: 1.1, fmt: 'int' }); fx(tRate, 'data-pulse', 0.35);
    mow.crews.forEach((c, i) => ring(W, c.rect, VO['26'] + d26 * 0.76 + i * 0.3, 1.5, 3, i ? null : 'pop'));
    if (fert?.rate) ring(W, fert.rate.rect, VO['26'] + d26 * 0.76 + 0.7, 1.1, 8, null);
    // "the next proposal is priced from your real rates": the wizard's own pace notes and margin card
    const tWiz = VO['27'] - 0.15;
    tw('nb-hud', null, { opacity: 0, y: 30 }, tWiz - 0.15, 0.2, 'power2.in');
    show(s['p01-lines'], tWiz); fx(tWiz, 'card-snap', 0.5);
    const pace = (p.pace ?? []).filter((x) => x.rect.y + x.rect.h < 1070 && /labor a visit/i.test(x.text));
    const first = pace[0]?.rect ?? { x: 640, y: 560, w: 600, h: 20 };
    cam(W, { x: 540, y: Math.max(0, first.y - 330), w: 1380 }, tWiz, 0.01);
    cam(W, { x: 560, y: Math.max(0, first.y - 250), w: 1180 }, tWiz + 0.1, 1.6, 'power1.inOut');
    pace.slice(0, 2).forEach((x, i) => ring(W, { x: x.rect.x - 6, y: x.rect.y - 4, w: x.rect.w + 12, h: x.rect.h + 8 }, tWiz + 0.5 + i * 0.55, 1.9 - i * 0.5, 3, 'ui-lock'));
    if (p.actualMargin) {
      const tM = VO['27'] + (vo['27']?.dur ?? 4.1) * 0.62, r = p.actualMargin.rect;
      show(s['p03-review'], tM); fx(tM, 'card-snap', 0.5);
      cam(W, { x: Math.min(620, Math.max(256, r.x - 760)), y: Math.max(0, r.y - 120), w: 1300 }, tM, 0.01);
      ring(W, r, tM + 0.2, 3, 4, 'award-chime');
    }
    out.push(() => clip('production', 0, head('PRODUCTION · HOW FAST THE WORK GETS DONE', 'DEMO DATA · MADE-UP CREWS, HOURS AND JOBS')
      + web(W, Object.keys(s), 'OFFICE', () => rings(W))
      + `<div id="nb-hud" class="hud"><small>${mow.service.toUpperCase()} · ACTUAL PACE</small><div><span id="nb-n">0</span><i>${unit}</i></div></div>`));
  }

  // ── PORTAL: the office inbox, and the customer's side ──────────────────────
  {
    const t0 = st('portal'), f = man.office, W = 'ub', P = 'vp';
    const s = ids(W, ['u01-portal', 'u02-thread', 'u04-replied']);
    const ps = ids(P, ['v01-portal', 'v04-jobs', 'v03-invoices', 'v02-messages']);
    const ph = phone(P, { left: 1180, who: "THE CUSTOMER'S PHONE", shots: Object.keys(ps), inner: () => rings(P) });
    devIn(W, t0); cam(W, FULL, null); cam(W, { x: 256, y: 40, w: 1664 }, t0 + 0.2, 0.5); fx(t0 - 0.1, 'whoosh-short', 0.45);
    curOn(W, [1000, 500], t0 + 0.2);
    let t = t0 + 0.75; click(W, mid(f.poConvo.rect), t); show(s['u02-thread'], t + 0.06);
    if (f.poTyping) type(W, 'ty', f.poTyping, t0 + 1.05, 0.055, t0 + 1.95);
    t = t0 + 2.0; click(W, mid(f.poSend.rect), t, 'send-swoosh'); show(s['u04-replied'], t + 0.06); curOff(W, t + 0.2);
    const tPh = t0 + 2.6;
    tw('ub-scrim', null, { opacity: 1 }, tPh - 0.1, 0.3, 'none');
    set(P, { opacity: 0 }); tw(P, { x: 420, opacity: 0 }, { x: 0, opacity: 1 }, tPh, 0.45); fx(tPh, 'whoosh-short', 0.45);
    ring(P, f.portalNext?.rect, tPh + 0.4, 0.7, 4);
    [['v04-jobs', 3.5], ['v03-invoices', 4.4], ['v02-messages', 5.2]].forEach(([n, dt]) => { show(ps[n], t0 + dt); fx(t0 + dt, 'card-snap', 0.4); });
    out.push(() => clip('portal', 1, head('CUSTOMER PORTAL', 'DEMO DATA · MADE-UP CUSTOMER')
      + web(W, Object.keys(s), 'OFFICE', () => (f.poTyping ? strips(W, 'ty', f.poTyping, K) : '') + rings(W)) + `<div id="ub-scrim" class="scrim"></div>` + ph()));
  }

  // ── FINISH: real totals ────────────────────────────────────────────────────
  {
    const t0 = st('finish');
    tw('fn-flash', { opacity: 0.9 }, { opacity: 0 }, t0, 0.5, 'power2.out'); fx(t0, 'impact-bass-1', 0.85); fx(t0 + 0.4, 'sparkle', 0.35);
    tw('fn-mark', { scale: 2.2, opacity: 0, rotation: -14 }, { scale: 1, opacity: 1, rotation: 0 }, t0 + 0.05, 0.3, 'power4.out');
    tw('fn-word', { x: 60, opacity: 0 }, { x: 0, opacity: 1 }, t0 + 0.2, 0.35);
    // the four verbs land with George's words (clip 21): spaced across the middle of the line
    const v0 = VO['21'] + 0.95, vStep = (vo['21']?.dur ?? 4.8) * 0.16;
    [0, 1, 2, 3].forEach((i) => { slam(`fn-v${i}`, v0 + i * vStep, { y: 50 }); fx(v0 + i * vStep, 'card-snap', 0.5); });
    const tStats = v0 + 4 * vStep + 0.1;
    [0, 1, 2, 3].forEach((i) => tw(`fn-st${i}`, { y: 40, opacity: 0 }, { y: 0, opacity: 1 }, tStats + i * 0.12, 0.3));
    o('count', { id: 'fn-n0', from: 0, to: Number(NUM.turf.replace(/,/g, '')), t: tStats, d: 1.0, fmt: 'int' });
    o('count', { id: 'fn-n1', from: 0, to: Number(NUM.annual.replace(/[$,]/g, '')), t: tStats + 0.12, d: 1.0, fmt: 'money' });
    o('count', { id: 'fn-n2', from: NUM.minutesBefore, to: NUM.minutesAfter, t: tStats + 0.24, d: 1.0, fmt: 'hm' });
    o('count', { id: 'fn-n3', from: NUM.milesBefore, to: NUM.milesAfter, t: tStats + 0.36, d: 1.0, fmt: 'mi' });
    fx(tStats, 'data-pulse', 0.35); fx(tStats + 1.3, 'award-chime', 0.5);
    tw('fn-by', { y: 20, opacity: 0 }, { y: 0, opacity: 1 }, tStats + 0.7, 0.4);
    tw('fn-note', { opacity: 0 }, { opacity: 1 }, tStats + 1.1, 0.4, 'none');
    out.push(() => clip('finish', 0, `<div class="glow"></div><div class="grid"></div>
      <img id="fn-mark" class="fmark" src="assets/mark-lawnwatt.svg"><div id="fn-word" class="fword">Lawn<b>Watt</b></div>
      <div class="fverbs">${['MEASURE IT.', 'PRICE IT.', 'ROUTE IT.', 'RUN IT.'].map((w, i) => `<span id="fn-v${i}">${w}</span>`).join('')}</div>
      <div class="fstats">
        <div id="fn-st0" class="fstat"><small>MEASURED</small><b><span id="fn-n0">0</span></b><em>sq ft of turf, from the office</em></div>
        <div id="fn-st1" class="fstat"><small>PROPOSAL SIGNED</small><b><span id="fn-n1">$0</span></b><em>a year, accepted on a phone</em></div>
        <div id="fn-st2" class="fstat"><small>DRIVE TIME · ${NUM.stops} STOPS</small><b><span id="fn-n2">${NUM.driveBefore}</span></b><em>was ${NUM.driveBefore} as booked</em></div>
        <div id="fn-st3" class="fstat"><small>MILES</small><b><span id="fn-n3">${Number(NUM.milesBefore).toFixed(1)}</span></b><em>was ${Number(NUM.milesBefore).toFixed(1)} as booked</em></div>
      </div>
      <div id="fn-by" class="fby">LawnWatt <b>by Watt Systems</b></div>
      <div id="fn-note" class="fnote">EVERY FIGURE IS FROM THE APP, ON DEMO DATA: MADE-UP COMPANY, CLIENTS AND CREWS</div>
      <div id="fn-flash" class="flash"></div>`));
  }

  return { html: out.map((f) => f()).join('\n'), OPS, DEV, SFX, end: en('finish') };
}
