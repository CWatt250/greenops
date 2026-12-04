import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Stop times for a dispatched route
// ---------------------------------------------------------------------------
// A job's `scheduled_start` is the time it was BOOKED for. Once the route
// builder reorders the day (Optimize, drag, up/down) and the route is
// dispatched, the booked times no longer follow the stop order: the crew saw
// "Stop 1 · 11:40 AM, Stop 2 · 10:00 AM, Stop 3 · 7:30 AM".
//
// Which time is shown for a job:
//   • The job is a stop on a DISPATCHED route (status active / in_progress /
//     complete) for its date and crew, and still sits at the same place in the
//     order: show the route's estimated arrival for that stop.
//   • Anything else (no route, a draft route, moved to another crew or date,
//     reordered since): show the booked `scheduled_start`, as before.
//   • A customer-fixed arrival (job form "Exact arrival": scheduled_start and
//     time_window_start are the same time) keeps showing the promised time.
// Nothing here writes to jobs.scheduled_start or to the customer's time
// window.

/** When the crew starts work at the first stop. The same 08:00 the route
 *  builder's "est done" (RouteSummaryBar) and the optimizer's workday use. */
export const ROUTE_DAY_START = '08:00';

/** Minutes assumed for a stop with no planned duration (as RouteSummaryBar). */
const DEFAULT_STOP_MINUTES = 30;

/** Route statuses that mean the route was sent to the crew. */
export const DISPATCHED_ROUTE_STATUSES = ['active', 'in_progress', 'complete'];

/** "HH:MM" or "HH:MM:SS" → minutes after midnight; null when unreadable. */
export function clockToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Minutes after midnight → "HH:MM:SS" (the shape of a Postgres `time`).
 *  A plan that runs past midnight is held at 23:59. */
export function minutesToClock(mins: number): string {
  const clamped = Math.min(Math.max(Math.round(mins), 0), 23 * 60 + 59);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:00`;
}

export interface ArrivalStop {
  /** Drive from the previous stop. The builder stores 0 for the first stop. */
  drive_minutes_from_prev?: number | null;
  /** Planned on-site minutes at this stop. */
  estimated_duration_minutes?: number | null;
  /** Earliest time the customer allows work to start
   *  (jobs.time_window_start). The crew waits for it. */
  time_window_start?: string | null;
}

/**
 * Estimated arrival, in minutes after midnight, at each stop of a route.
 * `stops` must be in stop order.
 *
 *   arrival[0] = day start + drive to the first stop
 *   arrival[i] = arrival[i-1] + minutes on site at i-1 + drive to i
 *
 * A stop whose customer window has not opened yet is held until it opens, so
 * every later stop moves with it. Arrivals never go backwards.
 */
export function stopArrivalMinutes(
  stops: ArrivalStop[],
  dayStart: string = ROUTE_DAY_START,
): number[] {
  let clock = clockToMinutes(dayStart) ?? clockToMinutes(ROUTE_DAY_START)!;
  return stops.map((stop) => {
    clock += Math.max(0, stop.drive_minutes_from_prev ?? 0);
    const opens = clockToMinutes(stop.time_window_start);
    if (opens !== null && opens > clock) clock = opens;
    const arrival = clock;
    clock += Math.max(0, stop.estimated_duration_minutes ?? DEFAULT_STOP_MINUTES);
    return arrival;
  });
}

/** stopArrivalMinutes() as "HH:MM:SS" strings, ready for
 *  route_stops.estimated_arrival. */
export function computeStopArrivals(
  stops: ArrivalStop[],
  dayStart: string = ROUTE_DAY_START,
): string[] {
  return stopArrivalMinutes(stops, dayStart).map(minutesToClock);
}

// ── Reading a dispatched route's times ─────────────────────────────────────

export interface RouteStopRow {
  job_id: string | null;
  stop_order: number;
  estimated_arrival: string | null;
  estimated_duration_minutes: number | null;
  drive_minutes_from_prev: number | null;
  job?: { time_window_start?: string | null } | null;
}

export interface DispatchedRouteRow {
  id: string;
  crew_id: string | null;
  route_date: string;
  created_at: string;
  route_stops: RouteStopRow[] | null;
}

export interface RouteStopTime {
  /** Estimated arrival, "HH:MM:SS". */
  arrival: string;
  /** Arrival + planned minutes on site, "HH:MM:SS". */
  end: string;
  routeId: string;
  crewId: string | null;
  routeDate: string;
  /** 1-based position among the route's job stops: what dispatch wrote to
   *  jobs.route_order. */
  jobOrder: number;
}

/**
 * job id → that job's time on its dispatched route. When a job is on more
 * than one route the most recently created one wins (a re-dispatch replaces
 * the earlier plan).
 *
 * Arrivals saved at dispatch (route_stops.estimated_arrival) are used as
 * stored. A route dispatched before arrivals were saved has none, so they are
 * worked out from the drive and on-site minutes it did store.
 */
export function buildRouteStopTimes(routes: DispatchedRouteRow[]): Map<string, RouteStopTime> {
  const times = new Map<string, RouteStopTime>();
  const oldestFirst = [...routes].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const route of oldestFirst) {
    const stops = [...(route.route_stops ?? [])].sort((a, b) => a.stop_order - b.stop_order);
    const stored = stops.map((s) => clockToMinutes(s.estimated_arrival));
    const arrivals = stored.every((a): a is number => a !== null)
      ? stored
      : stopArrivalMinutes(
          stops.map((s) => ({ ...s, time_window_start: s.job?.time_window_start })),
        );
    let jobOrder = 0;
    stops.forEach((stop, i) => {
      if (!stop.job_id) return;
      jobOrder += 1;
      times.set(stop.job_id, {
        arrival: minutesToClock(arrivals[i]),
        end: minutesToClock(
          arrivals[i] + Math.max(0, stop.estimated_duration_minutes ?? DEFAULT_STOP_MINUTES),
        ),
        routeId: route.id,
        crewId: route.crew_id,
        routeDate: route.route_date,
        jobOrder,
      });
    });
  }
  return times;
}

const ROUTE_TIME_SELECT =
  'id, crew_id, route_date, created_at, ' +
  'route_stops(job_id, stop_order, estimated_arrival, estimated_duration_minutes, ' +
  'drive_minutes_from_prev, job:jobs(time_window_start))';

/**
 * Loads the dispatched routes for one day (optionally only some crews), or
 * the dispatched routes that hold one job, and returns their stop times by
 * job id. One query; returns an empty map on error so a screen falls back to
 * booked times instead of failing.
 */
export async function fetchRouteStopTimes(
  supabase: SupabaseClient,
  scope:
    | { date: string; companyId?: string | null; crewIds?: string[] }
    | { jobId: string },
): Promise<Map<string, RouteStopTime>> {
  let query;
  if ('jobId' in scope) {
    query = supabase
      .from('routes')
      .select(`${ROUTE_TIME_SELECT}, on_route:route_stops!inner(job_id)`)
      .eq('on_route.job_id', scope.jobId);
  } else {
    query = supabase.from('routes').select(ROUTE_TIME_SELECT).eq('route_date', scope.date);
    if (scope.companyId) query = query.eq('company_id', scope.companyId);
    if (scope.crewIds) query = query.in('crew_id', scope.crewIds);
  }
  try {
    const { data, error } = await query.in('status', DISPATCHED_ROUTE_STATUSES);
    if (error || !data) return new Map();
    return buildRouteStopTimes(data as unknown as DispatchedRouteRow[]);
  } catch {
    // Offline crew phone: the booked times still render.
    return new Map();
  }
}

// ── Choosing the time to show ──────────────────────────────────────────────

export interface TimedJob {
  id: string;
  crew_id?: string | null;
  scheduled_date?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  time_window_start?: string | null;
  route_order?: number | null;
}

export interface ShownStopTime {
  /** "HH:MM:SS" (or "HH:MM"); null when the job has no time to show. */
  start: string | null;
  end: string | null;
  /** True when `start` is the dispatched route's estimated arrival. */
  fromRoute: boolean;
}

/** The time to show for a job: see the rule at the top of this file. */
export function stopTimeForJob(
  job: TimedJob,
  times: Map<string, RouteStopTime> | null | undefined,
): ShownStopTime {
  const booked: ShownStopTime = {
    start: job.scheduled_start ?? null,
    end: job.scheduled_end ?? null,
    fromRoute: false,
  };
  const onRoute = times?.get(job.id);
  if (!onRoute) return booked;
  // The route must still describe this job: same crew, same day, same place
  // in the order. A field the caller did not select is not checked.
  if (job.crew_id !== undefined && job.crew_id !== onRoute.crewId) return booked;
  if (job.scheduled_date != null && job.scheduled_date !== onRoute.routeDate) return booked;
  if (job.route_order != null && job.route_order !== onRoute.jobOrder) return booked;
  // Customer-fixed arrival: keep the promised time.
  const promised = clockToMinutes(job.scheduled_start);
  if (promised !== null && promised === clockToMinutes(job.time_window_start)) return booked;
  return { start: onRoute.arrival, end: onRoute.end, fromRoute: true };
}

/** Adds the shown time to each job as `shown_start` / `shown_end` /
 *  `on_route`: plain fields, safe to pass from a Server Component. */
export function withShownTimes<T extends TimedJob>(
  jobs: T[],
  times: Map<string, RouteStopTime> | null | undefined,
): Array<T & { shown_start: string | null; shown_end: string | null; on_route: boolean }> {
  return jobs.map((job) => {
    const t = stopTimeForJob(job, times);
    return { ...job, shown_start: t.start, shown_end: t.end, on_route: t.fromRoute };
  });
}

/** Sort by a clock-time field, earliest first, jobs without a time last.
 *  Stable, so jobs that tie keep the order they came in. */
export function sortByClockTime<T>(items: T[], timeOf: (item: T) => string | null | undefined): T[] {
  const key = (item: T) => clockToMinutes(timeOf(item)) ?? Number.POSITIVE_INFINITY;
  return [...items].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    return ka === kb ? 0 : ka - kb;
  });
}
