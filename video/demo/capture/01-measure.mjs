// Measure → proposal, on the real app. Usage: node 01-measure.mjs [--until plaza]
import { launch, desktop, phone, login, shot, rect, record, mapSettled, report, sleep, dismissBanners, typeFrames } from './lib.mjs';
const UNTIL = process.argv.includes('--until') ? process.argv[process.argv.indexOf('--until') + 1] : null;
const b = await launch(); const ctx = await desktop(b); const page = await ctx.newPage();
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
await login(page, 'owner');

// The search lands on Knight St; the plaza lawn is one block north-east. Zoom out one
// step with the map's own control and drag the map, the way a user frames a lot.
export async function frameLot() {
  // First visit: close the help banners, then reload so the map lays out at its full height.
  await page.goto('/dashboard/measure'); await mapSettled(page, 1500); await dismissBanners(page);
  await page.goto('/dashboard'); await sleep(1500); await dismissBanners(page);
  await page.goto('/dashboard/measure'); await mapSettled(page, 2500);
  const search = page.getByRole('textbox', { name: /address to measure/i });
  const m = { search: await rect(search) };
  await shot(page, 'm00-empty');
  m.typing = await typeFrames(page, search, 'Knight St, Richland', 'm01-type', { every: 2, pad: { x: -44, y: -8, w: 60, h: 16 } });
  await sleep(1800);
  const sug = page.locator('button:has(svg.lucide-map-pin)').first();
  m.suggestion = await rect(sug);
  await shot(page, 'm01-typed');
  await sug.click();
  await mapSettled(page, 5000);
  await shot(page, 'm02-landing');
  const canvas = page.locator('canvas.mapboxgl-canvas');
  const box = await canvas.boundingBox();
  m.map = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) };
  m.zoomOut = await rect(page.locator('.mapboxgl-ctrl-zoom-out'));
  await page.locator('.mapboxgl-ctrl-zoom-out').click(); await sleep(2500);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const from = [cx + 200, cy - 150], by = [-446, 360];
  await page.mouse.move(from[0], from[1]); await page.mouse.down();
  for (let i = 1; i <= 24; i++) { await page.mouse.move(from[0] + (by[0] * i) / 24, from[1] + (by[1] * i) / 24); await sleep(30); }
  await sleep(500); await page.mouse.up();
  m.drag = { from, by };
  await mapSettled(page, 5000);
  await shot(page, 'm03-plaza');
  record('measure', m);
  return m;
}
// ── home screen: today's jobs and dollars, read from the page ────────────────
await page.goto('/dashboard'); await sleep(1500); await dismissBanners(page);
await page.goto('/dashboard'); await sleep(3000);
const home = { stats: {} };
for (const label of ["Today's jobs", 'Revenue MTD', 'Outstanding', 'Crews out']) {
  const card = page.locator('p, span, div', { hasText: new RegExp(`^${label}$`, 'i') }).first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]');
  home.stats[label] = { rect: await rect(card), text: (await card.innerText()).replace(/\s+/g, ' ').trim() };
}
home.subtitle = (await page.locator('h1').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').trim();
home.run = await rect(page.locator('text=/today.s run/i').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'));
await shot(page, 'h01-home');
record('home', home);
console.log(JSON.stringify(home));

const m = await frameLot();
console.log(JSON.stringify(m));
if (UNTIL === 'plaza') { report(); await b.close(); process.exit(0); }

// ── trace the lawn. Corner points were read off the satellite image (tools/grid.py),
//    in CSS pixels of the framed view above. Each shape is drawn with real clicks. ──
const DY = 60;
const SHAPES = [
  { key: 'bowl', label: 'Event Lawn', type: 'turf', pts: [[800,588],[832,562],[870,542],[910,531],[950,531],[990,544],[1025,566],[1053,596],[1072,630],[1078,680],[1065,730],[1035,770],[960,778],[900,770],[886,735],[870,700],[850,672],[825,650],[800,635]] },
  { key: 'northwest', label: 'North Lawn West', type: 'turf', pts: [[705,165],[878,165],[878,225],[862,250],[888,300],[890,455],[868,460],[868,480],[800,484],[778,470],[778,335],[705,335]] },
  { key: 'northeast', label: 'North Lawn East', type: 'turf', pts: [[932,165],[1190,165],[1190,640],[1095,640],[1085,585],[1045,522],[995,482],[940,458],[934,300],[955,250],[932,225]] },
  { key: 'walk', label: 'Brick Walk', type: 'hardscape', pts: [[905,215],[950,250],[934,300],[932,455],[892,455],[888,300],[862,250]] },
  { key: 'bed', label: 'Tree Bed', type: 'bed', pts: [[712,495],[765,480],[790,560],[775,600],[740,640],[712,640]] },
  // a line, not an area: the street-side edge of the north lawn, measured in feet for edging
  { key: 'curb', label: 'Curb Edge', type: 'edging', kind: 'line', pts: [[699, 392], [699, 161], [1194, 161]] },
].map((s) => ({ ...s, pts: s.pts.map(([x, y]) => [x, y + DY]) }));

const areaTool = page.getByRole('button', { name: /polygon — measure area/i }).first();
const meas = { areaTool: await rect(areaTool), shapes: [] };
const readTotals = async () => page.evaluate(() => {
  const card = [...document.querySelectorAll('p')].find((p) => /total turf/i.test(p.textContent))?.parentElement?.parentElement;
  return card ? card.innerText.replace(/\s+/g, ' ').trim() : null;
});
const lineTool = page.getByRole('button', { name: /line — measure distance/i }).first();
meas.lineTool = await rect(lineTool);
for (const s of SHAPES) {
  await (s.kind === 'line' ? lineTool : areaTool).click(); await sleep(400);
  // every corner but the last is a click; the last one is a double-click, which closes the shape
  for (const [x, y] of s.pts.slice(0, -1)) { await page.mouse.move(x, y, { steps: 4 }); await page.mouse.click(x, y); await sleep(90); }
  await shot(page, `m10-${s.key}-open`);            // corners placed, rubber band still open
  await page.mouse.dblclick(...s.pts.at(-1));
  const popup = page.getByRole('dialog', { name: /edit shape/i });
  await popup.waitFor({ timeout: 8000 });
  await sleep(500);
  const before = { label: await popup.locator('input[data-slot="input"]').inputValue(), popup: await rect(popup) };
  const input = popup.locator('input[data-slot="input"]');
  await input.fill(s.label);
  if (s.kind === 'line') {
    // a line's kind defaults to edging; only change it if the app chose something else
    const kind = (await popup.getByRole('combobox').innerText()).trim();
    if (!/edging/i.test(kind)) { await popup.getByRole('combobox').click(); await sleep(300); await page.getByRole('option', { name: /^edging$/i }).click(); await sleep(300); }
  } else if (s.type !== 'turf') {
    await popup.getByRole('combobox').click(); await sleep(300);
    await page.getByRole('option', { name: s.type === 'bed' ? /^bed$/i : /^hardscape$/i }).click(); await sleep(300);
  }
  await sleep(300);
  await shot(page, `m11-${s.key}-popup`);
  await popup.getByRole('button', { name: /close/i }).click(); await sleep(600);
  await shot(page, `m12-${s.key}-done`);
  const row = page.locator('input[value="' + s.label + '"]').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]');
  const rowText = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  meas.shapes.push({ key: s.key, label: s.label, type: s.type, kind: s.kind ?? 'polygon', pts: s.pts, suggested: before.label, popup: before.popup, totals: await readTotals(), rowText, popupText: (await popup.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200) });
  console.log(s.key, '→', meas.shapes.at(-1).totals);
}
meas.generate = await rect(page.getByRole('button', { name: /generate proposal from this measurement/i }));
meas.summary = await rect(page.locator('p', { hasText: /^total turf$/i }).first().locator('xpath=../..'));
record('measure', meas);
await shot(page, 'm20-measured');
if (UNTIL === 'measured') { report(); await b.close(); process.exit(0); }

// ── measurement → new customer → proposal ────────────────────────────────────
const PROSPECT = 'Parkside Plaza Association';
const gen = page.getByRole('button', { name: /generate proposal from this measurement/i });
await gen.scrollIntoViewIfNeeded(); await sleep(500);
record('measure', { generateInView: await rect(gen), summaryInView: await rect(page.locator('p', { hasText: /^total turf$/i }).first().locator('xpath=../..')) });
await shot(page, 'm20b-generate');
await gen.click();
const nameInput = page.locator('#cnm-name');
await nameInput.waitFor({ timeout: 8000 }); await sleep(500);
await shot(page, 'm21-new-customer');
const prop = { nameInput: await rect(nameInput) };
prop.sheet = await rect(nameInput.locator('xpath=ancestor::*[@role="dialog" or contains(@class,"fixed")][1]'));
prop.typing = await typeFrames(page, nameInput, PROSPECT, 'm22-type', { every: 2, pad: { x: -4, y: -4, w: 8, h: 8 } });
// a plaza association is a commercial property
const sheetBox = nameInput.locator('xpath=ancestor::*[@role="dialog" or contains(@class,"fixed")][1]');
await sheetBox.getByRole('combobox').first().click(); await sleep(300);
await page.getByRole('option', { name: /commercial/i }).click(); await sleep(400);
prop.typeSelect = await rect(sheetBox.getByRole('combobox').first());
await shot(page, 'm22-new-customer-filled');
const submit = page.getByRole('button', { name: /create|continue|proposal/i }).last();
prop.createButton = await rect(submit); prop.createLabel = (await submit.textContent()).trim();
await submit.click();
await page.waitForURL(/\/dashboard\/proposals\/new/, { timeout: 20000 });
await sleep(3500);
await dismissBanners(page);
prop.url = page.url().replace(/[0-9a-f-]{36}/g, '<id>');
// rects + values of the pre-loaded lines (first line = Weekly Mowing)
const qty = page.locator('input[type="number"]').first();
prop.banner = await rect(page.locator('text=/lawn measured at/i').first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]'));
prop.bannerText = (await page.locator('text=/lawn measured at/i').first().innerText()).trim();
prop.qty = { rect: await rect(qty), value: await qty.inputValue() };
const visit = page.locator('text=/\\/ visit/').first().locator('xpath=..');
prop.visit = { rect: await rect(visit), text: (await visit.innerText()).replace(/\s+/g, ' ').trim() };
prop.lines = await page.evaluate(() => [...document.querySelectorAll('input')].filter((i) => i.type === 'text' && i.value && !i.placeholder?.includes('Search')).map((i) => i.value));
// production-rate hints under the lines (shown when finished jobs give the service a real pace)
prop.pace = await page.evaluate(() => [...document.querySelectorAll('[data-testid="actual-pace"]')]
  .map((el) => { const q = el.getBoundingClientRect(); return { text: el.textContent.replace(/\s+/g, ' ').trim(), rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } }; })
  .filter((x, i, all) => x.rect.w > 0 && all.findIndex((y) => y.text === x.text) === i));
await shot(page, 'p01-lines');
await shot(page, 'p01-lines-full', { fullPage: true });
const totals = page.locator('text=/annual contract value/i').last().locator('xpath=ancestor::*[contains(@class,"rounded")][1]');
await totals.scrollIntoViewIfNeeded(); await sleep(500);
prop.totals = { rect: await rect(totals), text: (await totals.innerText()).replace(/\s+/g, ' ').trim() };
const review = page.getByRole('button', { name: /^review$/i });
prop.reviewButton = await rect(review);
await shot(page, 'p02-totals');
await review.click(); await sleep(2500);
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(400);
prop.reviewText = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 1800);
prop.annual = await rect(page.locator('text=/^annual value$/i').first().locator('xpath=..'));
// every priced line on the review step: service, how often, quantity × rate, price a visit
prop.rows = await page.evaluate(() => [...document.querySelectorAll('table tbody tr')].map((tr) => {
  const q = tr.getBoundingClientRect();
  return { text: tr.innerText.replace(/\s+/g, ' ').trim(), rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } };
}));
prop.actualMargin = await page.evaluate(() => { const el = document.querySelector('[data-testid="actual-margin"]'); if (!el) return null; const q = el.getBoundingClientRect(); return { text: el.innerText.replace(/\s+/g, ' ').trim(), rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } }; });
prop.perVisit = await rect(page.locator('text=/^total per visit$/i').first().locator('xpath=..')).catch(() => null);
prop.margin = await page.evaluate(() => { const el = [...document.querySelectorAll('p, h3, div')].find((x) => /^profit margin$/i.test(x.textContent.trim())); if (!el) return null; const c = el.closest('[class*="rounded"]') ?? el.parentElement; const q = c.getBoundingClientRect(); return { text: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 400), rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } }; });
await shot(page, 'p03-review');
await shot(page, 'p03-review-full', { fullPage: true });
// ── send it → share link → the customer signs on their own phone ─────────────
const send = page.getByRole('button', { name: /send to client/i });
await send.scrollIntoViewIfNeeded(); await sleep(400);
prop.sendButton = await rect(send);
await shot(page, 'p03b-send');
await send.click();
await page.waitForURL(/\/dashboard\/proposals\/[0-9a-f-]{36}$/, { timeout: 30000 }); await sleep(3500); await dismissBanners(page);
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(300);
const link = page.getByRole('button', { name: /create link/i });
prop.linkButton = await rect(link);
prop.detailText = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 500);
await shot(page, 'p04-detail');
const shared = page.waitForResponse((r) => r.request().method() === 'POST' && /share|link|public/i.test(r.url()), { timeout: 20000 });
await link.click();
const linkUrl = (await (await shared).json()).url;
const token = linkUrl.match(/\/p\/([a-f0-9]{32})/)[1];
await sleep(900);
const toast = page.getByText(/public link/i).first();
prop.linkToast = { rect: await rect(toast).catch(() => null), text: (await toast.textContent().catch(() => '')).trim().replace(token, '…') };
await shot(page, 'p05-link');

const cctx = await phone(b, { clock: '07:40' }); const cu = await cctx.newPage();
await cu.goto(`/p/${token}`); await sleep(3500);          // local app only: never the copied production-style host
const q = { text: (await cu.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 900) };
q.pageHeight = await cu.evaluate(() => document.documentElement.scrollHeight);
await shot(cu, 'q01-proposal');
await shot(cu, 'q01-proposal-long', { fullPage: true });
const pad = cu.locator('canvas').first();
await pad.scrollIntoViewIfNeeded(); await sleep(500);
const nameBox = cu.getByPlaceholder(/type your full name/i);
const accept = cu.getByRole('button', { name: /accept & sign/i });
await accept.scrollIntoViewIfNeeded(); await sleep(500);
q.scrollY = await cu.evaluate(() => window.scrollY);
const pr = await rect(pad);
q.pad = pr; q.name = await rect(nameBox); q.accept = await rect(accept);
await shot(cu, 'q02-sign-0');
const sig = [[0.08, 0.60], [0.14, 0.28], [0.19, 0.74], [0.25, 0.34], [0.30, 0.62], [0.38, 0.46], [0.44, 0.66], [0.52, 0.38], [0.60, 0.62], [0.70, 0.42], [0.80, 0.58], [0.92, 0.46]];
await cu.mouse.move(pr.x + pr.w * sig[0][0], pr.y + pr.h * sig[0][1]); await cu.mouse.down();
for (const [fx, fy] of sig.slice(1)) { await cu.mouse.move(pr.x + pr.w * fx, pr.y + pr.h * fy, { steps: 6 }); await sleep(30); }
await cu.mouse.up(); await sleep(500);
q.signaturePath = sig;
await shot(cu, 'q02-sign-1');
q.typing = await typeFrames(cu, nameBox, 'Dana Whitfield', 'q03-type', { every: 2, pad: { x: -4, y: -4, w: 8, h: 8 } });
await shot(cu, 'q03-signed');
await accept.click();
await cu.getByText(/accepted|thank you/i).first().waitFor({ timeout: 20000 }); await sleep(1500);
q.acceptedText = (await cu.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400);
q.acceptedScroll = await cu.evaluate(() => window.scrollY);
await shot(cu, 'q04-accepted');
await cu.evaluate(() => window.scrollTo(0, 0)); await sleep(400);
await shot(cu, 'q04-accepted-top');
record('customer', q);

// back in the office: the proposal now reads Accepted, with who signed
await page.reload(); await sleep(3500);
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(300);
const trail = page.getByText(/signed by/i).first();
prop.accepted = { text: (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 600), trail: await rect(trail).catch(() => null) };
prop.statusBadge = await rect(page.getByText(/^accepted$/i).first()).catch(() => null);
await shot(page, 'p06-accepted');
await shot(page, 'p06-accepted-full', { fullPage: true });
record('proposal', prop);
console.log(JSON.stringify(prop).slice(0, 3500));
report(); await b.close();
