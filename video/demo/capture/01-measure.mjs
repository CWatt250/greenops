// Measure → proposal, on the real app. Usage: node 01-measure.mjs [--until plaza]
import { launch, desktop, login, shot, rect, record, mapSettled, report, sleep, dismissBanners } from './lib.mjs';
const UNTIL = process.argv.includes('--until') ? process.argv[process.argv.indexOf('--until') + 1] : null;
const b = await launch(); const ctx = await desktop(b); const page = await ctx.newPage();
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
  await search.pressSequentially('Knight St, Richland', { delay: 40 });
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
].map((s) => ({ ...s, pts: s.pts.map(([x, y]) => [x, y + DY]) }));

const areaTool = page.getByRole('button', { name: /polygon — measure area/i }).first();
const meas = { areaTool: await rect(areaTool), shapes: [] };
const readTotals = async () => page.evaluate(() => {
  const card = [...document.querySelectorAll('p')].find((p) => /total turf/i.test(p.textContent))?.parentElement?.parentElement;
  return card ? card.innerText.replace(/\s+/g, ' ').trim() : null;
});
for (const s of SHAPES) {
  await areaTool.click(); await sleep(400);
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
  if (s.type !== 'turf') {
    await popup.getByRole('combobox').click(); await sleep(300);
    await page.getByRole('option', { name: s.type === 'bed' ? /^bed$/i : /^hardscape$/i }).click(); await sleep(300);
  }
  await sleep(300);
  await shot(page, `m11-${s.key}-popup`);
  await popup.getByRole('button', { name: /close/i }).click(); await sleep(600);
  await shot(page, `m12-${s.key}-done`);
  meas.shapes.push({ key: s.key, label: s.label, type: s.type, pts: s.pts, suggested: before.label, popup: before.popup, totals: await readTotals() });
  console.log(s.key, '→', meas.shapes.at(-1).totals);
}
meas.generate = await rect(page.getByRole('button', { name: /generate proposal from this measurement/i }));
meas.summary = await rect(page.locator('p', { hasText: /^total turf$/i }).first().locator('xpath=../..'));
record('measure', meas);
await shot(page, 'm20-measured');
if (UNTIL === 'measured') { report(); await b.close(); process.exit(0); }

// ── measurement → new customer → proposal ────────────────────────────────────
const PROSPECT = 'Parkside Plaza Association';
await page.getByRole('button', { name: /generate proposal from this measurement/i }).click();
const nameInput = page.locator('#cnm-name');
await nameInput.waitFor({ timeout: 8000 }); await sleep(500);
await shot(page, 'm21-new-customer');
await nameInput.pressSequentially(PROSPECT, { delay: 25 });
await sleep(300);
const prop = { nameInput: await rect(nameInput) };
await shot(page, 'm22-new-customer-filled');
const submit = page.getByRole('button', { name: /create|continue|proposal/i }).last();
prop.createButton = await rect(submit); prop.createLabel = (await submit.textContent()).trim();
await submit.click();
await page.waitForURL(/\/dashboard\/proposals\/new/, { timeout: 20000 });
await sleep(3500);
await dismissBanners(page);
prop.url = page.url().replace(/[0-9a-f-]{36}/g, '<id>');
await shot(page, 'p01-lines');
await shot(page, 'p01-lines-full', { fullPage: true });
prop.text = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 2500);
record('proposal', prop);
console.log(JSON.stringify(prop).slice(0, 3000));
report(); await b.close();
