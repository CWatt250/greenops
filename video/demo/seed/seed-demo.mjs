#!/usr/bin/env node
/**
 * LawnWatt demo seed: a made-up company for the demo video.
 *
 *   node video/demo/seed/seed-demo.mjs            # wipe + reseed the demo company
 *   node video/demo/seed/seed-demo.mjs --wipe     # remove the demo company only
 *
 * LOCAL STACK ONLY. The script refuses to run unless the Supabase URL is
 * http://127.0.0.1 or http://localhost (the `supabase start` stack the e2e suite
 * uses). It reads SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from the environment
 * and falls back to .env.test (the local e2e config). It never reads .env.local
 * or .env.production, which hold the production project.
 *
 * It only touches rows of its own company (DEMO_COMPANY_ID) and its own
 * @lawnwatt-demo.test logins, so the e2e fixtures in the same local database are
 * left alone. Re-runnable: every run wipes the demo company first, then rebuilds
 * the week around TODAY (the route day is today, because the crew app's Today
 * screen and the dashboard both read the real date).
 *
 * Everything here is fictional: people, client names, phone numbers (555-01xx),
 * prices, invoices. The map pins are real NON-residential lots in the Tri-Cities
 * (city parks, church and business-park grounds) so satellite imagery is real
 * without anybody's home on screen. Client names on them are made up and have no
 * relation to whoever really owns or maintains those lots.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function envTest() {
  const out = {};
  try {
    for (const line of readFileSync(join(root, '.env.test'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* no .env.test: environment variables only */ }
  return out;
}
const fallback = envTest();
const url = process.env.SUPABASE_URL ?? fallback.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? fallback.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (or a local .env.test).');
  process.exit(1);
}
// Safety rail: the host must be exactly localhost or 127.0.0.1.
let host = '';
try { host = new URL(url).hostname; } catch { /* handled below */ }
if (host !== '127.0.0.1' && host !== 'localhost') {
  console.error(`Refusing to run: ${url} is not the local Supabase stack (127.0.0.1 / localhost).`);
  process.exit(1);
}

const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

export const DEMO_COMPANY_ID = 'de300000-0000-4000-8000-000000000001';
const EMAIL_DOMAIN = 'lawnwatt-demo.test';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo-Lawn-2026!';
const WIPE_ONLY = process.argv.includes('--wipe');

// ── dates ────────────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TODAY = new Date(); TODAY.setHours(12, 0, 0, 0);
const day = (offset) => { const d = new Date(TODAY); d.setDate(d.getDate() + offset); return d; };
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

async function must(label, promise) {
  const { data, error } = await promise;
  if (error) { console.error(`✗ ${label}: ${error.message}`); process.exit(1); }
  return data;
}

// ── wipe ─────────────────────────────────────────────────────────────────────
async function wipe() {
  const ids = async (table, col = 'company_id') =>
    ((await db.from(table).select('id').eq(col, DEMO_COMPANY_ID)).data ?? []).map((r) => r.id);
  const del = async (table, col, values) => {
    if (Array.isArray(values) && values.length === 0) return;
    // Long id lists go in slices: one request URL only holds so many.
    const slices = Array.isArray(values) ? Array.from({ length: Math.ceil(values.length / 80) }, (_, i) => values.slice(i * 80, i * 80 + 80)) : [values];
    for (const part of slices) {
      const q = db.from(table).delete();
      const { error } = Array.isArray(part) ? await q.in(col, part) : await q.eq(col, part);
      if (error && !/does not exist|schema cache/.test(error.message)) {
        console.error(`✗ wipe ${table}: ${error.message}`); process.exit(1);
      }
    }
  };
  const jobIds = await ids('jobs');
  const routeIds = await ids('routes');
  const invoiceIds = await ids('invoices');
  const estimateIds = await ids('estimates');
  const crewIds = await ids('crews');
  await db.from('clients').update({ primary_measurement_id: null }).eq('company_id', DEMO_COMPANY_ID);
  const profileIds = await ids('profiles');
  const portalIds = await ids('portal_users');
  await del('portal_notifications', 'portal_user_id', portalIds);
  for (const t of ['messages', 'complaints', 'service_requests', 'portal_users', 'chemical_applications',
    'chemical_products', 'form_submissions', 'form_templates']) await del(t, 'company_id', DEMO_COMPANY_ID);
  await del('applicator_licenses', 'profile_id', profileIds);
  await del('route_stops', 'route_id', routeIds);
  for (const t of ['routes', 'notifications', 'activity_log', 'outbound_messages', 'daily_summaries',
    'crew_locations', 'clock_events', 'payments', 'push_subscriptions']) await del(t, 'company_id', DEMO_COMPANY_ID);
  await del('invoice_line_items', 'invoice_id', invoiceIds);
  await del('invoices', 'company_id', DEMO_COMPANY_ID);
  await del('invoice_number_counters', 'company_id', DEMO_COMPANY_ID);
  await del('estimate_line_items', 'estimate_id', estimateIds);
  for (const t of ['job_services', 'job_line_items', 'job_photos', 'job_cost_entries']) await del(t, 'job_id', jobIds);
  await del('jobs', 'company_id', DEMO_COMPANY_ID);
  for (const t of ['estimates', 'job_series', 'property_measurements', 'clients']) await del(t, 'company_id', DEMO_COMPANY_ID);
  await del('crew_skills', 'crew_id', crewIds);
  await del('crew_members', 'crew_id', crewIds);
  for (const t of ['crews', 'services', 'job_templates', 'note_templates']) await del(t, 'company_id', DEMO_COMPANY_ID);
  await del('profiles', 'company_id', DEMO_COMPANY_ID);
  const { data: users } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  for (const u of users?.users ?? []) {
    if (u.email?.endsWith(`@${EMAIL_DOMAIN}`)) {
      await db.from('profiles').delete().eq('id', u.id);
      await db.auth.admin.deleteUser(u.id);
    }
  }
  await del('companies', 'id', DEMO_COMPANY_ID);
}

await wipe();
if (WIPE_ONLY) { console.log('✓ demo company removed'); process.exit(0); }

// ── company ──────────────────────────────────────────────────────────────────
await must('company', db.from('companies').insert({
  id: DEMO_COMPANY_ID,
  name: 'TLC Landscape Management',
  slug: 'tlc-demo',
  city: 'Kennewick', state: 'WA', zip: '99336',
  address: 'W Clearwater Ave',
  phone: '509-555-0100',
  email: `office@${EMAIL_DOMAIN}`,
  timezone: 'America/Los_Angeles',
  invoice_prefix: 'TLC',
  default_hourly_rate: 28,
  overhead_pct: 15,
  // The yard: a commercial stretch of W Clearwater Ave, Kennewick.
  depot_latitude: 46.2116, depot_longitude: -119.1735,
  depot_address: 'TLC yard, W Clearwater Ave, Kennewick',
  weather_show_on_dashboard: false,
  public_requests_enabled: false,
}));

// ── people ───────────────────────────────────────────────────────────────────
const ALL_BANNERS = ['analytics', 'billing', 'chemicals', 'clients', 'crews', 'dashboard', 'dispatch', 'forms',
  'invoices', 'jobs', 'measure', 'measure-crew', 'portal-inbox', 'profitability', 'proposals', 'routes',
  'schedule', 'services', 'settings', 'templates', 'timesheets'];
const PEOPLE = [
  { key: 'owner', email: `owner@${EMAIL_DOMAIN}`, full_name: 'Jordan Ellis', role: 'owner' },
  { key: 'dispatch', email: `dispatch@${EMAIL_DOMAIN}`, full_name: 'Casey Morgan', role: 'dispatcher' },
  { key: 'mateo', email: `mateo@${EMAIL_DOMAIN}`, full_name: 'Mateo Ruiz', role: 'crew' },
  { key: 'dylan', email: `dylan@${EMAIL_DOMAIN}`, full_name: 'Dylan Cho', role: 'crew' },
  { key: 'riley', email: `riley@${EMAIL_DOMAIN}`, full_name: 'Riley Brooks', role: 'crew' },
  { key: 'sam', email: `sam@${EMAIL_DOMAIN}`, full_name: 'Sam Okafor', role: 'crew' },
];
const person = {};
for (const p of PEOPLE) {
  const { data, error } = await db.auth.admin.createUser({
    email: p.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: p.full_name },
  });
  if (error) { console.error(`✗ user ${p.email}: ${error.message}`); process.exit(1); }
  person[p.key] = data.user.id;
  await must(`profile ${p.email}`, db.from('profiles').upsert({
    id: data.user.id, company_id: DEMO_COMPANY_ID, full_name: p.full_name, role: p.role,
    welcome_tour_completed: true, dismissed_help_banners: ALL_BANNERS, is_active: true,
  }));
}

// ── crews ────────────────────────────────────────────────────────────────────
const crews = await must('crews', db.from('crews').insert([
  { company_id: DEMO_COMPANY_ID, name: "Mateo's Crew", color: '#F15A24', is_active: true },
  { company_id: DEMO_COMPANY_ID, name: "Riley's Crew", color: '#3B6FB8', is_active: true },
]).select('id, name'));
const crewA = crews.find((c) => c.name.startsWith('Mateo')).id;
const crewB = crews.find((c) => c.name.startsWith('Riley')).id;
await must('crew members', db.from('crew_members').insert([
  { crew_id: crewA, profile_id: person.mateo, role: 'lead', hourly_rate: 26 },
  { crew_id: crewA, profile_id: person.dylan, role: 'member', hourly_rate: 21 },
  { crew_id: crewB, profile_id: person.riley, role: 'lead', hourly_rate: 26 },
  { crew_id: crewB, profile_id: person.sam, role: 'member', hourly_rate: 21 },
]));

// ── services (made-up price book; rates match the app's own defaults) ───────
const SERVICES = [
  { key: 'mow', name: 'Weekly Mowing', category: 'mowing', unit: 'per_sqft', base_price: 0, per_sqft_rate: 0.008, estimated_duration_minutes: 45 },
  { key: 'edge', name: 'Edging', category: 'edging', unit: 'per_unit', base_price: 0.5, estimated_duration_minutes: 20, description: 'Priced per linear foot.' },
  { key: 'fert', name: 'Fertilization', category: 'fertilization', unit: 'per_sqft', base_price: 0, per_sqft_rate: 0.02, estimated_duration_minutes: 30 },
  { key: 'aerate', name: 'Aeration', category: 'aeration', unit: 'flat', base_price: 185, estimated_duration_minutes: 60 },
  { key: 'beds', name: 'Bed & Hardscape Care', category: 'cleanup', unit: 'flat', base_price: 140, estimated_duration_minutes: 60 },
  { key: 'mulch', name: 'Mulch Installation', category: 'mulch', unit: 'per_yard', base_price: 95, estimated_duration_minutes: 120 },
  { key: 'shrub', name: 'Shrub Trimming', category: 'tree', unit: 'per_hour', base_price: 65, estimated_duration_minutes: 90 },
  { key: 'blowout', name: 'Sprinkler Blow-Out', category: 'sprinkler', unit: 'flat', base_price: 85, estimated_duration_minutes: 60 },
];
const svcRows = await must('services', db.from('services').insert(
  SERVICES.map((s) => {
    const row = { company_id: DEMO_COMPANY_ID, is_active: true, restricted: false, ...s };
    delete row.key;
    return row;
  }),
).select('id, name'));
const svc = Object.fromEntries(SERVICES.map((s) => [s.key, svcRows.find((r) => r.name === s.name).id]));

// ── clients: real non-residential lots, made-up names ───────────────────────
// group A = Mateo's Crew today (booked order is deliberately criss-cross, the
// way a day fills up one phone call at a time); B = Riley's Crew today;
// O = other days this week. turf = made-up lawn size used for the price.
const CLIENTS = [
  // key, name, contact company, type, street, city, zip, lng, lat, turf sq ft, group
  ['a1', 'Cedar Hollow HOA', 'hoa', 'W Keewaydin Dr', 'Kennewick', '99336', -119.12024, 46.20465, 41200, 'A'],
  ['a2', 'Summit Ridge Community Church', 'commercial', 'W Clearwater Ave', 'Kennewick', '99336', -119.2531, 46.2028, 28600, 'A'],
  ['a3', 'Riverbend Commons', 'commercial', 'Columbia Park Trail', 'Kennewick', '99336', -119.14134, 46.2227, 64800, 'A'],
  ['a4', 'Southgate Fellowship', 'commercial', 'W 27th Ave', 'Kennewick', '99337', -119.17104, 46.18704, 22400, 'A'],
  ['a5', 'Gage Point Business Park', 'commercial', 'Gage Blvd', 'Richland', '99352', -119.25319, 46.22769, 18900, 'A'],
  ['a6', 'Orchard Grove Office Park', 'commercial', 'S Union St', 'Kennewick', '99338', -119.18284, 46.19386, 15300, 'A'],
  ['a7', 'Quinault Greens HOA', 'hoa', 'W Quinault Ave', 'Kennewick', '99336', -119.20153, 46.22519, 72500, 'A'],
  ['a8', 'Broadmoor Village HOA', 'hoa', 'Broadmoor St', 'Richland', '99352', -119.254, 46.21657, 38700, 'A'],
  ['a9', 'Clearwater Plaza', 'commercial', 'W Clearwater Ave', 'Kennewick', '99336', -119.21878, 46.20882, 12600, 'A'],
  ['b1', 'Amon Landing HOA', 'hoa', 'Amon Park Dr', 'Richland', '99352', -119.27039, 46.27357, 56200, 'B'],
  ['b2', 'North Shore Commons', 'hoa', 'Park St', 'Richland', '99354', -119.26383, 46.30795, 47900, 'B'],
  ['b3', 'Marina Point Commons', 'hoa', 'Riverfront Trail', 'Richland', '99352', -119.24825, 46.26411, 21800, 'B'],
  ['b4', 'Goethals Square', 'commercial', 'Goethals Dr', 'Richland', '99352', -119.28347, 46.26777, 16400, 'B'],
  ['b5', 'Keene Road Academy', 'commercial', 'Keene Rd', 'Richland', '99352', -119.27818, 46.23649, 83500, 'B'],
  ['b6', 'Shockley Ridge Church', 'commercial', 'Shockley Rd', 'Richland', '99352', -119.29762, 46.24366, 26300, 'B'],
  ['b7', 'Island View Business Center', 'commercial', 'N Columbia Center Blvd', 'Richland', '99352', -119.22005, 46.23546, 14200, 'B'],
  ['o1', 'Road 88 Sports Fields', 'commercial', 'N Rd 88', 'Pasco', '99301', -119.20822, 46.24548, 96400, 'O'],
  ['o2', 'Desert Bloom Church', 'commercial', 'N Rd 72', 'Pasco', '99301', -119.18586, 46.24427, 31700, 'O'],
  ['o3', 'Riverview Terrace HOA', 'hoa', 'Rd 54', 'Pasco', '99301', -119.15391, 46.23111, 44100, 'O'],
  ['o4', 'Sylvester Street School', 'commercial', 'N 14th Ave', 'Pasco', '99301', -119.10958, 46.23042, 58300, 'O'],
];
const CONTACTS = ['Avery Lindqvist', 'Noor Haddad', 'Theo Marsh', 'Imani Okoye', 'Lucas Pereira', 'Hana Sato', 'Wes Calloway',
  'Marisol Vega', 'Beckett Shaw', 'Priya Nair', 'Owen Castell', 'Tessa Wren', 'Idris Bello', 'Camille Roy', 'Jonah Feld',
  'Sienna Park', 'Miles Tanaka', 'Greta Olsen', 'Rafael Dunn', 'Nadia Frost'];
const clientRows = await must('clients', db.from('clients').insert(CLIENTS.map((c, i) => ({
  company_id: DEMO_COMPANY_ID,
  name: c[1],
  company_name: CONTACTS[i],          // the made-up property contact
  property_type: c[2],
  service_address: c[3], service_city: c[4], service_state: 'WA', service_zip: c[5],
  longitude: c[6], latitude: c[7],
  lot_size_sqft: c[8],
  phone: `509-555-01${pad(i + 1)}`,
  email: `${CONTACTS[i].split(' ')[0].toLowerCase()}@example.com`,
  preferred_contact: 'email',
  billing_same_as_service: true,
  status: 'active',
  sms_consent: false,                 // no demo client can ever be texted
  preferred_crew_id: c[9] === 'B' ? crewB : crewA,
}))).select('id, name'));
const client = Object.fromEntries(CLIENTS.map((c) => [c[0], { id: clientRows.find((r) => r.name === c[1]).id, name: c[1], turf: c[8], group: c[9] }]));

// ── a week of recurring mow / edge / fertilize visits ───────────────────────
const round2 = (n) => Math.round(n * 100) / 100;
const mowPrice = (turf) => round2(turf * 0.008);
const edgeFt = (turf) => Math.round(Math.sqrt(turf) * 4);
const fertPrice = (turf) => round2(turf * 0.02);
const mowMinutes = (turf) => Math.max(20, Math.round(turf / 1400 / 5) * 5);

/** One visit. kind: 'mow' (mow + edge) | 'fert' | 'full' (mow + edge + fertilize). */
function visit(key, offset, kind, crew, status, startHHMM, extra = {}) {
  const c = client[key];
  const lines = [];
  if (kind !== 'fert') {
    // One mowing line per visit (the cut and the edging are done and timed together), so the
    // Production page can turn clocked hours into a clean sq-ft-per-labor-hour rate for mowing.
    lines.push({ service_id: svc.mow, quantity: 1, duration_minutes: mowMinutes(c.turf) + 20, price: round2(mowPrice(c.turf) + edgeFt(c.turf) * 0.5), sort_order: 0 });
  }
  if (kind !== 'mow') lines.push({ service_id: svc.fert, quantity: 1, duration_minutes: 30, price: fertPrice(c.turf), sort_order: 2 });
  const revenue = round2(lines.reduce((s, l) => s + l.price, 0));
  const minutes = lines.reduce((s, l) => s + l.duration_minutes, 0);
  const d = day(offset);
  const title = kind === 'mow' ? 'Weekly Mow + Edge' : kind === 'fert' ? 'Fertilize' : 'Mow, Edge + Fertilize';
  const [h, m] = startHHMM.split(':').map(Number);
  const endMin = h * 60 + m + minutes;
  const job = {
    company_id: DEMO_COMPANY_ID, client_id: c.id, crew_id: crew, title, status,
    scheduled_date: ymd(d), scheduled_start: `${startHHMM}:00`,
    scheduled_end: `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}:00`,
    estimated_duration_minutes: minutes,
    is_recurring: kind !== 'fert', recurrence_rule: kind !== 'fert' ? `FREQ=WEEKLY;BYDAY=${BYDAY[d.getDay()]}` : null,
    revenue, created_by: person.dispatch, ...extra,
  };
  if (status === 'complete') {
    const start = new Date(d); start.setHours(h, m, 0, 0);
    job.actual_start = start.toISOString();
    job.actual_end = new Date(start.getTime() + minutes * 60000).toISOString();
  }
  return { job, lines };
}

// Mateo's stops today carry no clock time ("anytime during the workday", the app's default).
const ANYTIME = !process.argv.includes('--timed');
const visits = [];
// Earlier this week (done) and the days ahead (booked).
const OTHER_DAYS = [
  [-3, [['o1', 'mow', crewA], ['o3', 'full', crewA], ['o4', 'mow', crewA], ['b2', 'fert', crewB], ['b5', 'mow', crewB], ['a3', 'fert', crewB]]],
  [-2, [['o2', 'mow', crewA], ['a7', 'fert', crewA], ['a1', 'fert', crewA], ['b1', 'fert', crewB], ['b6', 'fert', crewB], ['o1', 'fert', crewB]]],
  [-1, [['o3', 'mow', crewA], ['o4', 'fert', crewA], ['a8', 'fert', crewA], ['b3', 'fert', crewB], ['o2', 'fert', crewB], ['b7', 'fert', crewB]]],
  [1, [['o1', 'mow', crewA], ['o2', 'mow', crewA], ['a5', 'fert', crewA], ['b4', 'fert', crewB], ['o4', 'mow', crewB], ['a2', 'fert', crewB]]],
  [2, [['o3', 'mow', crewA], ['a9', 'fert', crewA], ['b5', 'fert', crewB], ['a6', 'fert', crewB]]],
];
for (const [offset, list] of OTHER_DAYS) {
  const clock = { [crewA]: 7 * 60 + 30, [crewB]: 7 * 60 + 30 };
  for (const [key, kind, crew] of list) {
    const t = clock[crew]; clock[crew] += 95;
    visits.push(visit(key, offset, kind, crew, offset < 0 ? 'complete' : 'scheduled', `${pad(Math.floor(t / 60))}:${pad(t % 60)}`));
  }
}
// TODAY, Mateo's Crew: nine stops in the order they were booked (not routed yet).
['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'].forEach((key, i) => {
  const t = 7 * 60 + 30 + i * 50;
  const v = visit(key, 0, key === 'a7' || key === 'a3' ? 'full' : 'mow', crewA, 'scheduled', `${pad(Math.floor(t / 60))}:${pad(t % 60)}`);
  if (ANYTIME) { v.job.scheduled_start = null; v.job.scheduled_end = null; }
  visits.push(v);
});
// TODAY, Riley's Crew: the early crew (business parks before they open), already out.
[['b7', 'complete', '06:00'], ['b4', 'complete', '06:35'], ['b3', 'in_progress', '07:00'], ['b6', 'scheduled', '07:45'],
  ['b1', 'scheduled', '08:40'], ['b5', 'scheduled', '09:35'], ['b2', 'scheduled', '10:40']]
  .forEach(([key, status, start], i) => {
    visits.push(visit(key, 0, 'mow', crewB, status, start, { route_order: i + 1 }));
  });

// NEXT MONDAY: fourteen visits nobody has been assigned to a crew yet (the two-crew optimize):
// eight mowing visits and six fertilizer-only visits, in the mixed order they were booked.
const NEXT_MONDAY = ((8 - TODAY.getDay()) % 7) || 7;
[['a1', 'mow'], ['o1', 'fert'], ['b7', 'mow'], ['a7', 'fert'], ['a5', 'mow'], ['a9', 'mow'], ['o2', 'fert'], ['b3', 'mow'],
  ['o4', 'fert'], ['a6', 'mow'], ['b5', 'fert'], ['b4', 'mow'], ['o3', 'fert'], ['a2', 'mow']].forEach(([key, kind]) => {
  const v = visit(key, NEXT_MONDAY, kind, null, 'scheduled', '08:00');
  v.job.scheduled_start = null; v.job.scheduled_end = null;
  visits.push(v);
});

// ── the season so far: one visit per client per week, back 16 weeks ─────────
// Gives Analytics, Profitability, Timesheets and the crew charts something real to add up.
const rnd = (() => { let a = 20261204; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
const crewFor = (key) => (client[key].group === 'B' || key === 'o2' || key === 'o4' ? crewB : crewA);
/** Minutes a two-person crew really spends on site. Road 88 is the slow, under-priced one. */
const workMinutes = (key, kind) => Math.round((client[key].turf / 520) * (key === 'o1' ? 1.35 : 1) * (0.9 + rnd() * 0.3) + (kind === 'mow' ? 0 : 25));
const HISTORY_WEEKS = 16;
const keys = CLIENTS.map((c) => c[0]);
for (let offset = -4; offset >= -(HISTORY_WEEKS * 7); offset--) {
  const d = day(offset);
  const wd = (d.getDay() + 6) % 7;                       // Mon = 0
  if (wd > 4) continue;
  const week = Math.floor(-offset / 7);
  const clock = { [crewA]: 7 * 60 + 30, [crewB]: 7 * 60 + 30 };
  keys.forEach((key, i) => {
    if (i % 5 !== wd) return;
    const crew = crewFor(key);
    const t = clock[crew]; clock[crew] += 110;
    visits.push(visit(key, offset, week % 6 === 0 ? 'full' : 'mow', crew, 'complete', `${pad(Math.floor(t / 60))}:${pad(t % 60)}`));
  });
}
// Real time on site for every finished visit (the clock-ins below use it).
for (const v of visits) {
  const key = keys.find((k) => client[k].id === v.job.client_id);
  v.key = key;
  v.kind = v.job.title === 'Fertilize' ? 'fert' : v.job.title.startsWith('Mow,') ? 'full' : 'mow';
  if (key === 'o1') v.job.revenue = 410;                 // an old flat-rate contract that no longer pays
  if (v.job.status === 'complete') {
    // fertilizer-only visits: spreader pace, with Riley's licensed crew a touch quicker
    v.minutes = v.kind === 'fert' ? Math.round((25 + client[key].turf / 2600) * (0.88 + rnd() * 0.3) * (v.job.crew_id === crewB ? 0.93 : 1.04)) : workMinutes(key, v.kind);
    v.job.actual_end = new Date(new Date(v.job.actual_start).getTime() + v.minutes * 60000).toISOString();
  }
}

const jobRows = [];
for (let i = 0; i < visits.length; i += 150) {
  jobRows.push(...await must('jobs', db.from('jobs').insert(visits.slice(i, i + 150).map((v) => v.job)).select('id')));
}
visits.forEach((v, i) => { v.id = jobRows[i].id; });
const chunked = async (label, table, rows, size = 400) => {
  for (let i = 0; i < rows.length; i += size) await must(label, db.from(table).insert(rows.slice(i, i + size)));
};
await chunked('job services', 'job_services', visits.flatMap((v) => v.lines.map((l) => ({ job_id: v.id, ...l }))));
const SERVICE_LABEL = { [svc.mow]: 'Weekly Mowing', [svc.edge]: 'Edging', [svc.fert]: 'Fertilization' };
await chunked('job line items', 'job_line_items', visits.flatMap((v) => v.lines.map((l) => ({
  job_id: v.id, service_id: l.service_id, description: SERVICE_LABEL[l.service_id], quantity: 1,
  unit_price: v.key === 'o1' ? round2(410 / v.lines.length) : l.price,
}))));

// ── what each finished visit cost: materials, equipment, and the crew's clock-ins ──
// Profit and margin are NOT written here: the database works them out from these rows
// (recompute_job_profit), exactly as it does when a crew clocks in from the phone.
const CREW_PEOPLE = { [crewA]: [person.mateo, person.dylan], [crewB]: [person.riley, person.sam] };
const done = visits.filter((v) => v.job.status === 'complete');
await chunked('job costs', 'job_cost_entries', done.flatMap((v) => {
  const hours = round2(v.minutes / 60);
  const turf = client[v.key].turf;
  const rows = [
    { company_id: DEMO_COMPANY_ID, job_id: v.id, category: 'equipment', description: 'Mower + trailer hours', quantity: hours, unit_cost: 38, added_by: person.dispatch, added_at: v.job.actual_end },
    { company_id: DEMO_COMPANY_ID, job_id: v.id, category: 'material', description: 'Fuel + trimmer line', quantity: 1, unit_cost: round2(6 + turf / 9000), added_by: person.dispatch, added_at: v.job.actual_end },
  ];
  if (v.kind !== 'mow') rows.push({ company_id: DEMO_COMPANY_ID, job_id: v.id, category: 'material', description: 'Fertilizer 24-0-11 (50 lb bags)', quantity: Math.ceil(turf / 12500), unit_cost: 34, added_by: person.dispatch, added_at: v.job.actual_end });
  return rows;
}));
const punches = done.flatMap((v) => CREW_PEOPLE[v.job.crew_id].flatMap((profile_id) => [
  { company_id: DEMO_COMPANY_ID, job_id: v.id, profile_id, event_type: 'clock_in', created_at: v.job.actual_start, distance_from_site_m: Math.round(8 + rnd() * 40), flagged: false },
  { company_id: DEMO_COMPANY_ID, job_id: v.id, profile_id, event_type: 'clock_out', created_at: v.job.actual_end, distance_from_site_m: Math.round(8 + rnd() * 40), flagged: false },
]));
// One punch this week for the office to look at: a clock-in from down the road.
const flaggedPunch = punches.find((e) => e.profile_id === person.sam && e.event_type === 'clock_in' && e.created_at > day(-3).toISOString());
if (flaggedPunch) Object.assign(flaggedPunch, { distance_from_site_m: 640, flagged: true, flag_reason: 'Clocked in 640 m from the job site' });
// The stop Riley's Crew is on right now: clocked in, not out.
const live = visits.find((v) => v.job.status === 'in_progress');
if (live) for (const profile_id of CREW_PEOPLE[live.job.crew_id]) {
  punches.push({ company_id: DEMO_COMPANY_ID, job_id: live.id, profile_id, event_type: 'clock_in', created_at: new Date(Date.now() - 20 * 60000).toISOString(), distance_from_site_m: 14, flagged: false });
}
await chunked('clock-ins', 'clock_events', punches, 300);

// ── past route days (drive time per route, for the route-efficiency chart) ──
const routeDays = new Map();
for (const v of done) {
  if (v.job.scheduled_date === ymd(TODAY)) continue;
  const k = `${v.job.scheduled_date}|${v.job.crew_id}`;
  const r = routeDays.get(k) ?? { date: v.job.scheduled_date, crew: v.job.crew_id, stops: 0, work: 0 };
  r.stops += 1; r.work += v.minutes; routeDays.set(k, r);
}
await chunked('past routes', 'routes', [...routeDays.values()].map((r) => {
  const weeksAgo = Math.round((TODAY - new Date(`${r.date}T12:00:00`)) / (7 * 86400000));
  // Drive time per stop drifts down across the season as routes get optimized.
  const perStop = 9 + Math.min(weeksAgo, 14) * 0.55 + rnd() * 3;
  return {
    company_id: DEMO_COMPANY_ID, crew_id: r.crew, route_date: r.date, status: 'complete',
    title: `${r.crew === crewA ? "Mateo's Crew" : "Riley's Crew"} · ${r.date}`,
    total_stops: r.stops, total_job_minutes: r.work, total_drive_minutes: Math.round(perStop * (r.stops + 1)),
    optimized_at: `${r.date}T14:30:00Z`, created_by: person.dispatch,
  };
}));

// ── invoices + payments (so the home screen shows real dollars) ─────────────
// Each: client, issued (day offset), status, paid on (offset | null), lines [desc, qty, unit price]
const INVOICES = [
  ['a7', -9, 'paid', -2, [['Weekly Mowing (4 visits)', 4, 580], ['Edging (4 visits)', 4, 538.5]]],
  ['b5', -9, 'paid', -2, [['Weekly Mowing (4 visits)', 4, 668], ['Edging (4 visits)', 4, 578]]],
  ['a3', -8, 'paid', -1, [['Weekly Mowing (4 visits)', 4, 518.4], ['Fertilization', 1, 1296]]],
  ['o1', -8, 'paid', -1, [['Weekly Mowing (4 visits)', 4, 771.2]]],
  ['b1', -7, 'paid', 0, [['Weekly Mowing (4 visits)', 4, 449.6], ['Fertilization', 1, 1124]]],
  ['a1', -6, 'sent', null, [['Weekly Mowing (4 visits)', 4, 329.6], ['Edging (4 visits)', 4, 406]]],
  ['o4', -5, 'sent', null, [['Weekly Mowing (4 visits)', 4, 466.4], ['Fertilization', 1, 1166]]],
  ['b2', -4, 'viewed', null, [['Weekly Mowing (4 visits)', 4, 383.2]]],
  ['a8', -44, 'overdue', null, [['Weekly Mowing (4 visits)', 4, 309.6], ['Aeration', 1, 185]]],
  // issued this month
  ['o3', -2, 'paid', 0, [['Weekly Mowing (4 visits)', 4, 352.8], ['Edging (4 visits)', 4, 420]]],
  ['a5', -1, 'sent', null, [['Weekly Mowing (4 visits)', 4, 151.2], ['Edging (4 visits)', 4, 275]]],
];
// The season before that: one invoice per client per month, all paid, so the
// revenue charts have months to draw. Offsets are days before today.
const dayOfMonthOffset = (monthsBack, dom) => {
  const d = new Date(TODAY.getFullYear(), TODAY.getMonth() - monthsBack, dom, 12);
  return Math.round((d - TODAY) / 86400000);
};
const recent = new Set(INVOICES.filter((r) => r[1] > -40).map((r) => r[0]));
for (let back = 1; back <= 6; back++) {
  keys.forEach((key, i) => {
    if (back === 1 && (recent.has(key) || key === 'a8')) return;   // already billed above
    if (back === 2 && key === 'a8') return;                        // that one is the overdue invoice
    const turf = client[key].turf;
    const issued = dayOfMonthOffset(back, 3 + (i % 14));
    const lines = key === 'o1'
      ? [['Grounds care, flat monthly rate (4 visits)', 4, 410]]
      : [['Weekly Mowing (4 visits)', 4, mowPrice(turf)], ['Edging (4 visits)', 4, round2(edgeFt(turf) * 0.5)]];
    if (back % 2 === 0 && turf > 20000 && key !== 'o1') lines.push(['Fertilization', 1, fertPrice(turf)]);
    INVOICES.push([key, issued, 'paid', issued + 9 + (i % 11), lines]);
  });
}
INVOICES.sort((x, y) => x[1] - y[1]);
const FIRST_NUMBER = 1051 - INVOICES.length + 1;
const invSpecs = INVOICES.map(([key, issued, status, paidOn, lines], i) => ({
  key, issued, status, paidOn, lines, number: `TLC-${String(FIRST_NUMBER + i).padStart(4, '0')}`,
  subtotal: round2(lines.reduce((sum, [, q, p]) => sum + q * p, 0)),
}));
const invRows = await must('invoices', db.from('invoices').insert(invSpecs.map((v) => ({
  company_id: DEMO_COMPANY_ID, client_id: client[v.key].id, invoice_number: v.number,
  status: v.paidOn === null ? v.status : 'sent',
  issued_date: ymd(day(v.issued)), due_date: ymd(day(v.issued + 30)),
  subtotal: v.subtotal, tax_rate: 0, tax_amount: 0, total: v.subtotal, amount_paid: 0, balance_due: v.subtotal,
  sent_at: day(v.issued).toISOString(), created_by: person.owner,
}))).select('id, invoice_number'));
const invId = Object.fromEntries(invRows.map((r) => [r.invoice_number, r.id]));
await chunked('invoice lines', 'invoice_line_items', invSpecs.flatMap((v) => v.lines.map(([description, quantity, unit_price], i) => ({
  invoice_id: invId[v.number], description, quantity, unit_price, sort_order: i,
}))));
await chunked('payments', 'payments', invSpecs.filter((v) => v.paidOn !== null).map((v) => ({
  company_id: DEMO_COMPANY_ID, invoice_id: invId[v.number], amount: v.subtotal, method: 'ach',
  reference_number: `ACH-${v.number.slice(-4)}`, payment_date: ymd(day(v.paidOn)), created_by: person.owner,
})), 100);
// Recording a payment stamps the invoice "paid now"; put each one back on the day it was really paid.
for (const v of invSpecs.filter((x) => x.paidOn !== null)) {
  await must('paid date', db.from('invoices').update({ paid_at: day(v.paidOn).toISOString() }).eq('id', invId[v.number]));
}
await db.from('invoice_number_counters').upsert({ company_id: DEMO_COMPANY_ID, last_value: 1051 });

// ── a few proposals already in the pipeline ─────────────────────────────────
const PROPOSALS = [
  ['o2', 'Desert Bloom Church: 2027 season', 'sent', -3],
  ['b6', 'Shockley Ridge Church: mowing + fertilizing', 'accepted', -6],
  ['a6', 'Orchard Grove Office Park: grounds care', 'draft', -1],
];
for (const [key, title, status, created] of PROPOSALS) {
  const turf = client[key].turf;
  const est = await must(`proposal ${title}`, db.from('estimates').insert({
    company_id: DEMO_COMPANY_ID, client_id: client[key].id, title, status,
    valid_until: ymd(day(created + 30)), tax_rate: 0, created_by: person.owner,
    created_at: day(created).toISOString(), property_complexity: 'simple', payment_terms: 'Net 30',
    annual_value: round2(mowPrice(turf) * 26 + fertPrice(turf) * 4),
    accepted_at: status === 'accepted' ? day(created + 2).toISOString() : null,
  }).select('id').single());
  await must(`proposal lines ${title}`, db.from('estimate_line_items').insert([
    { estimate_id: est.id, service_id: svc.mow, description: 'Weekly Mowing', quantity: turf, unit_price: 0.008, markup_pct: 0, discount_pct: 0, sort_order: 0, frequency: 'weekly', frequency_discount_pct: 0, unit: 'per_sqft' },
    { estimate_id: est.id, service_id: svc.fert, description: 'Fertilization', quantity: turf, unit_price: 0.02, markup_pct: 0, discount_pct: 0, sort_order: 1, frequency: 'seasonal', frequency_discount_pct: 0, unit: 'per_sqft' },
  ]));
}

// ── chemical log (WSDA-style application records) ───────────────────────────
// Product names, makers, registration and license numbers are invented.
const products = await must('chemical products', db.from('chemical_products').insert([
  { company_id: DEMO_COMPANY_ID, name: 'Basin Green 24-0-11 Slow Release', manufacturer: 'Basin Turf Supply (demo)', product_type: 'fertilizer', active_ingredient: 'Nitrogen 24%, potash 11%', default_rate: 4.2, rate_unit: 'lb / 1,000 sq ft', reentry_interval_hours: 0, is_active: true },
  { company_id: DEMO_COMPANY_ID, name: 'Clearfield Broadleaf Selective', manufacturer: 'Basin Turf Supply (demo)', product_type: 'herbicide', epa_registration_number: 'DEMO-0000-01', active_ingredient: '2,4-D + dicamba', default_rate: 1.5, rate_unit: 'oz / gal', reentry_interval_hours: 24, is_active: true },
  { company_id: DEMO_COMPANY_ID, name: 'GrubStop G Granular', manufacturer: 'Rattlesnake Ridge Ag (demo)', product_type: 'insecticide', epa_registration_number: 'DEMO-0000-02', active_ingredient: 'Imidacloprid 0.5%', default_rate: 1.8, rate_unit: 'lb / 1,000 sq ft', reentry_interval_hours: 12, is_active: true },
  { company_id: DEMO_COMPANY_ID, name: 'Iron Moss Control', manufacturer: 'Rattlesnake Ridge Ag (demo)', product_type: 'other', active_ingredient: 'Ferrous sulfate', default_rate: 5, rate_unit: 'lb / 1,000 sq ft', reentry_interval_hours: 4, is_active: true },
]).select('id, name, reentry_interval_hours'));
const product = (prefix) => products.find((x) => x.name.startsWith(prefix));
await must('licenses', db.from('applicator_licenses').insert([
  { profile_id: person.mateo, license_number: 'DEMO-48213', license_type: 'Commercial Applicator', state: 'WA', issued_date: '2024-02-01', expiration_date: '2027-12-31' },
  { profile_id: person.riley, license_number: 'DEMO-51907', license_type: 'Commercial Applicator', state: 'WA', issued_date: '2025-03-15', expiration_date: '2027-12-31' },
]));
const fertVisits = done.filter((v) => v.kind !== 'mow' && v.job.scheduled_date >= ymd(day(-45)));
const WEATHER = ['Overcast', 'Clear', 'Light fog', 'Partly cloudy'];
const applications = fertVisits.map((v, i) => {
  const c = CLIENTS.find((row) => row[0] === v.key);
  const applied = new Date(new Date(v.job.actual_start).getTime() + 12 * 60000);
  const pr = product('Basin Green');
  return {
    company_id: DEMO_COMPANY_ID, job_id: v.id, client_id: client[v.key].id, product_id: pr.id,
    applicator_id: v.job.crew_id === crewA ? person.mateo : person.riley, applied_at: applied.toISOString(),
    target_pest: 'Fall turf feeding', area_treated_sqft: c[8], amount_applied: round2((c[8] / 1000) * 4.2), amount_unit: 'lb',
    weather_temp_f: 39 + (i % 9), weather_wind_mph: 2 + (i % 6), weather_conditions: WEATHER[i % 4],
    site_address: `${c[3]}, ${c[4]}`, reentry_until: applied.toISOString(),
  };
});
// Two spot sprays this week, so the log is not all fertilizer.
for (const [key, off, who] of [['a2', -2, person.mateo], ['b5', -1, person.riley]]) {
  const c = CLIENTS.find((row) => row[0] === key);
  const applied = new Date(day(off)); applied.setHours(13, 20, 0, 0);
  const pr = product('Clearfield');
  applications.push({
    company_id: DEMO_COMPANY_ID, client_id: client[key].id, product_id: pr.id, applicator_id: who, applied_at: applied.toISOString(),
    target_pest: 'Broadleaf weeds in turf', area_treated_sqft: 6500, amount_applied: 18, amount_unit: 'oz', dilution_rate: '1.5 oz / gal',
    total_solution_gallons: 12, weather_temp_f: 44, weather_wind_mph: 4, weather_conditions: 'Clear', site_address: `${c[3]}, ${c[4]}`,
    reentry_until: new Date(applied.getTime() + 24 * 3600000).toISOString(),
  });
}
await chunked('chemical applications', 'chemical_applications', applications);

// ── checklists and sign-offs ────────────────────────────────────────────────
const forms = await must('form templates', db.from('form_templates').insert([
  { company_id: DEMO_COMPANY_ID, name: 'Pre-Job Safety Check', description: 'Two minutes before the mowers come off the trailer.', trigger: 'pre_job', service_categories: [], is_active: true, fields: [
    { id: 'ppe', type: 'yes_no', label: 'Eye, ear and foot protection on?', required: true },
    { id: 'guards', type: 'yes_no', label: 'Mower guards and chute in place?', required: true },
    { id: 'heads', type: 'yes_no', label: 'Sprinkler heads and valve boxes spotted?' },
    { id: 'hazards', type: 'textarea', label: 'Anything unusual on site?' },
  ] },
  { company_id: DEMO_COMPANY_ID, name: 'Post-Mow Quality Check', description: 'Walk the property before you pull away.', trigger: 'post_job', service_categories: ['mowing', 'edging'], is_active: true, fields: [
    { id: 'stripes', type: 'rating', label: 'Cut quality', required: true },
    { id: 'walks', type: 'yes_no', label: 'Clippings blown off walks and curbs?', required: true },
    { id: 'gates', type: 'yes_no', label: 'Gates latched?', required: true },
    { id: 'notes', type: 'textarea', label: 'Notes for the office' },
  ] },
  { company_id: DEMO_COMPANY_ID, name: 'Fertilizer Application Record', description: 'Rate, spreader setting and flags posted.', trigger: 'post_job', service_categories: ['fertilization'], is_active: true, fields: [
    { id: 'setting', type: 'number', label: 'Spreader setting', required: true },
    { id: 'flags', type: 'yes_no', label: 'Application flags posted?', required: true },
    { id: 'swept', type: 'yes_no', label: 'Granules swept off hard surfaces?', required: true },
  ] },
  { company_id: DEMO_COMPANY_ID, name: 'Customer Walk-Through Sign-off', description: 'For one-time projects and the first visit of the season.', trigger: 'customer_signoff', service_categories: [], is_active: true, fields: [
    { id: 'happy', type: 'radio', label: 'How does everything look?', choices: ['Great', 'Fine', 'Needs another look'], required: true },
    { id: 'comment', type: 'textarea', label: 'Comments' },
    { id: 'sign', type: 'signature', label: 'Signature', required: true },
  ] },
]).select('id, name'));
const formId = (prefix) => forms.find((f) => f.name.startsWith(prefix)).id;
const thisWeekDone = done.filter((v) => v.job.scheduled_date >= ymd(day(-4)));
await chunked('form submissions', 'form_submissions', thisWeekDone.flatMap((v, i) => {
  const who = CREW_PEOPLE[v.job.crew_id][0];
  const rows = [{ company_id: DEMO_COMPANY_ID, template_id: formId('Pre-Job'), job_id: v.id, client_id: v.job.client_id, submitted_by: who,
    responses: { ppe: true, guards: true, heads: true, hazards: '' }, submitted_at: v.job.actual_start }];
  if (v.kind !== 'fert') rows.push({ company_id: DEMO_COMPANY_ID, template_id: formId('Post-Mow'), job_id: v.id, client_id: v.job.client_id, submitted_by: who,
    responses: { stripes: 4 + (i % 2), walks: true, gates: true, notes: '' }, submitted_at: v.job.actual_end });
  return rows;
}));

// ── job templates ───────────────────────────────────────────────────────────
await must('job templates', db.from('job_templates').insert([
  ['a7', 'Weekly mow + edge', svc.mow, 'Weekly Mow + Edge', 100, crewA, 41, [['Weekly Mowing', 1, 580], ['Edging', 1, 538.5]]],
  ['b5', 'Weekly mow + edge', svc.mow, 'Weekly Mow + Edge', 80, crewB, 38, [['Weekly Mowing', 1, 668], ['Edging', 1, 578]]],
  ['a3', 'Spring start-up: aerate + first cut', svc.aerate, 'Aerate + First Cut', 150, crewA, 6, [['Aeration', 1, 185], ['Weekly Mowing', 1, 518.4]]],
  ['o1', 'Fall fertilizer round', svc.fert, 'Fertilize', 65, crewB, 4, [['Fertilization', 1, 1928]]],
  ['b1', 'Sprinkler blow-out', svc.blowout, 'Sprinkler Blow-Out', 60, crewB, 2, [['Sprinkler Blow-Out', 1, 85]]],
].map(([key, name, service_id, title, minutes, crew, used, items]) => ({
  company_id: DEMO_COMPANY_ID, client_id: client[key].id, name, service_id, title,
  estimated_duration_minutes: minutes, default_crew_id: crew, times_used: used, last_used_at: day(-(used % 9) - 1).toISOString(),
  default_line_items: items.map(([description, quantity, unit_price]) => ({ description, quantity, unit_price })),
  created_by: person.dispatch,
}))));

// ── customer portal: one customer login, a few requests, an issue, a conversation ──
const portalEmail = `wes@${EMAIL_DOMAIN}`;
const { data: portalAuth, error: portalErr } = await db.auth.admin.createUser({
  email: portalEmail, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Wes Calloway' },
});
if (portalErr) { console.error(`✗ portal user: ${portalErr.message}`); process.exit(1); }
await must('portal profile', db.from('profiles').upsert({ id: portalAuth.user.id, company_id: DEMO_COMPANY_ID, full_name: 'Wes Calloway', role: 'customer', is_active: true }));
await must('portal user', db.from('portal_users').upsert({ id: portalAuth.user.id, client_id: client.a7.id, company_id: DEMO_COMPANY_ID, full_name: 'Wes Calloway', phone: '509-555-0107' }));
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
await must('service requests', db.from('service_requests').insert([
  { company_id: DEMO_COMPANY_ID, client_id: client.a7.id, portal_user_id: portalAuth.user.id, type: 'new_service', service_id: svc.aerate, title: 'Add spring aeration for the common areas', description: 'The board approved it last night. Any week in March works.', preferred_date: ymd(day(96)), status: 'pending', created_at: ago(2) },
  { company_id: DEMO_COMPANY_ID, client_id: client.b2.id, type: 'reschedule', title: 'Move next visit to Thursday', description: 'We have an event on the lawn Friday morning.', preferred_date: ymd(day(6)), status: 'pending', created_at: ago(19) },
  { company_id: DEMO_COMPANY_ID, client_id: client.o3.id, type: 'quote_request', service_id: svc.mulch, title: 'Quote for fresh bark in the entry beds', description: 'Both entrances, about the same as last year.', status: 'reviewing', created_at: ago(44) },
]));
await must('complaints', db.from('complaints').insert([
  { company_id: DEMO_COMPANY_ID, client_id: client.b5.id, title: 'Sprinkler head clipped by the north gate', description: 'It is spraying sideways across the walk. Not urgent, the system is off for winter.', severity: 'low', status: 'open', created_at: ago(26) },
]));
await must('messages', db.from('messages').insert([
  { company_id: DEMO_COMPANY_ID, client_id: client.a7.id, sender_type: 'portal_user', sender_id: portalAuth.user.id, body: 'Morning! Can the crew skip the strip behind the clubhouse on Friday? We are pouring a new walkway there.', created_at: ago(20), read_at: ago(19.5) },
  { company_id: DEMO_COMPANY_ID, client_id: client.a7.id, sender_type: 'admin', sender_id: person.dispatch, body: "No problem. I've added a note to Friday's visit so Mateo's crew stays clear of it.", created_at: ago(19.4), read_at: ago(19) },
  { company_id: DEMO_COMPANY_ID, client_id: client.a7.id, sender_type: 'portal_user', sender_id: portalAuth.user.id, body: 'Perfect, thank you. The fall cleanup looked great, by the way.', created_at: ago(1.5) },
]));

// The analytics pages read summary views; rebuild them from the rows above.
{
  const { error } = await db.rpc('refresh_analytics');
  if (error) console.warn(`  (analytics views not refreshed: ${error.message})`);
}

console.log(`✓ demo company seeded on ${url}`);
console.log(`  route day (today): ${ymd(TODAY)}   two-crew day: ${ymd(day(NEXT_MONDAY))}   clients: ${CLIENTS.length}   visits seeded: ${visits.length}`);
console.log(`  logins (password ${PASSWORD}):`);
for (const p of PEOPLE.slice(0, 3)) console.log(`    ${p.role.padEnd(10)} ${p.email}`);
console.log(`    customer   ${portalEmail}`);
