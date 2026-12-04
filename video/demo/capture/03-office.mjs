// The rest of the office, and the customer's side: schedule, records, money, hours, chemical log,
// analytics, profitability, customer portal. Run after 01-measure and 02-route on the same seeded day.
import { launch, desktop, phone, login, shot, rect, record, report, sleep, dismissBanners, typeFrames } from './lib.mjs';

const b = await launch();
const ctx = await desktop(b, { clock: '07:45' }); const page = await ctx.newPage();
await login(page, 'owner');
const out = {};
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const grab = async (key, loc) => { out[key] = { rect: await rect(loc).catch(() => null), text: await text(loc) }; return out[key]; };
const open = async (path, wait = 3000) => { await page.goto(path); await sleep(wait); await dismissBanners(page); await page.evaluate(() => window.scrollTo(0, 0)); await sleep(300); };
const section = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '—', e.message.split('\n')[0]); } };
const card = (label) => page.getByText(label, { exact: false }).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]');

await section('schedule', async () => {
  await open('/dashboard/schedule?view=week', 3500);
  await grab('schedToday', page.locator('text=/^Fri$|^Mon$|^Tue$|^Wed$|^Thu$|^Sat$|^Sun$/').nth(4));
  await grab('schedMonthBtn', page.getByRole('button', { name: /^month$/i }));
  out.schedText = (await text(page.locator('main'))).slice(0, 300);
  await shot(page, 's01-week');
});

await section('records', async () => {
  await open('/dashboard/clients'); out.clientsText = (await text(page.locator('main'))).slice(0, 200); await shot(page, 'k01-clients');
  await open('/dashboard/services'); await shot(page, 'k02-services');
  await open('/dashboard/templates'); await shot(page, 'k03-templates');
  await open('/dashboard/forms'); await grab('formsCount', page.getByText(/submissions/i).first()); await shot(page, 'k04-forms');
  await open('/dashboard/crews'); await shot(page, 'k05-crews');
});

await section('invoices', async () => {
  await open('/dashboard/invoices');
  await grab('invOutstanding', card('Outstanding')); await grab('invOverdue', card('Overdue')); await grab('invPaidMonth', card('Paid This Month'));
  const chip = page.getByRole('button', { name: /^overdue/i }).first();
  await grab('invOverdueChip', chip);
  await shot(page, 'i01-invoices');
  await chip.click(); await sleep(1500);
  const view = page.getByRole('link', { name: /^view$/i }).first();
  await grab('invView', view); await grab('invRow', view.locator('xpath=ancestor::tr[1]'));
  await shot(page, 'i02-overdue');
  await view.click(); await page.waitForURL(/\/dashboard\/invoices\/[0-9a-f-]{36}/, { timeout: 20000 }); await sleep(3000);
  const pay = page.getByRole('button', { name: /record payment/i });
  await grab('invPayBtn', pay); await grab('invBalance', page.getByText(/balance due/i).first().locator('xpath=..'));
  out.invoiceText = (await text(page.locator('main'))).slice(0, 500);
  await shot(page, 'i03-invoice');
  await pay.click(); await sleep(1200);
  out.payDialogText = (await text(page.getByRole('dialog').first())).slice(0, 400);
  await grab('payDialog', page.getByRole('dialog').first());
  await shot(page, 'i04-pay-dialog');
  const save = page.getByRole('dialog').getByRole('button', { name: /record|save|add payment/i }).last();
  await grab('paySave', save);
  await save.click(); await sleep(3500);
  out.invoicePaidText = (await text(page.locator('main'))).slice(0, 500);
  await grab('invPaidBadge', page.getByText(/^paid$/i).first());
  await shot(page, 'i05-paid');
});

await section('billing', async () => {
  await open('/dashboard/billing');
  await grab('qbExport', page.getByText(/quickbooks export/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('arAging', page.getByText(/ar aging/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('billOutstanding', card('Outstanding'));
  await shot(page, 'i06-billing');
});

await section('timesheets', async () => {
  await open('/dashboard/timesheets');
  await grab('tsFlag', page.getByText(/outside the site radius/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('tsCsv', page.getByRole('button', { name: /payroll csv/i }));
  const row = page.getByText('Mateo Ruiz').first();
  await grab('tsRow', row.locator('xpath=ancestor::*[self::button or contains(@class,"rounded")][1]'));
  out.tsText = (await text(page.locator('main'))).slice(0, 500);
  await shot(page, 't01-timesheets');
  await row.click(); await sleep(1200);
  await shot(page, 't02-open');
});

await section('chemicals', async () => {
  await open('/dashboard/chemicals');
  await grab('chemExport', page.getByRole('button', { name: /export wsda csv/i }));
  await grab('chemFirst', page.getByText(/basin green|clearfield/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  out.chemText = (await text(page.locator('main'))).slice(0, 400);
  await shot(page, 'x01-chemicals');
  await page.getByRole('tab', { name: /products/i }).click(); await sleep(1200); await shot(page, 'x02-products');
  await page.getByRole('tab', { name: /licenses/i }).click(); await sleep(1200); await shot(page, 'x03-licenses');
});

await section('analytics', async () => {
  await open('/dashboard/analytics', 4500);
  await grab('anRevenue', page.getByText(/revenue — last 12 months/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('anStatus', page.getByText(/job status/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('anCrew', page.getByText(/^crew performance$/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  out.anText = (await text(page.locator('main'))).slice(0, 400);
  await shot(page, 'a01-analytics');
  await shot(page, 'a01-analytics-long', { fullPage: true });
  await open('/dashboard/profitability', 3500);
  await grab('prTop', page.getByText(/most profitable clients/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('prLoss', page.getByText(/loss-making clients/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('prCrew', page.getByText(/crew profitability/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await grab('prMonth', page.getByText(/average profit margin by month/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]'));
  await shot(page, 'a02-profit');
});

await section('production', async () => {
  await open('/dashboard/production', 4000);
  await grab('prodBasis', page.getByTestId('production-basis'));
  out.prodCards = await page.evaluate(() => [...document.querySelectorAll('[data-testid="production-service"]')].map((c) => {
    const box = (el) => { const q = el.getBoundingClientRect(); return { x: Math.round(q.x), y: Math.round(q.y), w: Math.round(q.width), h: Math.round(q.height) }; };
    const rate = c.querySelector('[data-testid="production-rate"]');
    return { service: c.getAttribute('data-service'), rect: box(c), rate: rate ? { text: rate.innerText.trim(), rect: box(rate) } : null,
      crews: [...c.querySelectorAll('[data-testid="production-crew-row"]')].map((r) => ({ text: r.innerText.replace(/\s+/g, ' ').trim(), rect: box(r) })),
      text: c.innerText.replace(/\s+/g, ' ').trim().slice(0, 400) };
  }));
  await shot(page, 'n01-production');
  await shot(page, 'n01-production-full', { fullPage: true });
});

await section('job costing', async () => {
  await open('/dashboard/jobs');
  await page.getByRole('button', { name: /^complete$/i }).first().click(); await sleep(1500);
  await page.getByText('Island View Business Center').first().click();
  await page.waitForURL(/\/dashboard\/jobs\/[0-9a-f-]{36}/, { timeout: 20000 }); await sleep(3000);
  const costing = page.getByText(/^costing$/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]');
  await costing.scrollIntoViewIfNeeded(); await sleep(400);
  await page.evaluate(() => window.scrollBy(0, -80)); await sleep(300);
  await grab('costing', costing);
  await grab('costMargin', page.getByText(/profit margin/i).first().locator('xpath=..'));
  await shot(page, 'j01-costing');
});

await section('portal inbox', async () => {
  await open('/dashboard/portal-admin', 3500);
  await grab('poRequests', card('Open requests')); await grab('poIssues', card('Open issues'));
  await grab('poActivity', page.getByText(/pending activity/i).first().locator('xpath=following-sibling::*[1]'));
  await shot(page, 'u01-portal');
  const convo = page.getByText('Quinault Greens HOA').last();
  await grab('poConvo', convo);
  await convo.click(); await sleep(1500);
  await shot(page, 'u02-thread');
  const box = page.getByPlaceholder(/message|reply|type/i).last();
  await grab('poBox', box);
  out.poTyping = await typeFrames(page, box, 'Glad to hear it, Wes. See you Friday.', 'u03-type', { every: 3, pad: { x: -4, y: -4, w: 8, h: 8 } });
  const sendBtn = box.locator('xpath=ancestor::*[self::form or self::div][1]').getByRole('button').last();
  await grab('poSend', sendBtn);
  await sendBtn.click(); await sleep(2500);
  // the thread is a scrolling box: wheel down to the newest message
  const sr = out.poBox.rect; await page.mouse.move(sr.x + 100, sr.y - 120); await page.mouse.wheel(0, 2000); await sleep(900);
  out.poThreadText = (await text(page.getByText(/see you friday/i).first())).slice(0, 80);
  await shot(page, 'u04-replied');
});

// ── the customer's side, on their phone ──────────────────────────────────────
const cctx = await phone(b, { clock: '07:50' }); const cu = await cctx.newPage();
await section('customer portal', async () => {
  await login(cu, 'customer'); await sleep(2500);
  await cu.goto('/portal'); await sleep(3000);
  out.portalHome = (await cu.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400);
  out.portalNext = { rect: await rect(cu.getByText(/next service/i).first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]')) };
  await shot(cu, 'v01-portal');
  await cu.goto('/portal/messages'); await sleep(3000); await shot(cu, 'v02-messages');
  await cu.goto('/portal/invoices'); await sleep(3000); await shot(cu, 'v03-invoices');
  await cu.goto('/portal/jobs'); await sleep(3000); await shot(cu, 'v04-jobs');
});

record('office', out);
console.log(JSON.stringify(out).slice(0, 2500));
report(); await b.close();
