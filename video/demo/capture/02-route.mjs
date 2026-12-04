// Route day on the real app: auto-load the day → Optimize → Dispatch → the crew's phone → Get Directions → the office alert.
//
//   node 02-route.mjs --booked   first pass: dispatch the day exactly as it was booked and read what the crew app
//                                shows for it (minutes and miles per stop). Gives the film its honest "before".
//                                Re-seed afterwards (the pass changes the day).
//   node 02-route.mjs            the film pass: Optimize is pressed for real. The route engine's answer is cached
//                                by request body (cache/ors-*.json), so retakes do not spend credits.
import { launch, desktop, phone, login, shot, rect, record, mapSettled, report, sleep, dismissBanners, net } from './lib.mjs';

const BOOKED = process.argv.includes('--booked');
const pre = BOOKED ? 'b' : '';                       // booked-pass shots are rb-*/cb-*, film shots r-*/c-*
const b = await launch();
const ctx = await desktop(b, { clock: '07:10' }); const page = await ctx.newPage();
await login(page, 'dispatch');
await page.goto('/dashboard/routes/new'); await mapSettled(page, 1500); await dismissBanners(page);
await page.goto('/dashboard/routes/new'); await mapSettled(page, 2500);

const readStops = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="stop-client-name"]')].map((el) => {
  const card = el.closest('.group'); const q = card.getBoundingClientRect();
  const drive = card.innerText.match(/\+(\d+)m drive/);
  return { name: el.textContent.trim(), drive: drive ? Number(drive[1]) : 0, rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } };
}));
const readBar = () => page.evaluate(() => {
  const el = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'drive');
  const bar = el.parentElement.parentElement; const q = bar.getBoundingClientRect();
  return { text: bar.innerText.replace(/\s+/g, ' ').trim(), rect: { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) } };
});
const readMarkers = () => page.evaluate(() => [...document.querySelectorAll('.mapboxgl-marker')].map((m) => {
  const q = m.getBoundingClientRect(); return { n: m.innerText.trim(), x: Math.round(q.x + q.width / 2), y: Math.round(q.y + q.height / 2) };
}).filter((m) => /^\d+$/.test(m.n)));
const state = async () => ({ stops: await readStops(), bar: await readBar(), markers: await readMarkers() });

const r = { date: new Date().toISOString().slice(0, 10) };
const crewChip = page.getByRole('button', { name: /mateo/i });
r.crewChip = await rect(crewChip);
await shot(page, `r${pre}00-empty`);
await crewChip.click(); await sleep(600);
const auto = page.getByRole('button', { name: /auto-load all jobs scheduled/i });
r.autoLoad = await rect(auto);
await shot(page, `r${pre}01-crew-picked`);
await auto.click();
await page.getByTestId('stop-client-name').first().waitFor({ timeout: 30000 });
await sleep(7000);
r.before = await state();
r.map = await rect(page.locator('canvas.mapboxgl-canvas'));
const optimize = page.getByRole('button', { name: /optimize route/i });
const dispatch = page.getByRole('button', { name: /^dispatch$/i });
r.optimize = await rect(optimize); r.dispatch = await rect(dispatch);
await shot(page, `r${pre}02-before`);
console.log('before:', r.before.bar.text, '|', r.before.stops.map((s) => s.name).join(' → '));

if (!BOOKED) {
  await optimize.click();
  await shot(page, 'r03-optimizing');
  const toast = page.getByText(/route optimized|optimization service unavailable/i).first();
  await toast.waitFor({ timeout: 60000 });
  r.toast = (await toast.textContent()).trim();
  if (!/route optimized/i.test(r.toast)) {
    record('route', { ...r, optimized: false });
    console.error(`\nOPTIMIZE FAILED in the app: "${r.toast}". The film must not be finished without a real optimized route.`);
    report(); await b.close(); process.exit(3);
  }
  await sleep(600);
  r.toastRect = await rect(toast);
  await shot(page, 'r04-toast');
  await sleep(6500);                                  // toast gone, geometry redrawn
  r.after = await state();
  await shot(page, 'r05-after');
  console.log('after: ', r.after.bar.text, '|', r.after.stops.map((s) => s.name).join(' → '), '|', r.toast);
}

await dispatch.click();
await page.waitForURL(/\/dashboard\/routes\/[0-9a-f-]{36}/, { timeout: 30000 });
await sleep(4500);
r.dispatchedText = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 600);
await shot(page, `r${pre}06-dispatched`);

// ── the crew lead's phone ─────────────────────────────────────────────────────
const pctx = await phone(b, { clock: '07:20' }); const cp = await pctx.newPage();
cp.on('popup', (p) => p.close().catch(() => {}));     // "Get Directions" hands off to the maps app: keep the capture in the app
await login(cp, 'crew'); await cp.goto('/today'); await sleep(3500);
const install = cp.locator('div:has-text("Install TLC app")').last().locator('button').last();
if (await install.isVisible().catch(() => false)) { await install.click(); await sleep(400); }
const c = {};
const start = cp.getByRole('button', { name: /start my day/i });
c.start = await rect(start);
c.brief = (await cp.locator('main, body').first().innerText()).replace(/\n+/g, ' | ').slice(0, 500);
await shot(cp, `c${pre}01-brief`);
await start.click(); await sleep(3500);
c.list = await cp.evaluate(() => [...document.querySelectorAll('[data-job-id]')].map((card) => {
  const t = card.innerText.replace(/\s+/g, ' ');
  const d = t.match(/(\d+) min from (?:HQ|previous)(?: · ([\d.]+) mi)?/);
  const q = card.getBoundingClientRect();
  return { stop: t.match(/Stop (\d+) of (\d+)/i)?.[0] ?? '', name: card.querySelector('p.font-medium')?.textContent.trim() ?? '', minutes: d ? Number(d[1]) : 0, miles: d && d[2] ? Number(d[2]) : 0, y: Math.round(q.y + window.scrollY), h: Math.round(q.height) };
}));
c.minutes = c.list.reduce((s, x) => s + x.minutes, 0);
c.miles = Math.round(c.list.reduce((s, x) => s + x.miles, 0) * 10) / 10;
c.header = await rect(cp.locator('header').first());
c.nav = await rect(cp.locator('nav').last());
c.pageHeight = await cp.evaluate(() => document.documentElement.scrollHeight);
await shot(cp, `c${pre}02-list`);
await shot(cp, `c${pre}02-list-long`, { fullPage: true });
const dir = cp.getByRole('button', { name: /get directions/i }).first();
c.directions = await rect(dir);
await dir.click(); await sleep(5000);
const badge = cp.locator('[data-job-id]').first().getByText(/en route/i).first();
c.enRouteBadge = await rect(badge); c.enRouteText = (await badge.textContent()).trim();
await shot(cp, `c${pre}03-en-route`);
console.log(`crew list: ${c.list.length} stops · ${c.minutes} min · ${c.miles} mi · first card now "${c.enRouteText}"`);

// ── back in the office: Today's Run shows the stop as En Route ───────────────
await page.goto('/dashboard'); await sleep(4000); await dismissBanners(page);
const row = page.locator('tr, a, div[role="row"]').filter({ hasText: c.list[0].name }).filter({ hasText: /en route/i }).last();
const o = { row: await rect(row), rowText: (await row.innerText()).replace(/\s+/g, ' ').trim() };
o.badge = await rect(row.getByText(/en route/i).first());
await shot(page, `o${pre}01-home`);
console.log('office row:', o.rowText);

if (BOOKED) record('route', { booked: { date: r.date, bar: r.before.bar.text, minutes: c.minutes, miles: c.miles, list: c.list, crew: c, office: o, before: r.before, map: r.map, optimize: r.optimize, dispatch: r.dispatch, crewChip: r.crewChip, autoLoad: r.autoLoad } });
else record('route', { ...r, optimized: true, crew: c, office: o, orsLiveCalls: net.orsLive, orsCachedCalls: net.orsCached });
report(); await b.close();
