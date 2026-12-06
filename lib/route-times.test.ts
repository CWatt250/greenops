import { describe, expect, it } from 'vitest';
import {
  buildRouteStopTimes,
  clockToMinutes,
  computeStopArrivals,
  minutesToClock,
  sortByClockTime,
  stopArrivalMinutes,
  stopTimeForJob,
  withShownTimes,
  type DispatchedRouteRow,
} from './route-times';

describe('clock helpers', () => {
  it('reads HH:MM and HH:MM:SS', () => {
    expect(clockToMinutes('08:00')).toBe(480);
    expect(clockToMinutes('11:40:00')).toBe(700);
    expect(clockToMinutes('7:05')).toBe(425);
  });

  it('returns null for missing or unreadable times', () => {
    expect(clockToMinutes(null)).toBeNull();
    expect(clockToMinutes('')).toBeNull();
    expect(clockToMinutes('soon')).toBeNull();
    expect(clockToMinutes('25:00')).toBeNull();
  });

  it('writes a Postgres time and holds a plan that runs past midnight', () => {
    expect(minutesToClock(486)).toBe('08:06:00');
    expect(minutesToClock(13 * 60 + 5)).toBe('13:05:00');
    expect(minutesToClock(24 * 60 + 30)).toBe('23:59:00');
  });
});

describe('computeStopArrivals', () => {
  // The demo route: 9 stops, first stop at the 08:00 day start.
  const demo = [
    { drive_minutes_from_prev: 0, estimated_duration_minutes: 40 },
    { drive_minutes_from_prev: 6, estimated_duration_minutes: 40 },
    { drive_minutes_from_prev: 13, estimated_duration_minutes: 50 },
    { drive_minutes_from_prev: 8, estimated_duration_minutes: 95 },
    { drive_minutes_from_prev: 9, estimated_duration_minutes: 100 },
    { drive_minutes_from_prev: 11, estimated_duration_minutes: 40 },
    { drive_minutes_from_prev: 4, estimated_duration_minutes: 50 },
    { drive_minutes_from_prev: 8, estimated_duration_minutes: 40 },
    { drive_minutes_from_prev: 11, estimated_duration_minutes: 40 },
  ];

  it('adds drive and on-site minutes stop by stop from 08:00', () => {
    expect(computeStopArrivals(demo)).toEqual([
      '08:00:00', // start
      '08:46:00', // + 40 on site + 6 drive
      '09:39:00', // + 40 + 13
      '10:37:00', // + 50 + 8
      '12:21:00', // + 95 + 9
      '14:12:00', // + 100 + 11
      '14:56:00', // + 40 + 4
      '15:54:00', // + 50 + 8
      '16:45:00', // + 40 + 11
    ]);
  });

  it('never goes backwards, whatever order the stops are in', () => {
    const reversed = [...demo].reverse();
    for (const order of [demo, reversed]) {
      const arrivals = stopArrivalMinutes(order);
      for (let i = 1; i < arrivals.length; i++) {
        expect(arrivals[i]).toBeGreaterThanOrEqual(arrivals[i - 1]);
      }
    }
  });

  it('agrees with the route builder\'s "est done": last arrival + last stop = start + drive + work', () => {
    const arrivals = stopArrivalMinutes(demo);
    const totalDrive = demo.reduce((s, st) => s + st.drive_minutes_from_prev, 0);
    const totalWork = demo.reduce((s, st) => s + st.estimated_duration_minutes, 0);
    const last = demo.length - 1;
    expect(arrivals[last] + demo[last].estimated_duration_minutes).toBe(480 + totalDrive + totalWork);
  });

  it('counts a drive to the first stop when the route has one', () => {
    expect(
      computeStopArrivals([
        { drive_minutes_from_prev: 12, estimated_duration_minutes: 30 },
        { drive_minutes_from_prev: 5, estimated_duration_minutes: 30 },
      ]),
    ).toEqual(['08:12:00', '08:47:00']);
  });

  it('uses 30 minutes for a stop with no planned duration and 0 for a missing drive', () => {
    expect(
      computeStopArrivals([
        { drive_minutes_from_prev: null, estimated_duration_minutes: null },
        { drive_minutes_from_prev: undefined, estimated_duration_minutes: 20 },
        {},
      ]),
    ).toEqual(['08:00:00', '08:30:00', '08:50:00']);
  });

  it('holds a stop until its customer window opens and moves later stops with it', () => {
    expect(
      computeStopArrivals([
        { drive_minutes_from_prev: 0, estimated_duration_minutes: 30 },
        { drive_minutes_from_prev: 10, estimated_duration_minutes: 45, time_window_start: '10:00:00' },
        { drive_minutes_from_prev: 5, estimated_duration_minutes: 30 },
      ]),
    ).toEqual(['08:00:00', '10:00:00', '10:50:00']);
  });

  it('does not pull a stop earlier when its window opened before the crew gets there', () => {
    expect(
      computeStopArrivals([
        { drive_minutes_from_prev: 0, estimated_duration_minutes: 60 },
        { drive_minutes_from_prev: 15, estimated_duration_minutes: 30, time_window_start: '07:00' },
      ]),
    ).toEqual(['08:00:00', '09:15:00']);
  });

  it('takes another day start', () => {
    expect(computeStopArrivals([{ estimated_duration_minutes: 30 }, { drive_minutes_from_prev: 10 }], '07:00'))
      .toEqual(['07:00:00', '07:40:00']);
  });

  it('returns nothing for an empty route', () => {
    expect(computeStopArrivals([])).toEqual([]);
  });
});

function route(over: Partial<DispatchedRouteRow> = {}): DispatchedRouteRow {
  return {
    id: 'r1',
    crew_id: 'crew-a',
    route_date: '2026-12-04',
    created_at: '2026-12-04T06:00:00Z',
    route_stops: [],
    ...over,
  };
}

function stop(job_id: string | null, stop_order: number, arrival: string | null, minutes = 40, drive = 10) {
  return {
    job_id,
    stop_order,
    estimated_arrival: arrival,
    estimated_duration_minutes: minutes,
    drive_minutes_from_prev: stop_order === 1 ? 0 : drive,
  };
}

describe('buildRouteStopTimes', () => {
  it('uses the arrivals saved at dispatch', () => {
    const times = buildRouteStopTimes([
      route({ route_stops: [stop('j2', 2, '09:10:00'), stop('j1', 1, '08:00:00')] }),
    ]);
    expect(times.get('j1')).toMatchObject({ arrival: '08:00:00', end: '08:40:00', jobOrder: 1 });
    expect(times.get('j2')).toMatchObject({ arrival: '09:10:00', end: '09:50:00', jobOrder: 2, crewId: 'crew-a' });
  });

  it('works the arrivals out for a route dispatched before they were saved', () => {
    const times = buildRouteStopTimes([
      route({ route_stops: [stop('j1', 1, null), stop('j2', 2, null), stop('j3', 3, null)] }),
    ]);
    expect([...times.values()].map((t) => t.arrival)).toEqual(['08:00:00', '08:50:00', '09:40:00']);
  });

  it('honours the customer window when it works the arrivals out', () => {
    const times = buildRouteStopTimes([
      route({
        route_stops: [
          stop('j1', 1, null),
          { ...stop('j2', 2, null), job: { time_window_start: '11:00:00' } },
        ],
      }),
    ]);
    expect(times.get('j2')?.arrival).toBe('11:00:00');
  });

  it('counts an ad-hoc stop in the clock but not in the job order', () => {
    const times = buildRouteStopTimes([
      route({ route_stops: [stop('j1', 1, null), stop(null, 2, null, 20), stop('j2', 3, null)] }),
    ]);
    // 08:00 + 40 on site + 10 drive = 08:50 at the ad-hoc stop, + 20 + 10.
    expect(times.get('j2')).toMatchObject({ arrival: '09:20:00', jobOrder: 2 });
    expect(times.size).toBe(2);
  });

  it('lets the most recently created route win when a job is on two', () => {
    const times = buildRouteStopTimes([
      route({ id: 'new', created_at: '2026-12-04T07:30:00Z', route_stops: [stop('j1', 1, '08:00:00')] }),
      route({ id: 'old', created_at: '2026-12-04T06:00:00Z', route_stops: [stop('j1', 1, '13:00:00')] }),
    ]);
    expect(times.get('j1')).toMatchObject({ routeId: 'new', arrival: '08:00:00' });
  });
});

describe('stopTimeForJob', () => {
  const times = buildRouteStopTimes([
    route({ route_stops: [stop('j1', 1, '08:00:00'), stop('j2', 2, '08:50:00'), stop('j3', 3, '09:40:00')] }),
  ]);
  const base = { crew_id: 'crew-a', scheduled_date: '2026-12-04' };

  it('shows the route arrival instead of the booked start, so times follow the stop order', () => {
    // Booked times as the crew used to see them after Optimize.
    const jobs = [
      { ...base, id: 'j1', route_order: 1, scheduled_start: '11:40:00', scheduled_end: '12:20:00' },
      { ...base, id: 'j2', route_order: 2, scheduled_start: '10:00:00', scheduled_end: '10:40:00' },
      { ...base, id: 'j3', route_order: 3, scheduled_start: '07:30:00', scheduled_end: '08:10:00' },
    ];
    const shown = jobs.map((j) => stopTimeForJob(j, times));
    expect(shown.map((s) => s.start)).toEqual(['08:00:00', '08:50:00', '09:40:00']);
    expect(shown.map((s) => s.end)).toEqual(['08:40:00', '09:30:00', '10:20:00']);
    expect(shown.every((s) => s.fromRoute)).toBe(true);
  });

  it('gives a time to a dispatched stop that was never booked for one', () => {
    expect(stopTimeForJob({ ...base, id: 'j2', route_order: 2, scheduled_start: null }, times))
      .toEqual({ start: '08:50:00', end: '09:30:00', fromRoute: true });
  });

  it('keeps the booked time for a job that is not on a dispatched route', () => {
    const job = { ...base, id: 'j9', scheduled_start: '13:00:00', scheduled_end: '14:00:00' };
    expect(stopTimeForJob(job, times)).toEqual({ start: '13:00:00', end: '14:00:00', fromRoute: false });
    expect(stopTimeForJob(job, null)).toEqual({ start: '13:00:00', end: '14:00:00', fromRoute: false });
    expect(stopTimeForJob({ id: 'j9' }, times)).toEqual({ start: null, end: null, fromRoute: false });
  });

  it('keeps the booked time once the job no longer matches the route', () => {
    const job = { ...base, id: 'j2', route_order: 2, scheduled_start: '10:00:00' };
    expect(stopTimeForJob({ ...job, crew_id: 'crew-b' }, times).fromRoute).toBe(false);
    expect(stopTimeForJob({ ...job, crew_id: null }, times).fromRoute).toBe(false);
    expect(stopTimeForJob({ ...job, scheduled_date: '2026-12-05' }, times).fromRoute).toBe(false);
    expect(stopTimeForJob({ ...job, route_order: 1 }, times).fromRoute).toBe(false);
  });

  it('does not check a field the caller did not load', () => {
    expect(stopTimeForJob({ id: 'j2', scheduled_start: '10:00:00' }, times).start).toBe('08:50:00');
  });

  it('keeps a customer-fixed arrival (booked start = window start)', () => {
    const exact = {
      ...base, id: 'j2', route_order: 2,
      scheduled_start: '09:00:00', scheduled_end: '09:40:00',
      time_window_start: '09:00', time_window_end: '09:40',
    };
    expect(stopTimeForJob(exact, times)).toEqual({ start: '09:00:00', end: '09:40:00', fromRoute: false });
  });

  it('uses the route arrival for a job with only a customer window', () => {
    const windowed = { ...base, id: 'j2', route_order: 2, scheduled_start: null, time_window_start: '08:30:00' };
    expect(stopTimeForJob(windowed, times).start).toBe('08:50:00');
  });
});

describe('withShownTimes + sortByClockTime', () => {
  const times = buildRouteStopTimes([
    route({ route_stops: [stop('j1', 1, '08:00:00'), stop('j2', 2, '08:50:00')] }),
  ]);

  it('adds plain shown_start / shown_end / on_route fields and keeps the job as it was', () => {
    const [row] = withShownTimes([{ id: 'j2', title: 'Mow', scheduled_start: '10:00:00' }], times);
    expect(row).toEqual({
      id: 'j2', title: 'Mow', scheduled_start: '10:00:00',
      shown_start: '08:50:00', shown_end: '09:30:00', on_route: true,
    });
  });

  it('sorts by the shown time, jobs without a time last, ties in their original order', () => {
    const rows = withShownTimes(
      [
        { id: 'none-a', scheduled_start: null },
        { id: 'j2', scheduled_start: '10:00:00' },
        { id: 'booked', scheduled_start: '08:30:00' },
        { id: 'none-b', scheduled_start: null },
        { id: 'j1', scheduled_start: '11:40:00' },
      ],
      times,
    );
    expect(sortByClockTime(rows, (r) => r.shown_start).map((r) => r.id))
      .toEqual(['j1', 'booked', 'j2', 'none-a', 'none-b']);
  });
});
