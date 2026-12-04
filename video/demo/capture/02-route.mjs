// Route day on the real app: auto-load the day → Optimize → Dispatch → the crew's phone → Get Directions → the office alert.
//
//   node 02-route.mjs --booked   first pass: dispatch the day exactly as it was booked and read what the crew app
//                                shows for it (minutes and miles per stop). Gives the film its honest "before".
//                                Re-seed afterwards (the pass changes the day).
//   node 02-route.mjs            the film pass: Optimize is pressed for real. The route engine's answer is cached
//                                by request body (cache/ors-*.json), so retakes do not spend credits.
import { launch, desktop, phone, login, shot, rect, record, mapSettled, report, sleep, dismissBanners, typeFrames, net } from './lib.mjs';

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

// ── back in the office: the live Dispatch board shows the stop as En Route ───
await page.goto('/dashboard/crew'); await sleep(4000); await dismissBanners(page);
const o = { boardText: (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 700) };
const enr = page.getByText(/^en route$/i).first();
o.badge = await rect(enr).catch(() => null);
await shot(page, `o${pre}01-board`);
console.log('office board:', o.boardText.slice(0, 260));

// ── film pass only: the first stop, worked from the phone ────────────────────
// job page → pre-job safety check → clock in on site → complete with a note and a signature
const j = {};
if (!BOOKED) {
  // where each of Mateo's stops is (same pins as the seed), so the clock-in happens on site
  const SITES = { 'Cedar Hollow HOA': [46.20465, -119.12024], 'Summit Ridge Community Church': [46.2028, -119.2531], 'Riverbend Commons': [46.2227, -119.14134],
    'Southgate Fellowship': [46.18704, -119.17104], 'Gage Point Business Park': [46.22769, -119.25319], 'Orchard Grove Office Park': [46.19386, -119.18284],
    'Quinault Greens HOA': [46.22519, -119.20153], 'Broadmoor Village HOA': [46.21657, -119.254], 'Clearwater Plaza': [46.20882, -119.21878] };
  const first = c.list[0].name;
  const details = cp.getByText(/job details/i).first();
  j.detailsButton = await rect(details); j.first = first;
  await details.click(); await cp.waitForURL(/\/job\//, { timeout: 20000 }); await sleep(3500);
  const clockIn = cp.getByRole('button', { name: /clock in/i });
  j.clockIn = await rect(clockIn);
  j.notice = await rect(cp.getByText(/pre-job form/i).first().locator('xpath=ancestor::div[contains(@class,"rounded-md")][1]')).catch(() => null);
  j.measureLink = await rect(cp.getByText(/measure this property/i).first());
  j.chemLink = await rect(cp.getByText(/log chemical application/i).first());
  await shot(cp, 'c04-job');
  const formBtn = cp.getByRole('button', { name: /pre-job safety check/i });
  await formBtn.scrollIntoViewIfNeeded(); await sleep(500);
  j.formButton = await rect(formBtn);
  await shot(cp, 'c04b-job-forms');
  await formBtn.click(); await sleep(1200);
  const boxes = cp.getByRole('switch');
  j.boxes = [];
  await shot(cp, 'c05-form-0');
  for (let i = 0; i < 3; i++) {
    const box = boxes.nth(i);
    j.boxes.push(await rect(box));
    await box.click(); await sleep(450);
    await shot(cp, `c05-form-${i + 1}`);
  }
  const submitForm = cp.getByRole('button', { name: /^submit$/i });
  j.formSubmit = await rect(submitForm);
  await submitForm.click(); await sleep(2500);
  await shot(cp, 'c05-form-sent');
  // The job screen only re-checks the pre-job forms when it is opened again, so reopen it (as a crew lead has to).
  await cp.reload(); await sleep(3500);
  await cp.evaluate(() => window.scrollTo(0, 0)); await sleep(500);
  j.clockInReady = await rect(clockIn);
  await shot(cp, 'c06-ready');
  const [lat, lng] = SITES[first] ?? [46.2116, -119.1735];
  await pctx.setGeolocation({ latitude: lat, longitude: lng });
  await clockIn.click();
  const clockOut = cp.getByRole('button', { name: /clock out/i });
  await clockOut.waitFor({ timeout: 20000 }).catch(async () => {
    // off-site prompt (only if the first stop is not in SITES): confirm like a crew lead would
    await cp.getByRole('button', { name: /clock in anyway|yes|confirm/i }).first().click(); await clockOut.waitFor({ timeout: 15000 });
  });
  await sleep(1500);
  j.statusText = (await cp.locator('main, body').first().innerText()).replace(/\n+/g, ' | ').slice(0, 260);
  const completeBtn = cp.getByRole('button', { name: /^complete$/i });
  j.complete = await rect(completeBtn);
  await shot(cp, 'c07-clocked');
  await completeBtn.click(); await cp.waitForURL(/\/complete\//, { timeout: 20000 }); await sleep(2500);
  await shot(cp, 'c08-complete');
  const notes = cp.getByPlaceholder(/any notes about the job/i);
  j.notes = await rect(notes);
  j.noteTyping = await typeFrames(cp, notes, 'Lawn mowed, edges cut. Gate latched.', 'c08-note', { every: 3, pad: { x: -4, y: -4, w: 8, h: 8 } });
  const pad = cp.locator('canvas').last();
  // centre the pad on screen: at the very bottom it sits under the app's fixed bottom bar and cannot be signed
  await pad.evaluate((el) => el.scrollIntoView({ block: 'center' })); await sleep(900);
  let pr = await rect(pad);
  await shot(cp, 'c09-sign-0');
  // a quick signature, drawn stroke by stroke like a finger on glass
  const sig = [[0.10, 0.62], [0.16, 0.30], [0.21, 0.72], [0.27, 0.36], [0.33, 0.66], [0.40, 0.48], [0.47, 0.60], [0.55, 0.40], [0.63, 0.64], [0.72, 0.44], [0.82, 0.56], [0.90, 0.50]];
  const signerBox = cp.locator('#signer-name');
  for (let attempt = 0; attempt < 3; attempt++) {
    pr = await rect(pad);
    await cp.mouse.move(pr.x + pr.w * sig[0][0], pr.y + pr.h * sig[0][1]); await sleep(120); await cp.mouse.down(); await sleep(60);
    for (const [fx, fy] of sig.slice(1)) { await cp.mouse.move(pr.x + pr.w * fx, pr.y + pr.h * fy, { steps: 8 }); await sleep(40); }
    await cp.mouse.up(); await sleep(700);
    if (await signerBox.isVisible().catch(() => false)) break;   // the pad registered the stroke
    console.log('signature stroke not registered, drawing again');
  }
  j.signature = pr; j.signaturePath = sig;
  const signer = signerBox;
  await signer.waitFor({ timeout: 5000 });
  await signer.fill('Hana Sato'); await sleep(300);
  j.signer = await rect(signer);
  await shot(cp, 'c09-sign-1');
  const done = cp.getByTestId('complete-submit');
  await done.scrollIntoViewIfNeeded(); await sleep(400);
  j.submit = await rect(done); j.submitLabel = (await done.innerText()).trim();
  await shot(cp, 'c09-submit');
  await done.click(); await cp.waitForURL(/\/today/, { timeout: 30000 }); await sleep(4000);
  j.after = await cp.evaluate(() => [...document.querySelectorAll('[data-job-id]')].slice(0, 3).map((card) => card.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  await cp.evaluate(() => window.scrollTo(0, 0)); await sleep(400);
  await shot(cp, 'c10-today-done');
  await shot(cp, 'c10-today-done-long', { fullPage: true });
  console.log('after completing:', j.after.join(' ¦ '));
  // the office board again: the stop is now Complete
  await page.goto('/dashboard/crew'); await sleep(4500);
  o.boardDoneText = (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 500);
  o.chips = await rect(page.getByText(/jobs today/i).first().locator('xpath=ancestor::div[1]/..')).catch(() => null);
  o.doneBadge = await rect(page.getByText(/^complete$/i).first()).catch(() => null);
  await shot(page, 'o02-board-done');
  console.log('office board after:', o.boardDoneText.slice(0, 200));
}

if (BOOKED) record('route', { booked: { date: r.date, bar: r.before.bar.text, minutes: c.minutes, miles: c.miles, list: c.list, crew: c, office: o, before: r.before, map: r.map, optimize: r.optimize, dispatch: r.dispatch, crewChip: r.crewChip, autoLoad: r.autoLoad } });
else record('route', { ...r, optimized: true, crew: c, job: j, office: o, orsLiveCalls: net.orsLive, orsCachedCalls: net.orsCached });
report(); await b.close();
