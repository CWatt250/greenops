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
    const q = db.from(table).delete();
    const { error } = Array.isArray(values) ? await q.in(col, values) : await q.eq(col, values);
    if (error && !/does not exist|schema cache/.test(error.message)) {
      console.error(`✗ wipe ${table}: ${error.message}`); process.exit(1);
    }
  };
  const jobIds = await ids('jobs');
  const routeIds = await ids('routes');
  const invoiceIds = await ids('invoices');
  const estimateIds = await ids('estimates');
  const crewIds = await ids('crews');
  await db.from('clients').update({ primary_measurement_id: null }).eq('company_id', DEMO_COMPANY_ID);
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
    lines.push({ service_id: svc.mow, quantity: 1, duration_minutes: mowMinutes(c.turf), price: mowPrice(c.turf), sort_order: 0 });
    lines.push({ service_id: svc.edge, quantity: 1, duration_minutes: 20, price: round2(edgeFt(c.turf) * 0.5), sort_order: 1 });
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
  visits.push(visit(key, 0, key === 'a7' || key === 'a3' ? 'full' : 'mow', crewA, 'scheduled', `${pad(Math.floor(t / 60))}:${pad(t % 60)}`));
});
// TODAY, Riley's Crew: already out and working their routed day.
[['b7', 'complete'], ['b5', 'complete'], ['b6', 'complete'], ['b4', 'in_progress'], ['b1', 'scheduled'], ['b3', 'scheduled'], ['b2', 'scheduled']]
  .forEach(([key, status], i) => {
    const t = 7 * 60 + 15 + i * 65;
    visits.push(visit(key, 0, 'mow', crewB, status, `${pad(Math.floor(t / 60))}:${pad(t % 60)}`, { route_order: i + 1 }));
  });

const jobRows = await must('jobs', db.from('jobs').insert(visits.map((v) => v.job)).select('id'));
await must('job services', db.from('job_services').insert(
  visits.flatMap((v, i) => v.lines.map((l) => ({ job_id: jobRows[i].id, ...l }))),
));

// ── invoices + payments (so the home screen shows real dollars) ─────────────
const INVOICES = [
  // client, number, issued (day offset), status, paid on (offset | null), lines [desc, qty, unit price]
  ['a7', 'TLC-1041', -9, 'paid', -2, [['Weekly Mowing (4 visits)', 4, 580], ['Edging (4 visits)', 4, 538.5]]],
  ['b5', 'TLC-1042', -9, 'paid', -2, [['Weekly Mowing (4 visits)', 4, 668], ['Edging (4 visits)', 4, 578]]],
  ['a3', 'TLC-1043', -8, 'paid', -1, [['Weekly Mowing (4 visits)', 4, 518.4], ['Fertilization', 1, 1296]]],
  ['o1', 'TLC-1044', -8, 'paid', -1, [['Weekly Mowing (4 visits)', 4, 771.2]]],
  ['b1', 'TLC-1045', -7, 'paid', 0, [['Weekly Mowing (4 visits)', 4, 449.6], ['Fertilization', 1, 1124]]],
  ['a1', 'TLC-1046', -6, 'sent', null, [['Weekly Mowing (4 visits)', 4, 329.6], ['Edging (4 visits)', 4, 406]]],
  ['o4', 'TLC-1047', -5, 'sent', null, [['Weekly Mowing (4 visits)', 4, 466.4], ['Fertilization', 1, 1166]]],
  ['b2', 'TLC-1048', -4, 'viewed', null, [['Weekly Mowing (4 visits)', 4, 383.2]]],
  ['a8', 'TLC-1039', -44, 'overdue', null, [['Weekly Mowing (4 visits)', 4, 309.6], ['Aeration', 1, 185]]],
];
for (const [key, number, issued, status, paidOn, lines] of INVOICES) {
  const subtotal = round2(lines.reduce((s, [, q, p]) => s + q * p, 0));
  const inv = await must(`invoice ${number}`, db.from('invoices').insert({
    company_id: DEMO_COMPANY_ID, client_id: client[key].id, invoice_number: number,
    status: paidOn === null ? status : 'sent',
    issued_date: ymd(day(issued)), due_date: ymd(day(issued + 30)),
    subtotal, tax_rate: 0, tax_amount: 0, total: subtotal, amount_paid: 0, balance_due: subtotal,
    sent_at: day(issued).toISOString(), created_by: person.owner,
  }).select('id').single());
  await must(`invoice lines ${number}`, db.from('invoice_line_items').insert(
    lines.map(([description, quantity, unit_price], i) => ({
      invoice_id: inv.id, description, quantity, unit_price, sort_order: i,
    })),
  ));
  if (paidOn !== null) {
    await must(`payment ${number}`, db.from('payments').insert({
      company_id: DEMO_COMPANY_ID, invoice_id: inv.id, amount: subtotal, method: 'ach',
      reference_number: `ACH-${number.slice(-4)}`, payment_date: ymd(day(paidOn)), created_by: person.owner,
    }));
  }
}
await db.from('invoice_number_counters').upsert({ company_id: DEMO_COMPANY_ID, last_value: 1048 });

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

console.log(`✓ demo company seeded on ${url}`);
console.log(`  route day (today): ${ymd(TODAY)}   clients: ${CLIENTS.length}   visits this week: ${visits.length}`);
console.log(`  logins (password ${PASSWORD}):`);
for (const p of PEOPLE.slice(0, 3)) console.log(`    ${p.role.padEnd(10)} ${p.email}`);
