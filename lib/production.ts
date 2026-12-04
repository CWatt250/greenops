/**
 * Actual production rates — how fast each service really gets done.
 *
 * Pure functions, no I/O. The Production page and the proposal wizard both
 * feed finished, clocked jobs in here (see lib/production-data.ts for the
 * query) and read the same figures back, so the two can never disagree.
 *
 * Where the numbers come from:
 *  - Labor hours  = jobs.actual_labor_hours: person-hours from the crew's
 *    clock-ins on that job (kept current by recompute_job_profit).
 *  - A job's hours are split across its service lines in proportion to the
 *    planned minutes on each line. One line = all the hours.
 *  - Units of work: property size for per-sq-ft services, one visit for
 *    flat / per-visit services, the line quantity for everything else.
 *  - Rate = total units ÷ total labor hours over the jobs that have units
 *    (a weighted rate, not an average of per-job rates, so one tiny job
 *    cannot swing it).
 */

/** Jobs needed before a rate is called reliable. Smaller samples are still
 *  returned — with `reliable: false` — so the UI can say "not enough jobs
 *  yet" instead of hiding them. */
export const MIN_RELIABLE_JOBS = 3;

/** How far back the Production page and the wizard look. */
export const PRODUCTION_WINDOW_DAYS = 90;

/** What one "unit of work" is for a service. */
export type ProductionUnitKind = 'sqft' | 'visit' | 'hour' | 'yard' | 'unit';

export interface ProductionJobLine {
  /** null = a one-off custom line. It still takes its share of the job's
   *  hours, but no rate is reported for it. */
  serviceId: string | null;
  serviceName: string;
  category: string | null;
  /** services.unit — per_sqft | per_unit | per_yard | per_hour | flat | per_visit */
  unit: string | null;
  /** services.estimated_duration_minutes — the price-book minutes on site. */
  estimatedDurationMinutes: number | null;
  quantity: number | null;
  /** job_services.duration_minutes — planned minutes for this line. */
  durationMinutes: number | null;
}

export interface ProductionJob {
  id: string;
  /** Person-hours clocked on the job. Jobs with no hours are ignored. */
  laborHours: number | null;
  crewId: string | null;
  crewName: string | null;
  crewColor: string | null;
  /** Size of the property in sq ft, or null when none is on file. */
  turfSqft: number | null;
  /** Minutes between the crew starting and finishing the job, or null. */
  onSiteMinutes: number | null;
  lines: ProductionJobLine[];
}

export interface ProductionFigures {
  /** Finished, clocked jobs that included this service. */
  jobs: number;
  /** Labor hours given to this service across all of those jobs. */
  laborHours: number;
  /** laborHours ÷ jobs. */
  laborHoursPerVisit: number | null;
  /** Jobs that feed the rate (they have a known amount of work). */
  sampleSize: number;
  /** sampleSize ≥ MIN_RELIABLE_JOBS. */
  reliable: boolean;
  /** Jobs left out of the rate because the amount of work is unknown: no
   *  property size on file (per-sq-ft) or a zero quantity (other units). */
  jobsWithoutSize: number;
  /** Units of work done on the sampleSize jobs. */
  units: number;
  /** Labor hours on the sampleSize jobs — the rate's denominator. */
  ratedLaborHours: number;
  /** units ÷ ratedLaborHours. null when there is nothing to divide. */
  unitsPerLaborHour: number | null;
  /** Labor-minutes per 1,000 sq ft. Per-sq-ft services only. */
  minutesPer1000Sqft: number | null;
  /** Average minutes on site per visit given to this service, over the jobs
   *  that have both a start and a finish time. */
  avgOnSiteMinutesPerVisit: number | null;
  /** Jobs behind avgOnSiteMinutesPerVisit. */
  onSiteSample: number;
}

export interface CrewProduction extends ProductionFigures {
  crewId: string | null;
  crewName: string;
  crewColor: string | null;
}

export interface ServiceProduction extends ProductionFigures {
  serviceId: string;
  serviceName: string;
  category: string | null;
  unit: string | null;
  unitKind: ProductionUnitKind;
  /** Price-book minutes on site per visit, to compare with
   *  avgOnSiteMinutesPerVisit. null when the price book has none. */
  estimatedDurationMinutes: number | null;
  /** Same figures per crew, fastest first. */
  crews: CrewProduction[];
}

// ── small guards ─────────────────────────────────────────────────────────

/** A finite number greater than zero, else null. Accepts numeric strings
 *  because Postgres numerics can arrive that way. */
function positive(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function unitKindOf(unit: string | null | undefined): ProductionUnitKind {
  switch (unit) {
    case 'per_sqft': return 'sqft';
    case 'flat':
    case 'per_visit': return 'visit';
    case 'per_hour': return 'hour';
    case 'per_yard': return 'yard';
    default: return 'unit';
  }
}

/**
 * Planned minutes for one line: duration × quantity, falling back to the
 * price-book minutes when the line has none. For per-sq-ft lines the quantity
 * is an area (a line copied from a proposal carries the lawn's sq ft), not a
 * repeat count, so it does not multiply the minutes.
 * Returns null when no minutes are known at all.
 */
export function plannedMinutes(line: ProductionJobLine): number | null {
  const minutes = positive(line.durationMinutes) ?? positive(line.estimatedDurationMinutes);
  if (minutes === null) return null;
  if (unitKindOf(line.unit) === 'sqft') return minutes;
  return minutes * (positive(line.quantity) ?? 1);
}

/**
 * Share of a job's labor each line gets (sums to 1). Proportional to planned
 * minutes; an equal split when any line has no minutes to go on.
 */
export function laborShares(lines: ProductionJobLine[]): number[] {
  if (lines.length === 0) return [];
  const minutes = lines.map(plannedMinutes);
  const total = minutes.reduce<number>((s, m) => s + (m ?? 0), 0);
  if (minutes.some((m) => m === null) || total <= 0) {
    return lines.map(() => 1 / lines.length);
  }
  return minutes.map((m) => (m as number) / total);
}

// ── database rows → input ────────────────────────────────────────────────

/** Columns the rates need, as one PostgREST select. The measurement embed
 *  names its foreign-key column because clients and property_measurements
 *  point at each other (an unhinted embed would be ambiguous). */
export const PRODUCTION_JOBS_SELECT = `
  id, scheduled_date, actual_labor_hours, actual_start, actual_end,
  crew:crews(id, name, color),
  client:clients(
    id, lot_size_sqft,
    measurement:property_measurements!primary_measurement_id(total_turf_sqft)
  ),
  job_services(
    service_id, custom_name, quantity, duration_minutes, sort_order,
    service:services(id, name, category, unit, estimated_duration_minutes)
  )
`;

type Num = number | string | null;

/** One row of PRODUCTION_JOBS_SELECT. */
export interface ProductionJobRow {
  id: string;
  scheduled_date?: string | null;
  actual_labor_hours: Num;
  actual_start: string | null;
  actual_end: string | null;
  crew: { id: string; name: string | null; color: string | null } | null;
  client: {
    id: string;
    lot_size_sqft: Num;
    measurement: { total_turf_sqft: Num } | null;
  } | null;
  job_services: Array<{
    service_id: string | null;
    custom_name: string | null;
    quantity: Num;
    duration_minutes: Num;
    sort_order?: number | null;
    service: {
      id: string;
      name: string;
      category: string | null;
      unit: string | null;
      estimated_duration_minutes: Num;
    } | null;
  }> | null;
}

/** A start-to-finish span longer than this is a job left open, not a visit. */
const MAX_ON_SITE_MINUTES = 12 * 60;

/** Minutes from the crew starting a job to finishing it, or null when either
 *  time is missing, out of order, or implausibly long. */
export function onSiteMinutes(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const minutes = (new Date(end).getTime() - new Date(start).getTime()) / 60_000;
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_ON_SITE_MINUTES) return null;
  return minutes;
}

/** Property size for a job: measured turf when the client has a primary
 *  measurement with turf on it, else the lot size on the client record. */
export function propertySqft(client: ProductionJobRow['client']): number | null {
  if (!client) return null;
  return positive(client.measurement?.total_turf_sqft) ?? positive(client.lot_size_sqft);
}

export function toProductionJob(row: ProductionJobRow): ProductionJob {
  return {
    id: row.id,
    laborHours: positive(row.actual_labor_hours),
    crewId: row.crew?.id ?? null,
    crewName: row.crew?.name ?? null,
    crewColor: row.crew?.color ?? null,
    turfSqft: propertySqft(row.client),
    onSiteMinutes: onSiteMinutes(row.actual_start, row.actual_end),
    lines: (row.job_services ?? []).map((js) => ({
      // No price-book row to read (custom line, or the service was deleted)
      // → treated as a custom line: it shares the hours but gets no rate.
      serviceId: js.service?.id ?? null,
      serviceName: js.service?.name ?? js.custom_name ?? 'Custom service',
      category: js.service?.category ?? null,
      unit: js.service?.unit ?? null,
      estimatedDurationMinutes: positive(js.service?.estimated_duration_minutes),
      quantity: positive(js.quantity),
      durationMinutes: positive(js.duration_minutes),
    })),
  };
}

// ── aggregation ──────────────────────────────────────────────────────────

interface Bucket {
  jobs: number;
  laborHours: number;
  sampleSize: number;
  jobsWithoutSize: number;
  units: number;
  ratedLaborHours: number;
  onSiteMinutes: number;
  onSiteSample: number;
}

function emptyBucket(): Bucket {
  return {
    jobs: 0, laborHours: 0, sampleSize: 0, jobsWithoutSize: 0,
    units: 0, ratedLaborHours: 0, onSiteMinutes: 0, onSiteSample: 0,
  };
}

function figures(b: Bucket, kind: ProductionUnitKind): ProductionFigures {
  const rate = b.units > 0 && b.ratedLaborHours > 0 ? b.units / b.ratedLaborHours : null;
  return {
    jobs: b.jobs,
    laborHours: b.laborHours,
    laborHoursPerVisit: b.jobs > 0 ? b.laborHours / b.jobs : null,
    sampleSize: b.sampleSize,
    reliable: b.sampleSize >= MIN_RELIABLE_JOBS,
    jobsWithoutSize: b.jobsWithoutSize,
    units: b.units,
    ratedLaborHours: b.ratedLaborHours,
    unitsPerLaborHour: rate,
    minutesPer1000Sqft:
      kind === 'sqft' && b.units > 0 && b.ratedLaborHours > 0
        ? (b.ratedLaborHours * 60) / (b.units / 1000)
        : null,
    avgOnSiteMinutesPerVisit: b.onSiteSample > 0 ? b.onSiteMinutes / b.onSiteSample : null,
    onSiteSample: b.onSiteSample,
  };
}

/** One job's contribution to one service (lines of the same service merged). */
interface JobServiceSlice {
  share: number;
  quantity: number;
  line: ProductionJobLine;
}

const NO_CREW = '__none__';

/**
 * Production rates per service from finished jobs. Jobs without clocked hours
 * or without service lines are skipped. Services come back busiest first.
 */
export function computeProductionRates(jobs: ProductionJob[]): ServiceProduction[] {
  interface ServiceAcc {
    line: ProductionJobLine;
    kind: ProductionUnitKind;
    total: Bucket;
    crews: Map<string, { crewId: string | null; crewName: string; crewColor: string | null; bucket: Bucket }>;
  }
  const byService = new Map<string, ServiceAcc>();

  for (const job of jobs) {
    const hours = positive(job.laborHours);
    if (hours === null || job.lines.length === 0) continue;

    const shares = laborShares(job.lines);
    const slices = new Map<string, JobServiceSlice>();
    job.lines.forEach((line, i) => {
      if (!line.serviceId) return;
      const slice = slices.get(line.serviceId) ?? { share: 0, quantity: 0, line };
      slice.share += shares[i];
      slice.quantity += positive(line.quantity) ?? 0;
      slices.set(line.serviceId, slice);
    });

    const turf = positive(job.turfSqft);
    const onSite = positive(job.onSiteMinutes);
    const crewKey = job.crewId ?? NO_CREW;

    for (const [serviceId, slice] of slices) {
      let acc = byService.get(serviceId);
      if (!acc) {
        acc = {
          line: slice.line,
          kind: unitKindOf(slice.line.unit),
          total: emptyBucket(),
          crews: new Map(),
        };
        byService.set(serviceId, acc);
      }
      let crew = acc.crews.get(crewKey);
      if (!crew) {
        crew = {
          crewId: job.crewId ?? null,
          crewName: job.crewId ? (job.crewName ?? 'Crew') : 'No crew assigned',
          crewColor: job.crewId ? (job.crewColor ?? null) : null,
          bucket: emptyBucket(),
        };
        acc.crews.set(crewKey, crew);
      }

      const lineHours = hours * slice.share;
      const units =
        acc.kind === 'sqft' ? turf
        : acc.kind === 'visit' ? 1
        : slice.quantity > 0 ? slice.quantity : null;

      for (const b of [acc.total, crew.bucket]) {
        b.jobs += 1;
        b.laborHours += lineHours;
        if (units === null) {
          b.jobsWithoutSize += 1;
        } else {
          b.sampleSize += 1;
          b.units += units;
          b.ratedLaborHours += lineHours;
        }
        if (onSite !== null) {
          b.onSiteMinutes += onSite * slice.share;
          b.onSiteSample += 1;
        }
      }
    }
  }

  const bySpeed = (a: ProductionFigures, b: ProductionFigures) =>
    (b.unitsPerLaborHour ?? -1) - (a.unitsPerLaborHour ?? -1);

  return Array.from(byService.entries())
    .map(([serviceId, acc]): ServiceProduction => ({
      serviceId,
      serviceName: acc.line.serviceName,
      category: acc.line.category,
      unit: acc.line.unit,
      unitKind: acc.kind,
      estimatedDurationMinutes: positive(acc.line.estimatedDurationMinutes),
      ...figures(acc.total, acc.kind),
      crews: Array.from(acc.crews.values())
        .map((c): CrewProduction => ({
          crewId: c.crewId,
          crewName: c.crewName,
          crewColor: c.crewColor,
          ...figures(c.bucket, acc.kind),
        }))
        .sort((a, b) => bySpeed(a, b) || b.jobs - a.jobs || a.crewName.localeCompare(b.crewName)),
    }))
    .sort((a, b) => b.jobs - a.jobs || a.serviceName.localeCompare(b.serviceName));
}

// ── proposal helpers ─────────────────────────────────────────────────────

export interface CrewMemberPay {
  hourly_rate: number | string | null;
  labor_burden_pct: number | string | null;
}

/**
 * What an hour of labor costs the company: the average of
 * hourly_rate × (1 + labor_burden_pct ÷ 100) across crew members that have a
 * rate, else the company default rate (unburdened, as job costing treats it),
 * else null — never a made-up number.
 */
export function loadedHourlyRate(
  members: CrewMemberPay[],
  companyDefaultRate: number | string | null | undefined,
): number | null {
  const loaded: number[] = [];
  for (const m of members) {
    const rate = positive(m.hourly_rate);
    if (rate === null) continue;
    const burden = Number(m.labor_burden_pct ?? 0);
    loaded.push(rate * (1 + (Number.isFinite(burden) && burden > 0 ? burden : 0) / 100));
  }
  if (loaded.length > 0) return loaded.reduce((s, n) => s + n, 0) / loaded.length;
  return positive(companyDefaultRate);
}

export interface VisitLaborEstimate {
  /** Labor hours one visit should take at the actual pace. */
  laborHours: number;
  /** laborHours × loaded hourly rate, or null when no rate is set. */
  laborCost: number | null;
}

/** A per-sq-ft quantity below this is a placeholder (proposal lines start at
 *  a quantity of 1), not a lawn — no labor estimate is made from it. */
export const MIN_SQFT_QUANTITY = 100;

/**
 * Labor for one visit at an actual production rate.
 *  - Per-sq-ft, per-unit, per-yard and per-hour services: quantity ÷ rate.
 *  - Flat / per-visit services: the average labor hours of a measured visit
 *    (1 ÷ rate); quantity is a price multiplier there, not an amount of work.
 * Returns null when the rate or the quantity gives nothing to work with.
 */
export function estimateVisitLabor(
  rate: Pick<ProductionFigures, 'unitsPerLaborHour'> & { unitKind: ProductionUnitKind },
  quantity: number | null | undefined,
  hourlyRate: number | null | undefined,
): VisitLaborEstimate | null {
  const pace = positive(rate.unitsPerLaborHour);
  if (pace === null) return null;
  let laborHours: number;
  if (rate.unitKind === 'visit') {
    laborHours = 1 / pace;
  } else {
    const qty = positive(quantity);
    if (qty === null) return null;
    if (rate.unitKind === 'sqft' && qty < MIN_SQFT_QUANTITY) return null;
    laborHours = qty / pace;
  }
  if (!Number.isFinite(laborHours) || laborHours <= 0) return null;
  const cost = positive(hourlyRate);
  return { laborHours, laborCost: cost === null ? null : laborHours * cost };
}

// ── wording ──────────────────────────────────────────────────────────────

/** Rounds the way a person would say it: 12,437 → "12,400", 86.4 → "86",
 *  1.87 → "1.9", 0.444 → "0.44". */
export function formatPace(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1000) return (Math.round(n / 100) * 100).toLocaleString('en-US');
  if (n >= 100) return (Math.round(n / 10) * 10).toLocaleString('en-US');
  if (n >= 10) return Math.round(n).toLocaleString('en-US');
  if (n >= 1) return n.toFixed(1);
  return n.toFixed(2);
}

const UNIT_WORDS: Record<Exclude<ProductionUnitKind, 'visit'>, string> = {
  sqft: 'sq ft',
  hour: 'billed hours',
  yard: 'yards',
  unit: 'units',
};

type Paced = Pick<ProductionFigures, 'unitsPerLaborHour'> & { unitKind: ProductionUnitKind };

/** The rate in plain words — "12,400 sq ft per labor-hour". Flat services
 *  read the other way round: "1.9 labor-hours per visit". */
export function describeRate(p: Paced): string | null {
  const pace = positive(p.unitsPerLaborHour);
  if (pace === null) return null;
  if (p.unitKind === 'visit') return `${formatPace(1 / pace)} labor-hours per visit`;
  return `${formatPace(pace)} ${UNIT_WORDS[p.unitKind]} per labor-hour`;
}

/** Short form for tight rows — "12,400 sq ft/labor-hr", "1.9 labor-hrs a visit". */
export function describeRateShort(p: Paced): string | null {
  const pace = positive(p.unitsPerLaborHour);
  if (pace === null) return null;
  if (p.unitKind === 'visit') return `${formatPace(1 / pace)} labor-hrs a visit`;
  return `${formatPace(pace)} ${UNIT_WORDS[p.unitKind]}/labor-hr`;
}

/** "0.9", "7.2", or "under 0.1" for a sliver of time. */
export function formatLaborHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0';
  if (hours < 0.1) return 'under 0.1';
  return hours.toFixed(1);
}

/** Whole dollars — "$420" — with cents only under $10. */
export function formatLaborCost(cost: number): string {
  if (!Number.isFinite(cost) || cost <= 0) return '$0';
  const amount = cost < 10 ? cost.toFixed(2) : Math.round(cost).toLocaleString('en-US');
  return '$' + amount;
}

/**
 * The one-line note under a proposal line:
 *   "Actual pace 12,400 sq ft/labor-hr · about 7.2 labor-hrs · $420 labor a visit"
 * Without an hourly rate the dollar part is left off; without an estimate
 * (no usable quantity yet) only the pace is shown, with a hint for per-sq-ft
 * lines. Returns null when the service has no rate.
 */
export function describeLinePace(rate: Paced, estimate: VisitLaborEstimate | null): string | null {
  const pace = describeRateShort(rate);
  if (pace === null) return null;
  const lead = `Actual pace ${pace}`;
  if (!estimate) {
    return rate.unitKind === 'sqft'
      ? `${lead} · enter the lawn's sq ft as Qty to see labor`
      : lead;
  }
  const cost = estimate.laborCost !== null ? `${formatLaborCost(estimate.laborCost)} labor a visit` : null;
  // A flat service's pace already is its labor-hours per visit.
  if (rate.unitKind === 'visit') return cost ? `${lead} · ${cost}` : lead;
  const hrs = formatLaborHours(estimate.laborHours);
  const hours = hrs.startsWith('under') ? `${hrs} labor-hrs` : `about ${hrs} labor-hrs`;
  return cost ? `${lead} · ${hours} · ${cost}` : `${lead} · ${hours} a visit`;
}
