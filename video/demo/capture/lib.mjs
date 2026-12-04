// Shared helpers for the demo-video capture scripts (Playwright, real app, local stack only).
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const SCREENS = join(HERE, 'screens');
export const CACHE = join(HERE, 'cache');
export const BASE = process.env.DEMO_BASE_URL ?? 'http://localhost:3100';
export const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo-Lawn-2026!';
export const USERS = {
  owner: 'owner@lawnwatt-demo.test',
  dispatch: 'dispatch@lawnwatt-demo.test',
  crew: 'mateo@lawnwatt-demo.test',
  customer: 'wes@lawnwatt-demo.test',
};
mkdirSync(SCREENS, { recursive: true });
mkdirSync(CACHE, { recursive: true });

if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) {
  throw new Error(`Capture runs against the local app only, got ${BASE}`);
}

// Hosts that must never be reached while capturing: the production database and
// every outbound message provider.
const FORBIDDEN = /supabase\.co|twilio\.com|resend\.com|sendgrid|fcm\.googleapis|push\.services\.mozilla|web\.push\.apple/i;
export const net = { forbidden: [], orsLive: 0, orsCached: 0, enRoute: 0 };

export async function launch() {
  return chromium.launch({ headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-webgl'] });
}

/** Today at HH:MM local: the film's office morning, whatever hour the capture really runs. */
export function todayAt(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(); d.setHours(h, m, 0, 0); return d;
}

export async function desktop(browser, { clock = '07:05', viewport = { width: 1920, height: 1080 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, baseURL: BASE });
  // Browser clock only (greeting, live clock). Dates stay real: the server decides what "today" is.
  if (clock) await ctx.clock.install({ time: todayAt(clock) });
  await guard(ctx);
  return ctx;
}

export async function phone(browser, { clock = '07:20', geo = { latitude: 46.2116, longitude: -119.1735 } } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, baseURL: BASE,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    geolocation: geo, permissions: ['geolocation'],
  });
  if (clock) await ctx.clock.install({ time: todayAt(clock) });
  // The "Install TLC app" banner was closed on this phone on an earlier visit (the app remembers it here).
  await ctx.addInitScript(() => { try { window.localStorage.setItem('tlc.pwa.install-dismissed-at', String(Date.now())); } catch {} });
  await guard(ctx);
  return ctx;
}

async function guard(ctx) {
  await ctx.route('**/*', async (route) => {
    const u = route.request().url();
    if (FORBIDDEN.test(u)) { net.forbidden.push(u); return route.abort(); }
    // The crew app hands the trip to the phone's maps app; never leave the app in a capture.
    if (/google\.com\/maps|maps\.apple\.com/.test(u)) return route.abort();
    return route.fallback();
  });
  // Route-engine answers are cached by request body so retakes cost nothing.
  await ctx.route('**/api/optimize-route', async (route) => {
    const body = route.request().postData() ?? '';
    const key = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const file = join(CACHE, `ors-${key}.json`);
    if (existsSync(file)) {
      net.orsCached++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: readFileSync(file, 'utf8') });
    }
    const res = await route.fetch();
    const text = await res.text();
    net.orsLive++;
    appendFileSync(join(CACHE, 'ors-live-calls.log'), `${new Date().toISOString()} ${key} HTTP ${res.status()}\n`);
    if (res.ok() && JSON.parse(text).ok) writeFileSync(file, text);
    return route.fulfill({ response: res, body: text });
  });
}

export async function login(page, who) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(USERS[who]);
  await page.getByLabel(/password/i).first().fill(PASSWORD);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

// ── manifest: every screenshot + the numbers and rects read from the real DOM ─
const MANIFEST = join(SCREENS, 'manifest.json');
export function manifest() { return existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {}; }
export function record(section, data) {
  const m = manifest(); m[section] = { ...(m[section] ?? {}), ...data };
  writeFileSync(MANIFEST, JSON.stringify(m, null, 1));
}
export async function shot(page, name, opts = {}) {
  const path = join(SCREENS, `${name}.png`);
  await page.screenshot({ path, animations: 'disabled', caret: 'hide', ...opts });
  return `${name}.png`;
}
/** CSS-pixel rect of a locator ({x,y,w,h}), for cursor targets and push-ins. */
export async function rect(locator) {
  const b = await locator.boundingBox();
  if (!b) return null;
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
}
/** Close the first-visit help banners the way a user does ("Got it"). */
export async function dismissBanners(page) {
  const got = page.locator('button:has-text("Got it")');
  await got.first().waitFor({ state: 'visible', timeout: 2500 }).catch(() => {});
  for (let i = 0; i < 4 && (await got.count()) > 0; i++) { await got.first().click(); await sleep(250); }
}
/**
 * Type into a field with real key presses and photograph just that strip after every `every` characters,
 * so the film can replay the typing. Returns { clip, frames:[{n, file}] } (clip in CSS px).
 */
export async function typeFrames(page, locator, text, name, { every = 2, pad = { x: 0, y: 0, w: 0, h: 0 }, delay = 40 } = {}) {
  const r = await rect(locator);
  const clip = { x: r.x + pad.x, y: r.y + pad.y, width: r.w + pad.w, height: r.h + pad.h };
  const frames = [];
  for (let i = 0; i < text.length; i++) {
    await locator.press(text[i] === ' ' ? 'Space' : text[i], { delay: 10 });
    await sleep(delay);
    if ((i + 1) % every === 0 || i === text.length - 1) {
      const file = `${name}-${String(i + 1).padStart(2, '0')}.png`;
      await page.screenshot({ path: join(SCREENS, file), clip, animations: 'disabled', caret: 'hide' });
      frames.push({ n: i + 1, file });
    }
  }
  return { clip: { x: clip.x, y: clip.y, w: clip.width, h: clip.height }, frames };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Wait until the Mapbox canvas has painted and tiles have settled. */
export async function mapSettled(page, extra = 1500) {
  await page.locator('canvas.mapboxgl-canvas').first().waitFor({ state: 'visible', timeout: 30_000 });
  await sleep(extra);
}
export function report() {
  console.log(JSON.stringify({ forbiddenRequests: net.forbidden.length, orsLive: net.orsLive, orsCached: net.orsCached }));
  if (net.forbidden.length) { console.error('FORBIDDEN HOSTS REQUESTED:', net.forbidden.slice(0, 5)); process.exitCode = 2; }
}
