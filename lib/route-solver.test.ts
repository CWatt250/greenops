import { describe, expect, it } from 'vitest';
import { parseProblem, problemLocations, solveRoutes, type LngLat, type SolverProblem } from './route-solver';

/** Repeatable pseudo-random numbers for building test problems. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

/** n job points + a depot, with a lopsided (one-way-street style) drive-time matrix. */
function makeProblem(n: number, seed: number, extra: Partial<SolverProblem['vehicles'][number]> = {}) {
  const r = rng(seed);
  const depot: LngLat = [-119.17, 46.21];
  const jobs = Array.from({ length: n }, (_, i) => ({
    id: i,
    location: [-119.3 + r() * 0.3, 46.15 + r() * 0.2] as LngLat,
    service: 1800,
  }));
  const problem: SolverProblem = { vehicles: [{ id: 1, start: depot, end: depot, ...extra }], jobs };
  const pts = problemLocations(problem);
  const matrix = pts.map((a, i) => pts.map((b, k) => {
    if (i === k) return 0;
    const d = Math.hypot((a[0] - b[0]) * 76_000, (a[1] - b[1]) * 111_000) / 13;
    return Math.round(d * (1 + 0.25 * r()));
  }));
  return { problem, matrix, pts };
}

function tourSeconds(problem: SolverProblem, matrix: number[][], order: number[]) {
  const pts = problemLocations(problem);
  const at = (p: LngLat) => pts.findIndex((q) => q[0] === p[0] && q[1] === p[1]);
  const depot = at(problem.vehicles[0].start!);
  const stops = order.map((id) => at(problem.jobs.find((j) => j.id === id)!.location));
  let prev = depot;
  let total = 0;
  for (const s of stops) { total += matrix[prev][s]; prev = s; }
  return total + matrix[prev][depot];
}

function bruteForce(problem: SolverProblem, matrix: number[][]) {
  const ids = problem.jobs.map((j) => j.id);
  let best = Infinity;
  const walk = (left: number[], done: number[]) => {
    if (left.length === 0) { best = Math.min(best, tourSeconds(problem, matrix, done)); return; }
    left.forEach((id, i) => walk([...left.slice(0, i), ...left.slice(i + 1)], [...done, id]));
  };
  walk(ids, []);
  return best;
}

const jobIds = (steps: Array<{ type: string; id?: number }>) => steps.filter((s) => s.type === 'job').map((s) => s.id as number);

describe('solveRoutes: one crew', () => {
  it('returns the shortest possible order (checked against every order)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { problem, matrix } = makeProblem(7, seed);
      const sol = solveRoutes(problem, matrix);
      expect(sol.unassigned).toEqual([]);
      const order = jobIds(sol.routes[0].steps);
      expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(tourSeconds(problem, matrix, order)).toBe(bruteForce(problem, matrix));
      expect(sol.routes[0].duration).toBe(tourSeconds(problem, matrix, order));
    }
  });

  it('stays within 2% of the shortest order when a workday window forces the search path', () => {
    for (const seed of [11, 12, 13, 14]) {
      const { problem, matrix } = makeProblem(8, seed, { time_window: [0, 10_000_000] });
      const sol = solveRoutes(problem, matrix);
      const order = jobIds(sol.routes[0].steps);
      expect(order).toHaveLength(8);
      expect(tourSeconds(problem, matrix, order)).toBeLessThanOrEqual(bruteForce(problem, matrix) * 1.02);
    }
  });

  it('beats the booked order on a 25-stop day and gives the same answer every time', () => {
    const { problem, matrix } = makeProblem(25, 77);
    const booked = tourSeconds(problem, matrix, problem.jobs.map((j) => j.id));
    const a = solveRoutes(problem, matrix);
    const b = solveRoutes(problem, matrix);
    expect(jobIds(a.routes[0].steps)).toEqual(jobIds(b.routes[0].steps));
    expect(a.routes[0].duration).toBeLessThan(booked * 0.6);
  });

  it('writes VROOM-shaped steps: start, the jobs, end', () => {
    const { problem, matrix } = makeProblem(4, 9);
    const sol = solveRoutes(problem, matrix);
    const types = sol.routes[0].steps.map((s) => s.type);
    expect(types[0]).toBe('start');
    expect(types[types.length - 1]).toBe('end');
    expect(sol.code).toBe(0);
    expect(sol.routes[0].vehicle).toBe(1);
    expect(sol.summary.unassigned).toBe(0);
  });

  it('leaves out a stop the crew is not certified for', () => {
    const { problem, matrix } = makeProblem(5, 21);
    problem.jobs[2].skills = [7];
    const sol = solveRoutes(problem, matrix);
    expect(sol.unassigned.map((u) => u.id)).toEqual([2]);
    expect(jobIds(sol.routes[0].steps).sort()).toEqual([0, 1, 3, 4]);
  });

  it('visits a stop inside its time window, and drops one whose window cannot be met', () => {
    const { problem, matrix } = makeProblem(6, 31, { time_window: [0, 100_000] });
    // Stop 5 must be first thing; stop 4 has a window that closed before the day began.
    problem.jobs[5].time_windows = [[0, 4000]];
    problem.jobs[4].time_windows = [[-500, -100]];
    const sol = solveRoutes(problem, matrix);
    expect(sol.unassigned.map((u) => u.id)).toEqual([4]);
    const step = sol.routes[0].steps.find((s) => s.type === 'job' && s.id === 5)!;
    expect(step.arrival).toBeLessThanOrEqual(4000);
  });

  it('does not schedule past the end of the workday', () => {
    const { problem, matrix } = makeProblem(8, 41, { time_window: [0, 3 * 3600] });
    const sol = solveRoutes(problem, matrix);
    // 8 stops × 30 min of work cannot fit in 3 hours.
    expect(sol.unassigned.length).toBeGreaterThan(0);
    const end = sol.routes[0].steps[sol.routes[0].steps.length - 1];
    expect(end.arrival).toBeLessThanOrEqual(3 * 3600);
  });
});

describe('solveRoutes: several crews', () => {
  it('respects the per-crew stop cap', () => {
    const { problem, matrix } = makeProblem(6, 51);
    const depot = problem.vehicles[0].start!;
    problem.vehicles = [1, 2].map((id) => ({ id, start: depot, end: depot, capacity: [3] }));
    problem.jobs.forEach((j) => { j.delivery = [1]; });
    const sol = solveRoutes(problem, matrix);
    expect(sol.unassigned).toEqual([]);
    expect(sol.routes.map((r) => jobIds(r.steps).length).sort()).toEqual([3, 3]);
    const all = sol.routes.flatMap((r) => jobIds(r.steps)).sort((a, b) => a - b);
    expect(all).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('sends a restricted stop to the crew that holds the skill', () => {
    const { problem, matrix } = makeProblem(6, 61);
    const depot = problem.vehicles[0].start!;
    problem.vehicles = [{ id: 1, start: depot, end: depot }, { id: 2, start: depot, end: depot, skills: [7] }];
    problem.jobs[0].skills = [7];
    problem.jobs[3].skills = [7];
    const sol = solveRoutes(problem, matrix);
    expect(sol.unassigned).toEqual([]);
    const crew2 = sol.routes.find((r) => r.vehicle === 2)!;
    expect(jobIds(crew2.steps)).toEqual(expect.arrayContaining([0, 3]));
  });

  it('splits two far-apart clusters between two crews', () => {
    const depot: LngLat = [0, 0];
    const west = [[-1, 0.01], [-1.01, 0], [-1, -0.01]] as LngLat[];
    const east = [[1, 0.01], [1.01, 0], [1, -0.01]] as LngLat[];
    const problem: SolverProblem = {
      vehicles: [1, 2].map((id) => ({ id, start: depot, end: depot, capacity: [4] })),
      jobs: [...west, ...east].map((location, id) => ({ id, location, service: 600, delivery: [1] })),
    };
    const pts = problemLocations(problem);
    const matrix = pts.map((a) => pts.map((b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 5000)));
    const sol = solveRoutes(problem, matrix);
    const groups = sol.routes.map((r) => jobIds(r.steps).sort((a, b) => a - b));
    expect(groups).toEqual(expect.arrayContaining([[0, 1, 2], [3, 4, 5]]));
  });
});

describe('parseProblem', () => {
  it('accepts the payload the route builder sends', () => {
    const body = { vehicles: [{ id: 1, start: [-119, 46], end: [-119, 46], profile: 'driving-car' }], jobs: [{ id: 0, location: [-119.1, 46.1], service: 1800 }] };
    expect(parseProblem(body).ok).toBe(true);
  });
  it('rejects bodies it cannot solve', () => {
    expect(parseProblem(null).ok).toBe(false);
    expect(parseProblem({ vehicles: [], jobs: [] }).ok).toBe(false);
    expect(parseProblem({ vehicles: [{ id: 1 }], jobs: [{ id: 0, location: [null, 46] }] }).ok).toBe(false);
    expect(parseProblem({ vehicles: [{ id: 1, start: 'depot' }], jobs: [] }).ok).toBe(false);
  });
});
