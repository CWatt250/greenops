// Route day: auto-load → (optimize) → dispatch → crew phone. Usage: node 02-route.mjs [--no-optimize]
import { launch, desktop, phone, login, shot, rect, record, mapSettled, report, sleep, dismissBanners, net } from './lib.mjs';
const OPTIMIZE = !process.argv.includes('--no-optimize');
const b = await launch(); const ctx = await desktop(b, { clock: '07:10' }); const page = await ctx.newPage();
await login(page, 'dispatch');
await page.goto('/dashboard/routes/new'); await mapSettled(page, 1500); await dismissBanners(page);
await page.goto('/dashboard/routes/new'); await mapSettled(page, 2500);
const r = {};
const crewChip = page.getByRole('button', { name: /mateo/i });
r.crewChip = await rect(crewChip);
await shot(page, 'r00-empty');
await crewChip.click(); await sleep(600);
const auto = page.getByRole('button', { name: /auto-load all jobs scheduled/i });
r.autoLoad = await rect(auto);
await shot(page, 'r01-crew-picked');
await auto.click();
await page.getByTestId('stop-client-name').first().waitFor({ timeout: 30000 });
await sleep(7000);
const readStops = async () => page.evaluate(() => [...document.querySelectorAll('[data-testid="stop-client-name"]')].map((el) => {
  const card = el.closest('.group'); return card ? card.innerText.replace(/\s+/g, ' ').trim() : el.textContent;
}));
const readBar = async () => page.evaluate(() => {
  const el = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'drive');
  return el ? el.parentElement.parentElement.innerText.replace(/\s+/g, ' ').trim() : null;
});
const readMarkers = async () => page.evaluate(() => [...document.querySelectorAll('.mapboxgl-marker')].map((m) => {
  const q = m.getBoundingClientRect(); return { n: m.innerText.trim(), x: Math.round(q.x + q.width / 2), y: Math.round(q.y + q.height / 2) };
}));
r.before = { stops: await readStops(), bar: await readBar(), markers: await readMarkers() };
r.map = await rect(page.locator('canvas.mapboxgl-canvas'));
r.optimize = await rect(page.getByRole('button', { name: /optimize route/i }));
r.dispatch = await rect(page.getByRole('button', { name: /^dispatch$/i }));
await shot(page, 'r02-before');
console.log(JSON.stringify(r.before, null, 0).slice(0, 2500));
record('route', r);
report(); await b.close();
