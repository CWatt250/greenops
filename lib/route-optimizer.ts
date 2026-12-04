/**
 * Route optimization for /api/optimize-route.
 *
 * Order of engines:
 *   1. The hosted VROOM service (HeiGIT, the people behind OpenRouteService),
 *      when ORS_API_KEY is set and the service answers.
 *   2. The built-in solver (lib/route-solver.ts) on Mapbox drive times.
 *   3. The built-in solver on straight-line estimates, if Mapbox is also out.
 *
 * So "Optimize" always returns a route. Background: on 2026-11-24 the old
 * address `api.openrouteservice.org/optimization` was retired (HTTP 410) and
 * every optimize in the app failed with "Optimization service unavailable".
 *
 * Server-only: reads the hosted key from the caller, never from the browser.
 */
import { distanceMeters } from '@/lib/geo';
import { problemLocations, solveRoutes, type LngLat, type SolverProblem } from '@/lib/route-solver';

/** HeiGIT's current VROOM address. Override with ORS_OPTIMIZATION_URL if it moves again. */
export const HOSTED_VROOM_URL = 'https://api.heigit.org/vroom/v0';

const HOSTED_TIMEOUT_MS = 8_000;
const MATRIX_TIMEOUT_MS = 10_000;
/** Mapbox Matrix takes at most 25 points per request on the driving profile. */
const MATRIX_MAX_POINTS = 25;
const MATRIX_CHUNK = 12;
/** Past this many points the matrix would need too many requests; estimate instead. */
const MATRIX_MAX_TOTAL = 84;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type DriveTimeSource = 'mapbox' | 'estimated';

export interface OptimizeOutcome {
  ok: true;
  result: unknown;
  engine: 'hosted-vroom' | 'built-in';
  driveTimes?: DriveTimeSource;
}

export interface OptimizeDeps {
  /** Key for the hosted VROOM service. Empty = go straight to the built-in solver. */
  hostedKey?: string;
  hostedUrl?: string;
  mapboxToken?: string;
  /** Passed to Mapbox so a URL-restricted token still works for our own site. */
  referer?: string;
  fetchImpl?: FetchLike;
  now?: () => number;
}

// When the hosted service refuses us, stop asking for a while so every
// optimize does not pay for a call that is known to fail.
let hostedPausedUntil = 0;
export function resetHostedPause() { hostedPausedUntil = 0; }

async function withTimeout(fetchImpl: FetchLike, url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function tryHosted(payload: unknown, deps: Required<Pick<OptimizeDeps, 'fetchImpl' | 'now'>> & OptimizeDeps): Promise<unknown | null> {
  if (!deps.hostedKey || deps.now() < hostedPausedUntil) return null;
  try {
    const res = await withTimeout(deps.fetchImpl, deps.hostedUrl || HOSTED_VROOM_URL, {
      method: 'POST',
      headers: { Authorization: deps.hostedKey, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    }, HOSTED_TIMEOUT_MS);
    if (!res.ok) {
      // Refused (bad key, retired address): pause 15 min. Busy or broken: 2 min.
      const refused = res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410;
      hostedPausedUntil = deps.now() + (refused ? 15 : 2) * 60_000;
      console.error(`[optimize] hosted VROOM answered HTTP ${res.status}; using the built-in solver.`);
      return null;
    }
    const data = (await res.json()) as { routes?: unknown; code?: number } | null;
    if (!data || !Array.isArray(data.routes) || (typeof data.code === 'number' && data.code !== 0)) {
      console.error('[optimize] hosted VROOM gave no routes; using the built-in solver.');
      return null;
    }
    return data;
  } catch (err) {
    hostedPausedUntil = deps.now() + 2 * 60_000;
    console.error('[optimize] hosted VROOM unreachable; using the built-in solver.', err);
    return null;
  }
}

/** Drive-time guess without a road network: straight line × 1.4, at 30 mph. */
export function estimateDriveSeconds(a: LngLat, b: LngLat): number {
  const meters = distanceMeters(a[1], a[0], b[1], b[0]);
  return Math.round((meters * 1.4) / 13.4);
}

export function estimateDriveMatrix(points: LngLat[]): number[][] {
  return points.map((a, i) => points.map((b, k) => (i === k ? 0 : estimateDriveSeconds(a, b))));
}

async function matrixRequest(points: LngLat[], deps: Required<Pick<OptimizeDeps, 'fetchImpl'>> & OptimizeDeps): Promise<(number | null)[][] | null> {
  const coords = points.map((p) => `${p[0]},${p[1]}`).join(';');
  const url = `https://api.mapbox.com/directions-matrix/v1/mapbox/driving/${coords}?annotations=duration&access_token=${deps.mapboxToken}`;
  const res = await withTimeout(deps.fetchImpl, url, deps.referer ? { headers: { Referer: deps.referer } } : {}, MATRIX_TIMEOUT_MS);
  if (!res.ok) return null;
  const data = (await res.json()) as { code?: string; durations?: (number | null)[][] } | null;
  if (!data || data.code !== 'Ok' || !Array.isArray(data.durations)) return null;
  return data.durations;
}

/**
 * Real drive times (seconds) between every pair of points, from Mapbox.
 * Returns null when Mapbox cannot be used, so the caller can estimate.
 */
export async function mapboxDriveMatrix(points: LngLat[], deps: OptimizeDeps): Promise<number[][] | null> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  if (!deps.mapboxToken || points.length < 2 || points.length > MATRIX_MAX_TOTAL) return null;
  const n = points.length;
  const out: number[][] = points.map((a, i) => points.map((b, k) => (i === k ? 0 : estimateDriveSeconds(a, b))));
  const fill = (idx: number[], durations: (number | null)[][]) => {
    idx.forEach((gi, i) => idx.forEach((gk, k) => {
      const d = durations[i]?.[k];
      if (gi !== gk && typeof d === 'number' && Number.isFinite(d)) out[gi][gk] = d;
    }));
  };
  try {
    if (n <= MATRIX_MAX_POINTS) {
      const idx = points.map((_, i) => i);
      const d = await matrixRequest(points, { ...deps, fetchImpl });
      if (!d) return null;
      fill(idx, d);
      return out;
    }
    // More points than one request takes: ask for every pair of blocks.
    const blocks: number[][] = [];
    for (let i = 0; i < n; i += MATRIX_CHUNK) blocks.push(points.slice(i, i + MATRIX_CHUNK).map((_, k) => i + k));
    const pairs: number[][] = [];
    for (let a = 0; a < blocks.length; a++) for (let b = a + 1; b < blocks.length; b++) pairs.push([...blocks[a], ...blocks[b]]);
    for (let i = 0; i < pairs.length; i += 4) {
      const batch = pairs.slice(i, i + 4);
      const answers = await Promise.all(batch.map((idx) => matrixRequest(idx.map((g) => points[g]), { ...deps, fetchImpl })));
      for (let k = 0; k < batch.length; k++) {
        const d = answers[k];
        if (!d) return null;
        fill(batch[k], d);
      }
    }
    return out;
  } catch (err) {
    console.error('[optimize] Mapbox drive times failed; estimating from distance.', err);
    return null;
  }
}

export async function optimizeProblem(problem: SolverProblem, deps: OptimizeDeps = {}): Promise<OptimizeOutcome> {
  const full = { ...deps, fetchImpl: deps.fetchImpl ?? (fetch as FetchLike), now: deps.now ?? Date.now };

  const hosted = await tryHosted(problem, full);
  if (hosted) return { ok: true, result: hosted, engine: 'hosted-vroom' };

  const points = problemLocations(problem);
  const real = await mapboxDriveMatrix(points, full);
  const matrix = real ?? estimateDriveMatrix(points);
  return {
    ok: true,
    result: solveRoutes(problem, matrix),
    engine: 'built-in',
    driveTimes: real ? 'mapbox' : 'estimated',
  };
}
