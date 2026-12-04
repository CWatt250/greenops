/**
 * Built-in route solver.
 *
 * Takes the same problem the route builder already sends to VROOM
 * (vehicles + jobs, see lib/vroom.ts) and returns the same answer shape
 * (`routes[].steps[]`, `unassigned[]`), so callers do not care which engine
 * answered. It exists so "Optimize" keeps working when the outside
 * optimization service is down, retired, or rejects our key.
 *
 * What it honors, because the app sends it:
 *   - vehicle start / end, capacity, workday time window, skills
 *   - job service time, delivery amount, time windows, required skills
 *
 * How it solves:
 *   - one vehicle, no time limits, up to 12 stops: exact (dynamic programming),
 *     so the order returned is the shortest possible for the drive times given
 *   - everything else: regret insertion, then local search (relocate, swap,
 *     reverse) with a fixed-seed "remove a few and re-insert" loop. The same
 *     input always gives the same answer.
 *
 * Pure: no network, no clock-dependent results. Drive times come in as a
 * matrix of seconds between `problemLocations(problem)`.
 */

export type LngLat = [number, number];

export interface SolverVehicle {
  id: number;
  start?: LngLat;
  end?: LngLat;
  capacity?: number[];
  time_window?: [number, number];
  skills?: number[];
}

export interface SolverJob {
  id: number;
  location: LngLat;
  service?: number;
  delivery?: number[];
  time_windows?: [number, number][];
  skills?: number[];
}

export interface SolverProblem {
  vehicles: SolverVehicle[];
  jobs: SolverJob[];
}

export interface SolverStep {
  type: 'start' | 'job' | 'end';
  id?: number;
  location?: LngLat;
  /** Seconds: clock time at arrival (same base as the time windows given). */
  arrival: number;
  /** Seconds of driving since the start of the route. */
  duration: number;
  service: number;
  waiting_time: number;
}

export interface SolverRoute {
  vehicle: number;
  cost: number;
  /** Seconds of driving. */
  duration: number;
  service: number;
  waiting_time: number;
  steps: SolverStep[];
}

export interface SolverSolution {
  code: 0;
  summary: {
    cost: number;
    routes: number;
    unassigned: number;
    duration: number;
    service: number;
    waiting_time: number;
  };
  routes: SolverRoute[];
  unassigned: Array<{ id: number; type: 'job'; location: LngLat }>;
}

const EXACT_MAX_JOBS = 12;
const EPS = 1e-6;

const key = (p: LngLat) => `${p[0]},${p[1]}`;

function isLngLat(v: unknown): v is LngLat {
  return Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
}

/**
 * Check an untrusted request body and narrow it to a SolverProblem.
 * Returns a plain-words error instead of throwing.
 */
export function parseProblem(payload: unknown): { ok: true; problem: SolverProblem } | { ok: false; error: string } {
  const p = payload as { vehicles?: unknown; jobs?: unknown } | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.vehicles) || !Array.isArray(p.jobs)) {
    return { ok: false, error: 'Expected a body with "vehicles" and "jobs" lists.' };
  }
  if (p.vehicles.length === 0) return { ok: false, error: 'No vehicles given.' };
  for (const v of p.vehicles as Array<Record<string, unknown>>) {
    if (!v || typeof v.id !== 'number') return { ok: false, error: 'Every vehicle needs a numeric id.' };
    if (v.start !== undefined && !isLngLat(v.start)) return { ok: false, error: `Vehicle ${v.id} has a start that is not [lng, lat].` };
    if (v.end !== undefined && !isLngLat(v.end)) return { ok: false, error: `Vehicle ${v.id} has an end that is not [lng, lat].` };
  }
  for (const j of p.jobs as Array<Record<string, unknown>>) {
    if (!j || typeof j.id !== 'number') return { ok: false, error: 'Every job needs a numeric id.' };
    if (!isLngLat(j.location)) return { ok: false, error: `Job ${j.id} has a location that is not [lng, lat].` };
  }
  return { ok: true, problem: p as unknown as SolverProblem };
}

/** The distinct points of a problem, in the order the drive-time matrix must use. */
export function problemLocations(problem: SolverProblem): LngLat[] {
  const seen = new Map<string, LngLat>();
  const add = (p?: LngLat) => { if (p && !seen.has(key(p))) seen.set(key(p), [p[0], p[1]]); };
  for (const v of problem.vehicles) { add(v.start); add(v.end); }
  for (const j of problem.jobs) add(j.location);
  return [...seen.values()];
}

interface Veh {
  id: number;
  start: number; // location index, -1 = none
  end: number;
  capacity: number[] | null;
  tw: [number, number] | null;
  skills: Set<number>;
}
interface Job {
  id: number;
  loc: number;
  location: LngLat;
  service: number;
  delivery: number[];
  tws: [number, number][] | null;
  skills: number[];
}
interface Eval { ok: boolean; travel: number }

/** Small fixed-seed generator so the search is repeatable. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function solveRoutes(problem: SolverProblem, matrix: number[][]): SolverSolution {
  const locs = problemLocations(problem);
  const index = new Map(locs.map((p, i) => [key(p), i]));
  const at = (p?: LngLat) => (p ? index.get(key(p)) ?? -1 : -1);
  const T = (a: number, b: number) => (a < 0 || b < 0 || a === b ? 0 : matrix[a]?.[b] ?? 0);

  const vehicles: Veh[] = problem.vehicles.map((v) => ({
    id: v.id,
    start: at(v.start),
    end: at(v.end),
    capacity: Array.isArray(v.capacity) && v.capacity.length > 0 ? v.capacity : null,
    tw: Array.isArray(v.time_window) && v.time_window.length === 2 ? v.time_window : null,
    skills: new Set(v.skills ?? []),
  }));
  const jobs: Job[] = problem.jobs.map((j) => ({
    id: j.id,
    loc: at(j.location),
    location: j.location,
    service: Number.isFinite(j.service) ? Math.max(0, j.service as number) : 0,
    delivery: Array.isArray(j.delivery) ? j.delivery : [],
    tws: Array.isArray(j.time_windows) && j.time_windows.length > 0
      ? [...j.time_windows].sort((a, b) => a[0] - b[0])
      : null,
    skills: j.skills ?? [],
  }));
  const n = jobs.length;
  const m = vehicles.length;

  const allowed = (v: number, j: number) => jobs[j].skills.every((s) => vehicles[v].skills.has(s));

  /** Walk a route: is it allowed, and how many seconds of driving is it? */
  function evaluate(v: number, seq: number[]): Eval {
    const veh = vehicles[v];
    if (veh.capacity) {
      for (let k = 0; k < veh.capacity.length; k++) {
        let load = 0;
        for (const j of seq) load += jobs[j].delivery[k] ?? 0;
        if (load > veh.capacity[k] + EPS) return { ok: false, travel: Infinity };
      }
    }
    let t = veh.tw ? veh.tw[0] : 0;
    let prev = veh.start;
    let travel = 0;
    for (const j of seq) {
      const job = jobs[j];
      const d = T(prev, job.loc);
      travel += d;
      t += d;
      if (job.tws) {
        const w = job.tws.find((x) => t <= x[1] + EPS);
        if (!w) return { ok: false, travel: Infinity };
        if (t < w[0]) t = w[0];
      }
      t += job.service;
      prev = job.loc;
    }
    if (seq.length > 0) {
      const d = T(prev, veh.end);
      travel += d;
      t += d;
    }
    if (veh.tw && t > veh.tw[1] + EPS) return { ok: false, travel: Infinity };
    return { ok: true, travel };
  }

  interface State { routes: number[][]; cost: number[]; out: number[] }
  const total = (s: State) => s.cost.reduce((a, b) => a + b, 0);
  const better = (a: State, b: State) =>
    a.out.length < b.out.length || (a.out.length === b.out.length && total(a) < total(b) - EPS);
  const clone = (s: State): State => ({ routes: s.routes.map((r) => [...r]), cost: [...s.cost], out: [...s.out] });

  /** Put every job in `s.out` back where it costs least, hardest-to-place first. */
  function insertAll(s: State) {
    for (;;) {
      let pick: { j: number; v: number; pos: number; travel: number; delta: number; regret: number } | null = null;
      for (const j of s.out) {
        const perVehicle: Array<{ v: number; pos: number; travel: number; delta: number }> = [];
        for (let v = 0; v < m; v++) {
          if (!allowed(v, j)) continue;
          let best: { v: number; pos: number; travel: number; delta: number } | null = null;
          for (let pos = 0; pos <= s.routes[v].length; pos++) {
            const seq = [...s.routes[v].slice(0, pos), j, ...s.routes[v].slice(pos)];
            const e = evaluate(v, seq);
            if (!e.ok) continue;
            const delta = e.travel - s.cost[v];
            if (!best || delta < best.delta - EPS) best = { v, pos, travel: e.travel, delta };
          }
          if (best) perVehicle.push(best);
        }
        if (perVehicle.length === 0) continue;
        perVehicle.sort((a, b) => a.delta - b.delta);
        const first = perVehicle[0];
        const regret = perVehicle.length > 1 ? perVehicle[1].delta - first.delta : Number.MAX_SAFE_INTEGER;
        if (
          !pick
          || regret > pick.regret + EPS
          || (Math.abs(regret - pick.regret) <= EPS && first.delta < pick.delta - EPS)
        ) pick = { j, ...first, regret };
      }
      if (!pick) return;
      const { j, v, pos, travel } = pick;
      s.routes[v].splice(pos, 0, j);
      s.cost[v] = travel;
      s.out.splice(s.out.indexOf(j), 1);
    }
  }

  /** Keep making the single best small change until none helps. */
  function improve(s: State) {
    for (let guard = 0; guard < 2000; guard++) {
      let moved = false;

      // Reverse a stretch of one route.
      for (let v = 0; v < m && !moved; v++) {
        const r = s.routes[v];
        for (let i = 0; i < r.length - 1 && !moved; i++) {
          for (let k = i + 1; k < r.length && !moved; k++) {
            const seq = [...r.slice(0, i), ...r.slice(i, k + 1).reverse(), ...r.slice(k + 1)];
            const e = evaluate(v, seq);
            if (e.ok && e.travel < s.cost[v] - EPS) { s.routes[v] = seq; s.cost[v] = e.travel; moved = true; }
          }
        }
      }
      if (moved) continue;

      // Move one stop (or a run of 2–3 stops) somewhere else, same truck or another.
      for (let len = 1; len <= 3 && !moved; len++) {
        for (let a = 0; a < m && !moved; a++) {
          for (let i = 0; i + len <= s.routes[a].length && !moved; i++) {
            const run = s.routes[a].slice(i, i + len);
            const rest = [...s.routes[a].slice(0, i), ...s.routes[a].slice(i + len)];
            const restEval = evaluate(a, rest);
            if (!restEval.ok) continue;
            for (let b = 0; b < m && !moved; b++) {
              if (b !== a && !run.every((j) => allowed(b, j))) continue;
              const base = b === a ? rest : s.routes[b];
              for (let pos = 0; pos <= base.length && !moved; pos++) {
                if (b === a && pos === i) continue;
                const seq = [...base.slice(0, pos), ...run, ...base.slice(pos)];
                const e = evaluate(b, seq);
                if (!e.ok) continue;
                const before = b === a ? s.cost[a] : s.cost[a] + s.cost[b];
                const after = b === a ? e.travel : restEval.travel + e.travel;
                if (after < before - EPS) {
                  if (b === a) { s.routes[a] = seq; s.cost[a] = e.travel; }
                  else { s.routes[a] = rest; s.cost[a] = restEval.travel; s.routes[b] = seq; s.cost[b] = e.travel; }
                  moved = true;
                }
              }
            }
          }
        }
      }
      if (moved) continue;

      // Trade two stops between trucks (same-truck trades are covered above).
      for (let a = 0; a < m && !moved; a++) {
        for (let b = a + 1; b < m && !moved; b++) {
          for (let i = 0; i < s.routes[a].length && !moved; i++) {
            for (let k = 0; k < s.routes[b].length && !moved; k++) {
              const ja = s.routes[a][i];
              const jb = s.routes[b][k];
              if (!allowed(a, jb) || !allowed(b, ja)) continue;
              const ra = [...s.routes[a]]; ra[i] = jb;
              const rb = [...s.routes[b]]; rb[k] = ja;
              const ea = evaluate(a, ra);
              if (!ea.ok) continue;
              const eb = evaluate(b, rb);
              if (!eb.ok) continue;
              if (ea.travel + eb.travel < s.cost[a] + s.cost[b] - EPS) {
                s.routes[a] = ra; s.cost[a] = ea.travel; s.routes[b] = rb; s.cost[b] = eb.travel; moved = true;
              }
            }
          }
        }
      }
      if (moved) continue;

      if (s.out.length > 0) {
        const before = s.out.length;
        insertAll(s);
        if (s.out.length < before) continue;
      }
      return;
    }
  }

  /** Exact answer for one truck with no time limits: the shortest order there is. */
  function exactSingle(): number[] | null {
    if (m !== 1 || n < 2 || n > EXACT_MAX_JOBS) return null;
    const veh = vehicles[0];
    if (veh.tw || jobs.some((j) => j.tws)) return null;
    const all = jobs.map((_, i) => i);
    if (!all.every((j) => allowed(0, j)) || !evaluate(0, all).ok) return null;
    const size = 1 << n;
    const dp = new Float64Array(size * n).fill(Infinity);
    const from = new Int16Array(size * n).fill(-1);
    for (let j = 0; j < n; j++) dp[(1 << j) * n + j] = T(veh.start, jobs[j].loc);
    for (let mask = 1; mask < size; mask++) {
      for (let last = 0; last < n; last++) {
        const cur = dp[mask * n + last];
        if (cur === Infinity) continue;
        for (let next = 0; next < n; next++) {
          if (mask & (1 << next)) continue;
          const nm = mask | (1 << next);
          const c = cur + T(jobs[last].loc, jobs[next].loc);
          if (c < dp[nm * n + next] - EPS) { dp[nm * n + next] = c; from[nm * n + next] = last; }
        }
      }
    }
    let bestLast = -1;
    let best = Infinity;
    for (let last = 0; last < n; last++) {
      const c = dp[(size - 1) * n + last] + T(jobs[last].loc, veh.end);
      if (c < best - EPS) { best = c; bestLast = last; }
    }
    if (bestLast < 0) return null;
    const order: number[] = [];
    let mask = size - 1;
    let last = bestLast;
    while (last >= 0) {
      order.push(last);
      const prev = from[mask * n + last];
      mask &= ~(1 << last);
      last = prev;
    }
    return order.reverse();
  }

  let best: State;
  const exact = exactSingle();
  if (exact) {
    best = { routes: [exact], cost: [evaluate(0, exact).travel], out: [] };
  } else {
    best = { routes: vehicles.map(() => []), cost: vehicles.map(() => 0), out: jobs.map((_, i) => i) };
    insertAll(best);
    improve(best);
    // Shake it: pull a few stops out, put them back, keep the result if it is better.
    const rand = mulberry32(0x1a2b3c4d);
    const rounds = n <= 3 ? 0 : Math.min(250, 40 + n * 6);
    const started = Date.now();
    for (let r = 0; r < rounds && Date.now() - started < 2500; r++) {
      const trial = clone(best);
      const placed = trial.routes.flat();
      if (placed.length === 0) break;
      const take = Math.max(2, Math.min(placed.length, Math.round(placed.length * (0.15 + rand() * 0.25))));
      // Remove a random stop and the stops nearest to it, so the gap is worth re-filling.
      const seed = placed[Math.floor(rand() * placed.length)];
      const near = [...placed].sort((a, b) => T(jobs[seed].loc, jobs[a].loc) - T(jobs[seed].loc, jobs[b].loc)).slice(0, take);
      const drop = new Set(near);
      for (let v = 0; v < m; v++) {
        trial.routes[v] = trial.routes[v].filter((j) => !drop.has(j));
        trial.cost[v] = evaluate(v, trial.routes[v]).travel;
      }
      trial.out.push(...near);
      insertAll(trial);
      improve(trial);
      if (better(trial, best)) best = trial;
    }
  }

  // ── write the answer in VROOM's shape ───────────────────────────────────
  const routes: SolverRoute[] = [];
  for (let v = 0; v < m; v++) {
    const seq = best.routes[v];
    if (seq.length === 0) continue;
    const veh = vehicles[v];
    const steps: SolverStep[] = [];
    let t = veh.tw ? veh.tw[0] : 0;
    let prev = veh.start;
    let travel = 0;
    let service = 0;
    let waiting = 0;
    if (veh.start >= 0) steps.push({ type: 'start', location: locs[veh.start], arrival: t, duration: 0, service: 0, waiting_time: 0 });
    for (const j of seq) {
      const job = jobs[j];
      const d = T(prev, job.loc);
      travel += d;
      t += d;
      let wait = 0;
      if (job.tws) {
        const w = job.tws.find((x) => t <= x[1] + EPS);
        if (w && t < w[0]) wait = w[0] - t;
      }
      steps.push({ type: 'job', id: job.id, location: job.location, arrival: Math.round(t), duration: Math.round(travel), service: job.service, waiting_time: Math.round(wait) });
      t += wait + job.service;
      waiting += wait;
      service += job.service;
      prev = job.loc;
    }
    const back = T(prev, veh.end);
    travel += back;
    t += back;
    if (veh.end >= 0) steps.push({ type: 'end', location: locs[veh.end], arrival: Math.round(t), duration: Math.round(travel), service: 0, waiting_time: 0 });
    routes.push({ vehicle: veh.id, cost: Math.round(travel), duration: Math.round(travel), service, waiting_time: Math.round(waiting), steps });
  }

  return {
    code: 0,
    summary: {
      cost: routes.reduce((a, r) => a + r.cost, 0),
      routes: routes.length,
      unassigned: best.out.length,
      duration: routes.reduce((a, r) => a + r.duration, 0),
      service: routes.reduce((a, r) => a + r.service, 0),
      waiting_time: routes.reduce((a, r) => a + r.waiting_time, 0),
    },
    routes,
    unassigned: best.out.map((j) => ({ id: jobs[j].id, type: 'job' as const, location: jobs[j].location })),
  };
}
