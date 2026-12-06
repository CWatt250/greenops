import { beforeEach, describe, expect, it, vi } from 'vitest';
import { estimateDriveMatrix, HOSTED_VROOM_URL, mapboxDriveMatrix, optimizeProblem, resetHostedPause } from './route-optimizer';
import type { LngLat, SolverProblem } from './route-solver';

const depot: LngLat = [-119.1735, 46.2116];
const problem: SolverProblem = {
  vehicles: [{ id: 1, start: depot, end: depot }],
  jobs: [
    { id: 0, location: [-119.28, 46.28], service: 1800 },
    { id: 1, location: [-119.12, 46.2], service: 1800 },
    { id: 2, location: [-119.27, 46.27], service: 1800 },
    { id: 3, location: [-119.13, 46.21], service: 1800 },
  ],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A stand-in for Mapbox: drive seconds from straight-line distance. */
function fakeMatrix(url: string) {
  const coords = decodeURIComponent(url.split('/driving/')[1].split('?')[0]).split(';').map((c) => c.split(',').map(Number) as LngLat);
  return json({ code: 'Ok', durations: estimateDriveMatrix(coords) });
}

const jobOrder = (result: unknown) =>
  ((result as { routes: Array<{ steps: Array<{ type: string; id?: number }> }> }).routes[0].steps)
    .filter((s) => s.type === 'job').map((s) => s.id);

beforeEach(() => { resetHostedPause(); vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('optimizeProblem', () => {
  it('passes the hosted answer through when the hosted service works', async () => {
    const hosted = { code: 0, routes: [{ vehicle: 1, steps: [{ type: 'job', id: 2 }], duration: 10 }], unassigned: [] };
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(HOSTED_VROOM_URL);
      expect((init?.headers as Record<string, string>).Authorization).toBe('key-123');
      return json(hosted);
    });
    const out = await optimizeProblem(problem, { hostedKey: 'key-123', mapboxToken: 'pk.x', fetchImpl });
    expect(out.engine).toBe('hosted-vroom');
    expect(out.result).toEqual(hosted);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('solves it in-house on Mapbox drive times when the hosted service refuses the key', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(url.startsWith(HOSTED_VROOM_URL) ? 'hosted' : 'mapbox');
      return url.startsWith(HOSTED_VROOM_URL) ? json({ error: 'Access to this API has been disallowed' }, 403) : fakeMatrix(url);
    });
    const out = await optimizeProblem(problem, { hostedKey: 'bad', mapboxToken: 'pk.x', fetchImpl });
    expect(out.ok).toBe(true);
    expect(out.engine).toBe('built-in');
    expect(out.driveTimes).toBe('mapbox');
    // The two north-west stops are served together, as are the two by the depot.
    const order = jobOrder(out.result);
    expect(Math.abs(order.indexOf(0) - order.indexOf(2))).toBe(1);
    expect(Math.abs(order.indexOf(1) - order.indexOf(3))).toBe(1);

    // A refusal is remembered: the next optimize does not ask the hosted service again.
    await optimizeProblem(problem, { hostedKey: 'bad', mapboxToken: 'pk.x', fetchImpl });
    expect(calls).toEqual(['hosted', 'mapbox', 'mapbox']);
  });

  it('asks the hosted service again once the pause has passed', async () => {
    let clock = 1_000_000;
    const fetchImpl = vi.fn(async (url: string) => (url.startsWith(HOSTED_VROOM_URL) ? json({}, 410) : fakeMatrix(url)));
    const deps = { hostedKey: 'k', mapboxToken: 'pk.x', fetchImpl, now: () => clock };
    await optimizeProblem(problem, deps);
    clock += 16 * 60_000;
    await optimizeProblem(problem, deps);
    expect(fetchImpl.mock.calls.filter(([u]) => u.startsWith(HOSTED_VROOM_URL))).toHaveLength(2);
  });

  it('skips the hosted service when no key is set', async () => {
    const fetchImpl = vi.fn(async (url: string) => fakeMatrix(url));
    const out = await optimizeProblem(problem, { mapboxToken: 'pk.x', fetchImpl });
    expect(out.engine).toBe('built-in');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('still returns a route when Mapbox is out too (estimated drive times)', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('network down'); });
    const out = await optimizeProblem(problem, { hostedKey: 'k', mapboxToken: 'pk.x', fetchImpl });
    expect(out.ok).toBe(true);
    expect(out.engine).toBe('built-in');
    expect(out.driveTimes).toBe('estimated');
    expect(jobOrder(out.result)).toHaveLength(4);
  });

  it('treats a hosted answer without routes as a failure', async () => {
    const fetchImpl = vi.fn(async (url: string) => (url.startsWith(HOSTED_VROOM_URL) ? json({ code: 3, error: 'bad input' }) : fakeMatrix(url)));
    const out = await optimizeProblem(problem, { hostedKey: 'k', mapboxToken: 'pk.x', fetchImpl });
    expect(out.engine).toBe('built-in');
  });
});

describe('mapboxDriveMatrix', () => {
  it('uses one request for a normal day', async () => {
    const pts = Array.from({ length: 10 }, (_, i) => [-119.2 + i * 0.01, 46.2] as LngLat);
    const fetchImpl = vi.fn(async (url: string) => fakeMatrix(url));
    const m = await mapboxDriveMatrix(pts, { mapboxToken: 'pk.x', fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(m).toEqual(estimateDriveMatrix(pts));
  });

  it('stitches a big day together from several requests of at most 25 points', async () => {
    const pts = Array.from({ length: 40 }, (_, i) => [-119.3 + i * 0.005, 46.2 + (i % 5) * 0.01] as LngLat);
    const sizes: number[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      sizes.push(decodeURIComponent(url.split('/driving/')[1].split('?')[0]).split(';').length);
      // Scale the answer so we can tell real values from the estimate fallback.
      const res = await fakeMatrix(url).json() as { durations: number[][] };
      return json({ code: 'Ok', durations: res.durations.map((r) => r.map((d) => d * 2)) });
    });
    const m = await mapboxDriveMatrix(pts, { mapboxToken: 'pk.x', fetchImpl });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(25);
    expect(m).toEqual(estimateDriveMatrix(pts).map((r) => r.map((d) => d * 2)));
  });

  it('returns null without a token or when Mapbox says no', async () => {
    const pts: LngLat[] = [[-119.2, 46.2], [-119.1, 46.2]];
    expect(await mapboxDriveMatrix(pts, { fetchImpl: vi.fn() })).toBeNull();
    expect(await mapboxDriveMatrix(pts, { mapboxToken: 'pk.x', fetchImpl: vi.fn(async () => json({ message: 'Forbidden' }, 403)) })).toBeNull();
  });
});
