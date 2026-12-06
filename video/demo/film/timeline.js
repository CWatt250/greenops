// timeline.js — the film's one GSAP timeline (runs in the page; DATA is injected by build.mjs).
(function () {
  const { K, T, man, shapes, NUM } = DATA;
  const $ = (id) => document.getElementById(id);
  const tl = gsap.timeline({ paused: true });
  const num = (s) => Number(String(s).replace(/[^0-9.]/g, ''));
  const mid = (r, ax = 0.5, ay = 0.5) => [r.x + r.w * ax, r.y + r.h * ay];

  // ── helpers (coordinates are CSS px of the 1920x1080 screenshots) ───────────
  const show = (id, t, fade = 0) => (fade ? tl.to($(id), { opacity: 1, duration: fade, ease: 'none' }, t) : tl.set($(id), { opacity: 1 }, t));
  const hide = (id, t, fade = 0) => (fade ? tl.to($(id), { opacity: 0, duration: fade, ease: 'none' }, t) : tl.set($(id), { opacity: 0 }, t));
  function cam(dev, r, t, d = 0.8, ease = 'power2.inOut') {
    const sc = 1920 / r.w, st = { scale: sc, x: -r.x * K * sc, y: -r.y * K * sc };
    if (t === null) gsap.set($(dev + '-page'), st); else tl.to($(dev + '-page'), { ...st, duration: d, ease }, t);
  }
  function curTo(dev, [x, y], t, d = 0.45) { tl.to($(dev + '-cur'), { x: x * K, y: y * K, duration: d, ease: 'power2.inOut' }, t - d); }
  function curOn(dev, [x, y], t) { tl.set($(dev + '-cur'), { x: x * K, y: y * K }, t); tl.to($(dev + '-cur'), { opacity: 1, duration: 0.12, ease: 'none' }, t); }
  function curOff(dev, t) { tl.to($(dev + '-cur'), { opacity: 0, duration: 0.15, ease: 'none' }, t); }
  function click(dev, [x, y], t) {
    curTo(dev, [x, y], t);
    tl.to($(dev + '-cur'), { scale: 0.78, duration: 0.06, ease: 'power2.in' }, t).to($(dev + '-cur'), { scale: 1, duration: 0.16, ease: 'power2.out' }, t + 0.07);
    tl.set($(dev + '-rip'), { x: x * K, y: y * K }, t);
    tl.fromTo($(dev + '-rip'), { scale: 0.3, opacity: 0.85 }, { scale: 1.9, opacity: 0, duration: 0.5, ease: 'power2.out' }, t);
  }
  function ring(id, r, t, d, pad = 6) {
    gsap.set($(id), { left: r.x * K - pad, top: r.y * K - pad, width: r.w * K + 2 * pad, height: r.h * K + 2 * pad });
    tl.fromTo($(id), { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.28, ease: 'power3.out' }, t);
    if (d) tl.to($(id), { opacity: 0, duration: 0.2, ease: 'none' }, t + d);
  }
  function count(id, to, t, d, fmt = (v) => Math.round(v).toLocaleString('en-US')) {
    const o = { v: 0 }, el = $(id);
    tl.to(o, { v: to, duration: d, ease: 'power2.out', onUpdate: () => { el.textContent = fmt(o.v); } }, t);
  }
  const slam = (el, t, from = {}) => tl.fromTo(el, { opacity: 0, scale: 1.25, ...from }, { opacity: 1, scale: 1, x: 0, y: 0, duration: 0.22, ease: 'power4.out' }, t);
  const devIn = (dev, t) => tl.fromTo($(dev), { y: 70, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' }, t);

  // ── cold open: the old way ──────────────────────────────────────────────────
  [['c-b1', T.c1, T.c2], ['c-b2', T.c2, T.c3], ['c-b3', T.c3, T.drop]].forEach(([id, a, z]) => {
    show(id, a); if (z < T.drop) hide(id, z);
    $(id).querySelectorAll('.kin span').forEach((s, i) => slam(s, a + 0.04 + i * 0.16, { x: -60 }));
  });
  tl.fromTo($('c-wheelg'), { x: 70, y: 320 }, { x: 560, y: 320, duration: 1.7, ease: 'power1.inOut' }, T.c1 + 0.1);
  tl.fromTo($('c-wheel'), { rotation: 0, svgOrigin: '0 0' }, { rotation: 256, svgOrigin: '0 0', duration: 1.7, ease: 'power1.inOut' }, T.c1 + 0.1);
  tl.fromTo($('c-paper'), { y: 140, rotation: 10, opacity: 0 }, { y: 0, rotation: 4, opacity: 1, duration: 0.35, ease: 'power3.out' }, T.c2 + 0.03);
  for (let i = 0; i < 9; i++) tl.to($('c-pl' + i), { opacity: 1, duration: 0.08, ease: 'none' }, T.c2 + 0.25 + i * 0.07);
  ['c-scr1', 'c-scr2', 'c-scr3'].forEach((id, i) => {
    const len = $(id).getTotalLength();
    gsap.set($(id), { attr: { 'stroke-dasharray': len, 'stroke-dashoffset': len } });
    tl.fromTo($(id), { attr: { 'stroke-dashoffset': len } }, { attr: { 'stroke-dashoffset': 0 }, duration: 0.28, ease: 'power1.in' }, T.c2 + 1.0 + i * 0.25);
  });
  tl.fromTo($('c-zig'), { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: 2.3, ease: 'none' }, T.c3 + 0.15);
  tl.to($('c-b3'), { scale: 0.86, opacity: 0.0, duration: 0.5, ease: 'power2.in' }, T.cOut + 0.42);
  tl.fromTo($('c-flash'), { opacity: 0 }, { opacity: 0.9, duration: 0.1, ease: 'none' }, T.drop - 0.1);

  // ── logo drop ───────────────────────────────────────────────────────────────
  tl.fromTo($('l-mark'), { scale: 2.6, opacity: 0, rotation: -14 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.3, ease: 'power4.out' }, T.drop);
  for (let i = 0; i < 8; i++) tl.fromTo($('l-w' + i), { y: 90, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'back.out(2)' }, T.drop + 0.22 + i * 0.045);
  tl.fromTo($('l-line'), { scaleX: 0 }, { scaleX: 1, duration: 0.45, ease: 'power3.out' }, T.drop + 0.75);
  tl.fromTo($('l-sub'), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, T.drop + 0.95);
  tl.to($('l-mark'), { scale: 1.06, duration: 2.6, ease: 'none' }, T.drop + 0.35);

  // ── home ────────────────────────────────────────────────────────────────────
  const hs = man.home.stats;
  devIn('hb', T.home); cam('hb', { x: 0, y: 0, w: 1920 }, null);
  cam('hb', { x: 250, y: 60, w: 1670 }, T.home + 0.7, 1.4);
  ring('h-r1', hs["Today's jobs"].rect, T.ringJobs, 0.5);
  ring('h-r2', hs['Crews out'].rect, T.ringCrews, 0.5);
  ring('h-r3', hs['Revenue MTD'].rect, T.ringRev, 0.6);

  // ── measure ─────────────────────────────────────────────────────────────────
  const m = man.measure, M = 'mb';
  devIn(M, T.m0); cam(M, { x: 0, y: 0, w: 1920 }, null);
  cam(M, { x: 190, y: 0, w: 1380 }, T.m0 + 0.3, 0.55);
  curOn(M, [1000, 420], T.m0 + 0.2);
  click(M, mid(m.search, 0.3), T.mClickSearch);
  m.typing.frames.forEach((f, i) => { show('mb-ty' + i, T.mType0 + i * T.mTypeStep); });
  show('mb-s1', T.mSuggest); m.typing.frames.forEach((f, i) => hide('mb-ty' + i, T.mSuggest));
  click(M, mid(m.suggestion, 0.25), T.mPick);
  show('mb-s2', T.mPick + 0.06);
  cam(M, { x: 0, y: 0, w: 1920 }, T.mPick + 0.08, 0.6);
  click(M, mid(m.zoomOut), T.mZoomOut);
  show('mb-s3', T.mPlaza);
  tl.fromTo($('mb-s3'), { scale: 1.12, transformOrigin: '50% 55%' }, { scale: 1, duration: 0.5, ease: 'power3.out' }, T.mPlaza);
  click(M, mid(m.areaTool), T.mArea);
  cam(M, { x: 390, y: 214, w: 1136 }, T.mArea + 0.1, 0.6);
  // the outline traces itself: the cursor rides the same corner points the capture clicked
  shapes.forEach((s) => {
    const [a, z] = T.trace[s.key], pts = s.kind === 'line' ? s.pts : [...s.pts, s.pts[0]];
    const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    const total = seg.reduce((x, y) => x + y, 0);
    curTo(M, pts[0], a, 0.2);
    let acc = 0;
    seg.forEach((len, i) => { const d = ((z - a) * len) / total; tl.to($(M + '-cur'), { x: pts[i + 1][0] * K, y: pts[i + 1][1] * K, duration: d, ease: 'none' }, a + ((z - a) * acc) / total); acc += len; });
    tl.fromTo($('tr-' + s.key), { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: z - a, ease: 'none' }, a);
    if (s.kind !== 'line') tl.fromTo($('tr-fill-' + s.key), { attr: { 'fill-opacity': 0 } }, { attr: { 'fill-opacity': 0.34 }, duration: 0.25, ease: 'power2.out' }, z);
    tl.fromTo($('chip-' + s.key), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.25, ease: 'back.out(2.2)' }, z);
  });
  curOff(M, T.trace.curb[1] + 0.1);
  tl.fromTo($('m-hud'), { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' }, T.mCount[0] - 0.1);
  count('m-count', num(NUM.turf), T.mCount[0], T.mCount[1] - T.mCount[0]);
  // cut to the app's own result
  show('mb-s4', T.mDone); hide('mb-trace', T.mDone); shapes.forEach((s) => hide('chip-' + s.key, T.mDone));
  tl.fromTo($('m-hud'), { scale: 1.12 }, { scale: 1, duration: 0.3, ease: 'power3.out' }, T.mDone);
  cam(M, { x: 0, y: 0, w: 1920 }, T.mDone, 0.01);
  cam(M, { x: 960, y: 520, w: 960 }, T.mPanel, 0.75);
  tl.to($('m-hud'), { opacity: 0, y: 30, duration: 0.3, ease: 'power2.in' }, T.mRingTurf - 0.1);
  ring('m-r1', { x: m.summary.x + 10, y: m.summary.y + 10, w: m.summary.w - 20, h: 70 }, T.mRingTurf, 1.7, 3);
  ring('m-r2', { x: m.summary.x + 14, y: m.summary.y + 150, w: m.summary.w - 28, h: 112 }, T.mRingPrice, 1.2, 3);
  cam(M, { x: 0, y: 0, w: 1920 }, T.mPull, 0.7);
  show('mb-s5', T.mGenShot);
  curOn(M, [1500, 880], T.mGenShot - 0.25);
  click(M, mid(m.generateInView), T.mGenClick);

  // ── proposal ────────────────────────────────────────────────────────────────
  const p = man.proposal, P = 'pb';
  cam(P, { x: 0, y: 0, w: 1920 }, null);
  cam(P, { x: 900, y: 40, w: 1020 }, T.p0 + 0.1, 0.5);
  curOn(P, mid(p.nameInput, 0.6, 3.2), T.p0 + 0.15); curTo(P, mid(p.nameInput, 0.85, 0.8), T.pType0 - 0.1, 0.35);
  p.typing.frames.forEach((f, i) => show('pb-ty' + i, T.pType0 + i * T.pTypeStep));
  click(P, mid(p.typeSelect), T.pSelect);
  show('pb-s1', T.pSelect + 0.08); p.typing.frames.forEach((f, i) => hide('pb-ty' + i, T.pSelect + 0.08));
  click(P, mid(p.createButton), T.pCreate);
  show('pb-s2', T.pCreate + 0.05); curOff(P, T.pCreate + 0.2);
  cam(P, { x: 0, y: 0, w: 1920 }, T.pCreate + 0.05, 0.01);
  cam(P, { x: 560, y: 170, w: 1360 }, T.pCreate + 0.25, 0.7);
  const from = mid(p.banner, 0.15), to = mid(p.qty.rect, 0.2);
  tl.set($('p-fly'), { x: from[0] * K, y: from[1] * K, scale: 1 }, T.pFly - 0.3);
  tl.to($('p-fly'), { opacity: 1, duration: 0.15, ease: 'none' }, T.pFly - 0.3);
  tl.to($('p-fly'), { x: to[0] * K, y: to[1] * K, duration: 0.6, ease: 'power3.inOut' }, T.pFly);
  tl.to($('p-fly'), { opacity: 0, scale: 0.6, duration: 0.18, ease: 'power2.in' }, T.pFly + 0.6);
  ring('p-r1', p.qty.rect, T.pRingQty, 1.0);
  show('pb-s3', T.pReview);
  cam(P, { x: 0, y: 0, w: 1920 }, T.pReview, 0.01); cam(P, { x: 256, y: 60, w: 1664 }, T.pReview + 0.1, 0.9);
  if (p.annual) ring('p-r3', p.annual, T.pRingAnnual, 3);
  tl.fromTo($('p-big'), { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' }, T.pRingAnnual - 0.05);
  count('p-annual', num(NUM.annual), T.pRingAnnual, 1.3, (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  // ── everything after the proposal is written as a list of steps by build.mjs (DATA.OPS) ──
  const DEV = DATA.DEV, kd = (d) => DEV[d].k, wd = (d) => DEV[d].w;
  const FMT = {
    int: (v) => Math.round(v).toLocaleString('en-US'),
    money: (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    hm: (v) => { const m = Math.round(v); return Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; },
    mi: (v) => v.toFixed(1),
  };
  for (const o of DATA.OPS) {
    const k = o.dev ? kd(o.dev) : 1;
    if (o.op === 'show') show(o.id, o.t, o.fade);
    else if (o.op === 'hide') hide(o.id, o.t, o.fade);
    else if (o.op === 'cam') {
      const sc = wd(o.dev) / o.r.w, st = { scale: sc, x: -o.r.x * k * sc, y: -o.r.y * k * sc };
      if (o.t === null) gsap.set($(o.dev + '-page'), st); else tl.to($(o.dev + '-page'), { ...st, duration: o.d, ease: o.ease || 'power2.inOut' }, o.t);
    } else if (o.op === 'scroll') tl.to($(o.dev + '-page'), { y: -o.y * k, duration: o.d, ease: o.ease || 'power1.inOut' }, o.t);
    else if (o.op === 'curOn') { tl.set($(o.dev + '-cur'), { x: o.p[0] * k, y: o.p[1] * k }, o.t); tl.to($(o.dev + '-cur'), { opacity: 1, duration: 0.12, ease: 'none' }, o.t); }
    else if (o.op === 'curOff') tl.to($(o.dev + '-cur'), { opacity: 0, duration: 0.15, ease: 'none' }, o.t);
    else if (o.op === 'curTo') tl.to($(o.dev + '-cur'), { x: o.p[0] * k, y: o.p[1] * k, duration: o.d, ease: o.ease || 'power2.inOut' }, o.t - o.d);
    else if (o.op === 'click') {
      const [x, y] = o.p, d = o.d || 0.4;
      tl.to($(o.dev + '-cur'), { x: x * k, y: y * k, duration: d, ease: 'power2.inOut' }, o.t - d);
      tl.to($(o.dev + '-cur'), { scale: 0.78, duration: 0.06, ease: 'power2.in' }, o.t).to($(o.dev + '-cur'), { scale: 1, duration: 0.16, ease: 'power2.out' }, o.t + 0.07);
      tl.set($(o.dev + '-rip'), { x: x * k, y: y * k }, o.t);
      tl.fromTo($(o.dev + '-rip'), { scale: 0.3, opacity: 0.85 }, { scale: 1.9, opacity: 0, duration: 0.5, ease: 'power2.out' }, o.t);
    } else if (o.op === 'ring') {
      const p = o.pad;
      gsap.set($(o.id), { left: o.r.x * k - p, top: o.r.y * k - p, width: o.r.w * k + 2 * p, height: o.r.h * k + 2 * p });
      tl.fromTo($(o.id), { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.28, ease: 'power3.out' }, o.t);
      if (o.d) tl.to($(o.id), { opacity: 0, duration: 0.2, ease: 'none' }, o.t + o.d);
    } else if (o.op === 'count') {
      const v = { v: o.from }, el = $(o.id), f = FMT[o.fmt];
      tl.to(v, { v: o.to, duration: o.d, ease: 'power2.inOut', onUpdate: () => { el.textContent = f(v.v); } }, o.t);
    } else if (o.op === 'tw') { if (o.from) tl.fromTo($(o.id), o.from, { ...o.to, duration: o.d, ease: o.ease, immediateRender: false }, o.t); else tl.to($(o.id), { ...o.to, duration: o.d, ease: o.ease }, o.t); }
    else if (o.op === 'set') { if (o.t === null) gsap.set($(o.id), o.vars); else tl.set($(o.id), o.vars, o.t); }
    else if (o.op === 'slam') slam($(o.id), o.t, o.from || { x: -50 });
    else if (o.op === 'dash') tl.fromTo($(o.id), { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: o.d, ease: o.ease || 'none' }, o.t);
  }

  tl.to({}, { duration: 0.01 }, DATA.TOTAL - 0.01);
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
})();
