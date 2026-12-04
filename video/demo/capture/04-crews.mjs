// Two crews, one optimize: mark mowing as a certified-crew service, certify Mateo's Crew for it, then
// optimize next Monday's unassigned visits across both crews. Run after 02-route (same seeded day).
import { launch, desktop, login, shot, rect, record, mapSettled, report, sleep, dismissBanners, net } from './lib.mjs';

const b = await launch();
const ctx = await desktop(b, { clock: '07:55' }); const page = await ctx.newPage();
await login(page, 'owner');
const g = {};
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

// 1. Services: Weekly Mowing → "Restrict to certified crews"
await page.goto('/dashboard/services'); await sleep(3000); await dismissBanners(page);
const card = page.getByText('Weekly Mowing', { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]');
const edit = card.getByRole('button', { name: /edit/i });
g.serviceCard = await rect(card); g.editButton = await rect(edit);
await shot(page, 'g01-services');
await edit.click(); await sleep(1000);
const box = page.locator('#svc-restricted');
await box.scrollIntoViewIfNeeded(); await sleep(300);
g.restrictBox = await rect(box.locator('xpath=ancestor::label[1]'));
await shot(page, 'g02-restrict-0');
await box.check(); await sleep(300);
await shot(page, 'g02-restrict-1');
const save = page.getByRole('dialog').getByRole('button', { name: /save|update/i }).last();
g.restrictSave = await rect(save);
await save.click(); await sleep(2000);
await shot(page, 'g03-restricted');

// 2. Crews: Mateo's Crew is certified for it
await page.goto('/dashboard/crews'); await sleep(2500); await dismissBanners(page);
await page.getByText("Mateo's Crew").first().click();
await page.waitForURL(/\/dashboard\/crews\/[0-9a-f-]{36}/, { timeout: 20000 }); await sleep(2500);
const cert = page.getByTestId('crew-certifications');
await cert.getByRole('checkbox').first().waitFor({ timeout: 10000 });
g.certCard = await rect(cert);
await shot(page, 'g04-crew-0');
const certBox = cert.getByRole('checkbox', { name: /weekly mowing/i });
g.certBox = await rect(certBox); g.certRow = await rect(certBox.locator('xpath=ancestor::li[1]'));
await certBox.click();                               // saves straight away
await page.waitForFunction(() => document.querySelector('[data-testid="crew-certifications"] input[type=checkbox]')?.checked, null, { timeout: 10000 });
await sleep(600);
g.certText = await text(cert);
await shot(page, 'g04-crew-1');

// 3. Routes: next Monday, both crews, one Optimize
await page.goto('/dashboard/routes/new'); await mapSettled(page, 2500); await dismissBanners(page);
const dateInput = page.locator('input[type="date"]').first();
const d = new Date(); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
const monday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
await dateInput.fill(monday); await sleep(800);
g.date = monday; g.dateInput = await rect(dateInput);
const all = page.getByRole('button', { name: /select all crews/i });
g.selectAll = await rect(all);
await shot(page, 'g05-route-empty');
await all.click(); await sleep(700);
const auto = page.getByRole('button', { name: /auto-load all jobs scheduled/i });
g.autoLoad = await rect(auto);
await shot(page, 'g06-crews-picked');
await auto.click();
await page.getByTestId('stop-client-name').first().waitFor({ timeout: 30000 });
await sleep(7000);
const readStops = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="stop-client-name"]')].map((el) => {
  const c = el.closest('.group'); const q = c.getBoundingClientRect();
  return { name: el.textContent.trim(), text: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 300), rect: { x: Math.round(q.x), y: Math.round(q.y + window.scrollY), w: Math.round(q.width), h: Math.round(q.height) } };
}));
const readMarkers = () => page.evaluate(() => [...document.querySelectorAll('.mapboxgl-marker')].map((m) => {
  const q = m.getBoundingClientRect(); const cs = getComputedStyle(m.firstElementChild ?? m);
  return { n: m.innerText.trim(), x: Math.round(q.x + q.width / 2), y: Math.round(q.y + q.height / 2), color: cs.backgroundColor };
}).filter((m) => /^\d+$/.test(m.n)));
g.before = { stops: await readStops(), markers: await readMarkers(), panel: (await text(page.locator('main'))).slice(0, 900) };
const optimize = page.getByRole('button', { name: /optimize routes/i }).first();
g.optimize = await rect(optimize);
await shot(page, 'g07-before');
await optimize.click();
await shot(page, 'g08-optimizing');
const toast = page.getByText(/routes optimized|optimization failed|no assignments/i).first();
await toast.waitFor({ timeout: 60000 });
await sleep(700);
const toastBox = toast.locator('xpath=ancestor::li[1]');
g.toast = { text: await text(toastBox), rect: await rect(toastBox).catch(() => null) };
await shot(page, 'g09-toast');
if (!/routes optimized/i.test(g.toast.text)) { record('crews', { ...g, optimized: false }); console.error('MULTI-CREW OPTIMIZE FAILED:', g.toast.text); report(); await b.close(); process.exit(3); }
await sleep(7500);
g.after = { stops: await readStops(), markers: await readMarkers(), panel: (await text(page.locator('main'))).slice(0, 1600) };
g.groups = await page.evaluate(() => [...document.querySelectorAll('h3, h4, p, div')].filter((el) => /crew/i.test(el.textContent) && /stop/i.test(el.textContent) && el.textContent.length < 90 && el.children.length <= 4)
  .map((el) => { const q = el.getBoundingClientRect(); return { text: el.textContent.replace(/\s+/g, ' ').trim(), rect: { x: Math.round(q.x), y: Math.round(q.y + window.scrollY), w: Math.round(q.width), h: Math.round(q.height) } }; })
  .filter((x, i, a) => x.rect.w > 0 && a.findIndex((y) => y.text === x.text) === i).slice(0, 8));
g.map = await rect(page.locator('canvas.mapboxgl-canvas'));
await shot(page, 'g10-after');
await shot(page, 'g10-after-full', { fullPage: true });
console.log('toast:', g.toast.text);
console.log('after:', g.after.panel.slice(0, 900));
record('crews', { ...g, optimized: true, orsLiveCalls: net.orsLive, orsCachedCalls: net.orsCached });
report(); await b.close();
