// Survey pass: photograph every screen on the seeded demo data so we can pick what the film shows.
// Not used by the film itself. Shots land in screens/tour/ (git-ignored).
import { launch, desktop, phone, login, sleep, dismissBanners, report, SCREENS } from './lib.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
const OUT = join(SCREENS, 'tour'); mkdirSync(OUT, { recursive: true });
const b = await launch();
const ctx = await desktop(b, { clock: '07:05' }); const page = await ctx.newPage();
await login(page, 'owner');
const snap = async (p, name, full = false) => { await p.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 70, scale: 'css', fullPage: full, animations: 'disabled' }); };
const pages = ['', 'schedule', 'routes', 'crew', 'clients', 'jobs', 'templates', 'forms', 'crews', 'services', 'chemicals', 'measure', 'proposals', 'invoices', 'billing', 'timesheets', 'analytics', 'analytics/revenue', 'analytics/crew', 'analytics/clients', 'profitability', 'portal-admin', 'portal-admin/requests', 'portal-admin/complaints', 'settings', 'settings/logs', 'schedule?view=day', 'schedule?view=week', 'jobs/new', 'clients/new', 'invoices/new', 'proposals/new'];
for (const p of pages) {
  try {
    await page.goto(`/dashboard/${p}`, { timeout: 30000 }); await sleep(2500); await dismissBanners(page); await sleep(400);
    await snap(page, `d-${(p || 'home').replace(/[/?=]/g, '_')}`);
    console.log('ok', p || 'home', '|', (await page.locator('h1').first().textContent().catch(() => '')) ?? '');
  } catch (e) { console.log('FAIL', p, e.message.split('\n')[0]); }
}
// first detail page of each list
for (const [list, name] of [['clients', 'client'], ['jobs', 'job'], ['invoices', 'invoice'], ['proposals', 'proposal'], ['crews', 'crew'], ['routes', 'route']]) {
  try {
    await page.goto(`/dashboard/${list}`); await sleep(2000);
    const href = await page.evaluate((l) => [...document.querySelectorAll(`a[href^="/dashboard/${l}/"]`)].map((a) => a.getAttribute('href')).find((h) => /[0-9a-f-]{36}$/.test(h)), list);
    if (!href) { console.log('no detail link for', list); continue; }
    await page.goto(href); await sleep(3000); await dismissBanners(page);
    await snap(page, `d-${name}-detail`); await snap(page, `d-${name}-detail-full`, true);
    console.log('ok detail', href);
  } catch (e) { console.log('FAIL detail', list, e.message.split('\n')[0]); }
}
// crew phone
const pctx = await phone(b, { clock: '07:20' }); const cp = await pctx.newPage();
cp.on('popup', (p) => p.close().catch(() => {}));
await login(cp, 'crew'); await cp.goto('/today'); await sleep(3000);
await snap(cp, 'c-today', true);
const jobHref = await cp.evaluate(() => [...document.querySelectorAll('a[href^="/job/"]')].map((a) => a.getAttribute('href'))[0]);
console.log('crew job link', jobHref);
if (jobHref) { await cp.goto(jobHref); await sleep(3000); await snap(cp, 'c-job', true); await cp.goto(jobHref.replace('/job/', '/complete/')); await sleep(3000); await snap(cp, 'c-complete', true); }
for (const p of ['/dashboard', '/dashboard/measure', '/dashboard/routes', '/dashboard/schedule?view=day']) { await cp.goto(p); await sleep(3000); await snap(cp, `c-${p.replace(/[/?=]/g, '_')}`); }
// customer portal on a phone
const cctx = await phone(b, { clock: '07:30' }); const pp = await cctx.newPage();
await login(pp, 'customer'); await sleep(2500);
for (const p of ['/portal', '/portal/jobs', '/portal/invoices', '/portal/requests', '/portal/messages', '/portal/complaints']) { await pp.goto(p); await sleep(2500); await snap(pp, `p-${p.replace(/[/?=]/g, '_')}`, true); console.log('portal', p); }
report(); await b.close();
