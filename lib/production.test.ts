import { describe, expect, it } from 'vitest';
import {
  MIN_RELIABLE_JOBS,
  MIN_SQFT_QUANTITY,
  computeProductionRates,
  describeLinePace,
  describeRate,
  describeRateShort,
  estimateVisitLabor,
  formatLaborCost,
  formatLaborHours,
  formatPace,
  laborShares,
  loadedHourlyRate,
  onSiteMinutes,
  plannedMinutes,
  propertySqft,
  toProductionJob,
  unitKindOf,
  type ProductionJob,
  type ProductionJobLine,
  type ProductionJobRow,
} from './production';

// ── fixtures ─────────────────────────────────────────────────────────────

function line(over: Partial<ProductionJobLine> = {}): ProductionJobLine {
  return {
    serviceId: 'mow',
    serviceName: 'Weekly Mowing',
    category: 'mowing',
    unit: 'per_sqft',
    estimatedDurationMinutes: 45,
    quantity: 1,
    durationMinutes: 30,
    ...over,
  };
}

const edging = (over: Partial<ProductionJobLine> = {}) =>
  line({
    serviceId: 'edge', serviceName: 'Edging', category: 'edging', unit: 'per_unit',
    estimatedDurationMinutes: 20, durationMinutes: 10, ...over,
  });

const aeration = (over: Partial<ProductionJobLine> = {}) =>
  line({
    serviceId: 'aer', serviceName: 'Aeration', category: 'aeration', unit: 'flat',
    estimatedDurationMinutes: 60, durationMinutes: 60, ...over,
  });

let seq = 0;
function job(over: Partial<ProductionJob> = {}): ProductionJob {
  seq += 1;
  return {
    id: `job-${seq}`,
    laborHours: 2,
    crewId: 'crew-a',
    crewName: 'Crew A',
    crewColor: '#111111',
    turfSqft: 10_000,
    onSiteMinutes: 60,
    lines: [line()],
    ...over,
  };
}

function only(jobs: ProductionJob[], serviceId: string) {
  const found = computeProductionRates(jobs).find((r) => r.serviceId === serviceId);
  if (!found) throw new Error(`no rate for ${serviceId}`);
  return found;
}

// ── units and planned minutes ────────────────────────────────────────────

describe('unitKindOf', () => {
  it('maps every price-book unit', () => {
    expect(unitKindOf('per_sqft')).toBe('sqft');
    expect(unitKindOf('flat')).toBe('visit');
    expect(unitKindOf('per_visit')).toBe('visit');
    expect(unitKindOf('per_hour')).toBe('hour');
    expect(unitKindOf('per_yard')).toBe('yard');
    expect(unitKindOf('per_unit')).toBe('unit');
  });

  it('treats a missing or unknown unit as a plain quantity', () => {
    expect(unitKindOf(null)).toBe('unit');
    expect(unitKindOf(undefined)).toBe('unit');
    expect(unitKindOf('per_mile')).toBe('unit');
  });
});

describe('plannedMinutes', () => {
  it('multiplies minutes by quantity', () => {
    expect(plannedMinutes(edging({ durationMinutes: 10, quantity: 3 }))).toBe(30);
  });

  it('does not multiply by quantity on per-sq-ft lines (quantity is an area)', () => {
    expect(plannedMinutes(line({ durationMinutes: 30, quantity: 12_000 }))).toBe(30);
  });

  it('falls back to the price-book minutes when the line has none', () => {
    expect(plannedMinutes(edging({ durationMinutes: null, quantity: 2 }))).toBe(40);
    expect(plannedMinutes(edging({ durationMinutes: 0 }))).toBe(20);
  });

  it('treats a zero or missing quantity as one', () => {
    expect(plannedMinutes(edging({ quantity: 0 }))).toBe(10);
    expect(plannedMinutes(edging({ quantity: null }))).toBe(10);
  });

  it('returns null when no minutes are known anywhere', () => {
    expect(plannedMinutes(edging({ durationMinutes: null, estimatedDurationMinutes: null }))).toBeNull();
    expect(plannedMinutes(edging({ durationMinutes: NaN, estimatedDurationMinutes: -5 }))).toBeNull();
  });
});

describe('laborShares', () => {
  it('gives a single line everything', () => {
    expect(laborShares([line()])).toEqual([1]);
  });

  it('splits in proportion to planned minutes', () => {
    const shares = laborShares([line({ durationMinutes: 30 }), edging({ durationMinutes: 10 })]);
    expect(shares[0]).toBeCloseTo(0.75, 10);
    expect(shares[1]).toBeCloseTo(0.25, 10);
  });

  it('counts quantity in the split', () => {
    const shares = laborShares([
      edging({ durationMinutes: 10, quantity: 3 }),
      aeration({ durationMinutes: 30, quantity: 1 }),
    ]);
    expect(shares).toEqual([0.5, 0.5]);
  });

  it('splits equally when no line has minutes', () => {
    const bare = { durationMinutes: null, estimatedDurationMinutes: null };
    expect(laborShares([line(bare), edging(bare), aeration(bare)])).toEqual([1 / 3, 1 / 3, 1 / 3]);
  });

  it('splits equally when only some lines have minutes', () => {
    const shares = laborShares([
      line({ durationMinutes: 90 }),
      edging({ durationMinutes: null, estimatedDurationMinutes: null }),
    ]);
    expect(shares).toEqual([0.5, 0.5]);
  });

  it('always sums to 1 and returns nothing for no lines', () => {
    const shares = laborShares([line({ durationMinutes: 7 }), edging({ durationMinutes: 13 }), aeration()]);
    expect(shares.reduce((s, n) => s + n, 0)).toBeCloseTo(1, 10);
    expect(laborShares([])).toEqual([]);
  });
});

// ── rates ────────────────────────────────────────────────────────────────

describe('computeProductionRates', () => {
  it('returns nothing for no jobs', () => {
    expect(computeProductionRates([])).toEqual([]);
  });

  it('computes a per-sq-ft rate from property size and labor hours', () => {
    const rate = only([
      job({ laborHours: 2, turfSqft: 10_000 }),
      job({ laborHours: 1, turfSqft: 8_000 }),
      job({ laborHours: 3, turfSqft: 18_000 }),
    ], 'mow');
    expect(rate.jobs).toBe(3);
    expect(rate.sampleSize).toBe(3);
    expect(rate.laborHours).toBeCloseTo(6, 10);
    expect(rate.units).toBe(36_000);
    expect(rate.unitsPerLaborHour).toBeCloseTo(6_000, 10);
    // 6 labor-hours = 360 labor-minutes over 36 thousand sq ft.
    expect(rate.minutesPer1000Sqft).toBeCloseTo(10, 10);
    expect(rate.laborHoursPerVisit).toBeCloseTo(2, 10);
    expect(rate.unitKind).toBe('sqft');
    expect(rate.estimatedDurationMinutes).toBe(45);
  });

  it('weights the rate by hours instead of averaging per-job rates', () => {
    const rate = only([
      job({ laborHours: 1, turfSqft: 20_000 }), // 20,000 / hr
      job({ laborHours: 9, turfSqft: 20_000 }), // 2,222 / hr
    ], 'mow');
    expect(rate.unitsPerLaborHour).toBeCloseTo(4_000, 10); // 40,000 ÷ 10, not 11,111
  });

  it('uses the property size, not the line quantity, for per-sq-ft services', () => {
    const rate = only([job({ laborHours: 2, turfSqft: 10_000, lines: [line({ quantity: 999 })] })], 'mow');
    expect(rate.units).toBe(10_000);
  });

  it('splits a job across its lines by planned minutes', () => {
    const jobs = [job({
      laborHours: 4,
      turfSqft: 12_000,
      lines: [line({ durationMinutes: 30 }), edging({ durationMinutes: 10, quantity: 1 })],
    })];
    const mow = only(jobs, 'mow');
    const edge = only(jobs, 'edge');
    expect(mow.laborHours).toBeCloseTo(3, 10);
    expect(edge.laborHours).toBeCloseTo(1, 10);
    expect(mow.unitsPerLaborHour).toBeCloseTo(4_000, 10);
    expect(edge.unitsPerLaborHour).toBeCloseTo(1, 10);
    expect(mow.laborHours + edge.laborHours).toBeCloseTo(4, 10);
  });

  it('uses the line quantity for per-unit, per-yard and per-hour services', () => {
    const mulch = (q: number) => line({
      serviceId: 'mulch', serviceName: 'Mulch', unit: 'per_yard', durationMinutes: 60, quantity: q,
    });
    const rate = only([
      job({ laborHours: 6, lines: [mulch(4)] }),
      job({ laborHours: 4, lines: [mulch(6)] }),
    ], 'mulch');
    expect(rate.unitKind).toBe('yard');
    expect(rate.units).toBe(10);
    expect(rate.unitsPerLaborHour).toBeCloseTo(1, 10);
    expect(rate.minutesPer1000Sqft).toBeNull();
  });

  it('counts a flat service as one visit whatever the quantity', () => {
    const rate = only([
      job({ laborHours: 2, lines: [aeration({ quantity: 1 })] }),
      job({ laborHours: 4, lines: [aeration({ quantity: 5 })] }),
    ], 'aer');
    expect(rate.unitKind).toBe('visit');
    expect(rate.units).toBe(2);
    expect(rate.unitsPerLaborHour).toBeCloseTo(2 / 6, 10);
    expect(rate.laborHoursPerVisit).toBeCloseTo(3, 10);
  });

  it('leaves a per-sq-ft job with no size out of the rate but still counts it', () => {
    const rate = only([
      job({ laborHours: 2, turfSqft: 10_000 }),
      job({ laborHours: 50, turfSqft: null }),
      job({ laborHours: 2, turfSqft: 0 }),
    ], 'mow');
    expect(rate.jobs).toBe(3);
    expect(rate.sampleSize).toBe(1);
    expect(rate.jobsWithoutSize).toBe(2);
    expect(rate.laborHours).toBeCloseTo(54, 10);
    expect(rate.ratedLaborHours).toBeCloseTo(2, 10);
    expect(rate.unitsPerLaborHour).toBeCloseTo(5_000, 10); // the 50 h job cannot drag it down
    expect(rate.laborHoursPerVisit).toBeCloseTo(18, 10);
  });

  it('has no rate at all when no job has a size', () => {
    const rate = only([job({ turfSqft: null }), job({ turfSqft: null })], 'mow');
    expect(rate.unitsPerLaborHour).toBeNull();
    expect(rate.minutesPer1000Sqft).toBeNull();
    expect(rate.sampleSize).toBe(0);
    expect(rate.reliable).toBe(false);
    expect(rate.jobsWithoutSize).toBe(2);
  });

  it('leaves a zero-quantity line out of a quantity-based rate', () => {
    const rate = only([
      job({ laborHours: 1, lines: [edging({ quantity: 4 })] }),
      job({ laborHours: 1, lines: [edging({ quantity: 0 })] }),
    ], 'edge');
    expect(rate.sampleSize).toBe(1);
    expect(rate.jobsWithoutSize).toBe(1);
    expect(rate.unitsPerLaborHour).toBeCloseTo(4, 10);
  });

  it('skips jobs with no clocked hours, bad hours or no lines', () => {
    const rates = computeProductionRates([
      job({ laborHours: 0 }),
      job({ laborHours: null }),
      job({ laborHours: NaN }),
      job({ laborHours: -3 }),
      job({ laborHours: Infinity }),
      job({ lines: [] }),
    ]);
    expect(rates).toEqual([]);
  });

  it('never produces NaN or Infinity', () => {
    const rates = computeProductionRates([
      job({ laborHours: 1, turfSqft: NaN, onSiteMinutes: NaN }),
      job({ laborHours: 1, turfSqft: Infinity, lines: [line({ durationMinutes: NaN, quantity: NaN })] }),
      job({ laborHours: 0.0001, turfSqft: 5_000 }),
    ]);
    for (const r of rates) {
      for (const f of [r, ...r.crews]) {
        for (const v of Object.values(f)) {
          if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        }
      }
    }
  });

  it('gives a custom line its share of the hours but reports no rate for it', () => {
    const rates = computeProductionRates([job({
      laborHours: 4,
      turfSqft: 10_000,
      lines: [
        line({ durationMinutes: 30 }),
        line({ serviceId: null, serviceName: 'Haul brush', unit: null, durationMinutes: 30 }),
      ],
    })]);
    expect(rates).toHaveLength(1);
    expect(rates[0].serviceId).toBe('mow');
    expect(rates[0].laborHours).toBeCloseTo(2, 10);
  });

  it('counts a job once when the same service is on two lines', () => {
    const rate = only([job({
      laborHours: 4,
      turfSqft: 10_000,
      lines: [line({ durationMinutes: 30 }), line({ durationMinutes: 30 })],
    })], 'mow');
    expect(rate.jobs).toBe(1);
    expect(rate.laborHours).toBeCloseTo(4, 10);
    expect(rate.units).toBe(10_000); // the lawn once, not twice
  });

  it('adds up quantities when a quantity-based service is on two lines', () => {
    const rate = only([job({
      laborHours: 2,
      lines: [edging({ quantity: 3 }), edging({ quantity: 5 })],
    })], 'edge');
    expect(rate.jobs).toBe(1);
    expect(rate.units).toBe(8);
    expect(rate.unitsPerLaborHour).toBeCloseTo(4, 10);
  });

  describe('sample size', () => {
    it(`is not reliable under ${MIN_RELIABLE_JOBS} jobs but still reports the rate`, () => {
      const rate = only([job(), job()], 'mow');
      expect(rate.sampleSize).toBe(2);
      expect(rate.reliable).toBe(false);
      expect(rate.unitsPerLaborHour).toBeCloseTo(5_000, 10);
    });

    it(`is reliable at ${MIN_RELIABLE_JOBS} jobs`, () => {
      expect(only([job(), job(), job()], 'mow').reliable).toBe(true);
    });

    it('counts only jobs with a size toward reliability', () => {
      const rate = only([job(), job(), job({ turfSqft: null }), job({ turfSqft: null })], 'mow');
      expect(rate.jobs).toBe(4);
      expect(rate.sampleSize).toBe(2);
      expect(rate.reliable).toBe(false);
    });
  });

  describe('per crew', () => {
    const jobs = [
      job({ crewId: 'a', crewName: 'Crew A', crewColor: '#aaaaaa', laborHours: 2, turfSqft: 10_000 }),
      job({ crewId: 'a', crewName: 'Crew A', crewColor: '#aaaaaa', laborHours: 2, turfSqft: 10_000 }),
      job({ crewId: 'a', crewName: 'Crew A', crewColor: '#aaaaaa', laborHours: 1, turfSqft: 5_000 }),
      job({ crewId: 'b', crewName: 'Crew B', crewColor: '#bbbbbb', laborHours: 1, turfSqft: 10_000 }),
      job({ crewId: null, crewName: null, crewColor: null, laborHours: 4, turfSqft: 10_000 }),
    ];

    it('breaks the same figures out by crew, fastest first', () => {
      const rate = only(jobs, 'mow');
      expect(rate.crews.map((c) => c.crewName)).toEqual(['Crew B', 'Crew A', 'No crew assigned']);
      const [b, a, none] = rate.crews;
      expect(b.unitsPerLaborHour).toBeCloseTo(10_000, 10);
      expect(b.jobs).toBe(1);
      expect(b.reliable).toBe(false);
      expect(a.unitsPerLaborHour).toBeCloseTo(5_000, 10);
      expect(a.jobs).toBe(3);
      expect(a.reliable).toBe(true);
      expect(a.minutesPer1000Sqft).toBeCloseTo(12, 10);
      expect(a.crewColor).toBe('#aaaaaa');
      expect(none.crewId).toBeNull();
      expect(none.unitsPerLaborHour).toBeCloseTo(2_500, 10);
    });

    it('adds up to the service totals', () => {
      const rate = only(jobs, 'mow');
      expect(rate.crews.reduce((s, c) => s + c.jobs, 0)).toBe(rate.jobs);
      expect(rate.crews.reduce((s, c) => s + c.laborHours, 0)).toBeCloseTo(rate.laborHours, 10);
      expect(rate.crews.reduce((s, c) => s + c.units, 0)).toBe(rate.units);
    });
  });

  describe('time on site', () => {
    it('averages on-site minutes over jobs that have them', () => {
      const rate = only([
        job({ onSiteMinutes: 40 }),
        job({ onSiteMinutes: 60 }),
        job({ onSiteMinutes: null }),
      ], 'mow');
      expect(rate.onSiteSample).toBe(2);
      expect(rate.avgOnSiteMinutesPerVisit).toBeCloseTo(50, 10);
    });

    it('splits on-site minutes across lines like the hours', () => {
      const jobs = [job({
        onSiteMinutes: 80,
        lines: [line({ durationMinutes: 30 }), edging({ durationMinutes: 10 })],
      })];
      expect(only(jobs, 'mow').avgOnSiteMinutesPerVisit).toBeCloseTo(60, 10);
      expect(only(jobs, 'edge').avgOnSiteMinutesPerVisit).toBeCloseTo(20, 10);
    });

    it('is null when no job has start and finish times', () => {
      const rate = only([job({ onSiteMinutes: null })], 'mow');
      expect(rate.avgOnSiteMinutesPerVisit).toBeNull();
      expect(rate.onSiteSample).toBe(0);
    });
  });

  it('lists the busiest service first', () => {
    const rates = computeProductionRates([
      job({ lines: [aeration()] }),
      job({ lines: [line(), edging()] }),
      job({ lines: [line()] }),
    ]);
    expect(rates.map((r) => r.serviceId)).toEqual(['mow', 'aer', 'edge']);
  });
});

// ── database rows ────────────────────────────────────────────────────────

describe('onSiteMinutes', () => {
  it('measures start to finish in minutes', () => {
    expect(onSiteMinutes('2026-06-12T08:00:00Z', '2026-06-12T09:30:00Z')).toBe(90);
  });

  it('is null for missing, reversed, identical or bad times', () => {
    expect(onSiteMinutes(null, '2026-06-12T09:30:00Z')).toBeNull();
    expect(onSiteMinutes('2026-06-12T08:00:00Z', null)).toBeNull();
    expect(onSiteMinutes('2026-06-12T09:30:00Z', '2026-06-12T08:00:00Z')).toBeNull();
    expect(onSiteMinutes('2026-06-12T08:00:00Z', '2026-06-12T08:00:00Z')).toBeNull();
    expect(onSiteMinutes('nope', '2026-06-12T08:00:00Z')).toBeNull();
  });

  it('ignores a job left open for more than 12 hours', () => {
    expect(onSiteMinutes('2026-06-12T08:00:00Z', '2026-06-12T20:00:00Z')).toBe(720);
    expect(onSiteMinutes('2026-06-12T08:00:00Z', '2026-06-13T08:00:00Z')).toBeNull();
  });
});

describe('propertySqft', () => {
  it('prefers measured turf over the lot size', () => {
    expect(propertySqft({ id: 'c', lot_size_sqft: 20_000, measurement: { total_turf_sqft: 8_500 } })).toBe(8_500);
  });

  it('falls back to the lot size when there is no measurement or no turf on it', () => {
    expect(propertySqft({ id: 'c', lot_size_sqft: 20_000, measurement: null })).toBe(20_000);
    expect(propertySqft({ id: 'c', lot_size_sqft: 20_000, measurement: { total_turf_sqft: 0 } })).toBe(20_000);
    expect(propertySqft({ id: 'c', lot_size_sqft: '15000', measurement: { total_turf_sqft: null } })).toBe(15_000);
  });

  it('is null when nothing is on file', () => {
    expect(propertySqft(null)).toBeNull();
    expect(propertySqft({ id: 'c', lot_size_sqft: null, measurement: null })).toBeNull();
    expect(propertySqft({ id: 'c', lot_size_sqft: 0, measurement: null })).toBeNull();
  });
});

describe('toProductionJob', () => {
  const row: ProductionJobRow = {
    id: 'j1',
    scheduled_date: '2026-06-12',
    actual_labor_hours: '2.50',
    actual_start: '2026-06-12T08:00:00Z',
    actual_end: '2026-06-12T09:15:00Z',
    crew: { id: 'crew-a', name: 'Crew A', color: '#123456' },
    client: { id: 'c1', lot_size_sqft: 20_000, measurement: { total_turf_sqft: '12000.5' } },
    job_services: [
      {
        service_id: 'mow', custom_name: null, quantity: '1.00', duration_minutes: 30, sort_order: 0,
        service: { id: 'mow', name: 'Weekly Mowing', category: 'mowing', unit: 'per_sqft', estimated_duration_minutes: 45 },
      },
      { service_id: null, custom_name: 'Haul brush', quantity: 1, duration_minutes: null, sort_order: 1, service: null },
    ],
  };

  it('maps a database row, coercing numeric strings', () => {
    const j = toProductionJob(row);
    expect(j.laborHours).toBe(2.5);
    expect(j.turfSqft).toBe(12_000.5);
    expect(j.onSiteMinutes).toBe(75);
    expect(j.crewId).toBe('crew-a');
    expect(j.lines[0]).toEqual({
      serviceId: 'mow', serviceName: 'Weekly Mowing', category: 'mowing', unit: 'per_sqft',
      estimatedDurationMinutes: 45, quantity: 1, durationMinutes: 30,
    });
    expect(j.lines[1].serviceId).toBeNull();
    expect(j.lines[1].serviceName).toBe('Haul brush');
  });

  it('treats a line whose price-book service is gone as a custom line', () => {
    const j = toProductionJob({
      ...row,
      job_services: [{
        service_id: 'deleted', custom_name: null, quantity: 1, duration_minutes: 30, service: null,
      }],
    });
    expect(j.lines[0].serviceId).toBeNull();
    expect(j.lines[0].serviceName).toBe('Custom service');
    expect(computeProductionRates([j])).toEqual([]);
  });

  it('survives a row with no crew, client or lines', () => {
    const j = toProductionJob({ ...row, crew: null, client: null, job_services: null, actual_labor_hours: null });
    expect(j.crewId).toBeNull();
    expect(j.turfSqft).toBeNull();
    expect(j.laborHours).toBeNull();
    expect(j.lines).toEqual([]);
    expect(computeProductionRates([j])).toEqual([]);
  });

  it('feeds straight into the rates', () => {
    const [mow] = computeProductionRates([toProductionJob(row)]);
    // Custom line has no minutes → equal split → 1.25 h on mowing.
    expect(mow.laborHours).toBeCloseTo(1.25, 10);
    expect(mow.unitsPerLaborHour).toBeCloseTo(12_000.5 / 1.25, 6);
  });
});

// ── proposal helpers ─────────────────────────────────────────────────────

describe('loadedHourlyRate', () => {
  it('averages rate × (1 + burden) across crew members', () => {
    expect(loadedHourlyRate([
      { hourly_rate: 20, labor_burden_pct: 25 }, // 25
      { hourly_rate: 30, labor_burden_pct: 50 }, // 45
    ], 99)).toBeCloseTo(35, 10);
  });

  it('accepts numeric strings and a missing burden', () => {
    expect(loadedHourlyRate([{ hourly_rate: '24.00', labor_burden_pct: null }], null)).toBe(24);
  });

  it('skips members with no rate', () => {
    expect(loadedHourlyRate([
      { hourly_rate: null, labor_burden_pct: 25 },
      { hourly_rate: 0, labor_burden_pct: 25 },
      { hourly_rate: 20, labor_burden_pct: 0 },
    ], 99)).toBe(20);
  });

  it('falls back to the company default rate, unburdened', () => {
    expect(loadedHourlyRate([], 28)).toBe(28);
    expect(loadedHourlyRate([{ hourly_rate: null, labor_burden_pct: 25 }], '28.00')).toBe(28);
  });

  it('is null when no rate is set anywhere', () => {
    expect(loadedHourlyRate([], null)).toBeNull();
    expect(loadedHourlyRate([], undefined)).toBeNull();
    expect(loadedHourlyRate([], 0)).toBeNull();
  });
});

describe('estimateVisitLabor', () => {
  const sqft = { unitKind: 'sqft' as const, unitsPerLaborHour: 12_000 };

  it('turns a quantity into labor hours and cost', () => {
    const est = estimateVisitLabor(sqft, 30_000, 40);
    expect(est?.laborHours).toBeCloseTo(2.5, 10);
    expect(est?.laborCost).toBeCloseTo(100, 10);
  });

  it('works for quantity-based units', () => {
    const est = estimateVisitLabor({ unitKind: 'yard', unitsPerLaborHour: 0.5 }, 6, 30);
    expect(est?.laborHours).toBeCloseTo(12, 10);
    expect(est?.laborCost).toBeCloseTo(360, 10);
  });

  it('uses the average visit for flat services, ignoring quantity', () => {
    const flat = { unitKind: 'visit' as const, unitsPerLaborHour: 0.4 };
    expect(estimateVisitLabor(flat, 1, 30)?.laborHours).toBeCloseTo(2.5, 10);
    expect(estimateVisitLabor(flat, 3, 30)?.laborHours).toBeCloseTo(2.5, 10);
    expect(estimateVisitLabor(flat, 0, 30)?.laborCost).toBeCloseTo(75, 10);
  });

  it('gives hours without a cost when no hourly rate is set', () => {
    expect(estimateVisitLabor(sqft, 12_000, null)).toEqual({ laborHours: 1, laborCost: null });
    expect(estimateVisitLabor(sqft, 12_000, 0)).toEqual({ laborHours: 1, laborCost: null });
  });

  it('is null without a usable rate or quantity', () => {
    expect(estimateVisitLabor({ unitKind: 'sqft', unitsPerLaborHour: null }, 10_000, 40)).toBeNull();
    expect(estimateVisitLabor({ unitKind: 'sqft', unitsPerLaborHour: 0 }, 10_000, 40)).toBeNull();
    expect(estimateVisitLabor({ unitKind: 'sqft', unitsPerLaborHour: NaN }, 10_000, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, 0, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, null, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, NaN, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, -5, 40)).toBeNull();
  });

  it('makes no estimate from a placeholder per-sq-ft quantity', () => {
    expect(estimateVisitLabor(sqft, 1, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, MIN_SQFT_QUANTITY - 1, 40)).toBeNull();
    expect(estimateVisitLabor(sqft, MIN_SQFT_QUANTITY, 40)).not.toBeNull();
    // Other units have no such floor — one yard is a real amount of work.
    expect(estimateVisitLabor({ unitKind: 'yard', unitsPerLaborHour: 2 }, 1, 40)?.laborHours).toBe(0.5);
  });

  it('round-trips with a computed rate', () => {
    const [mow] = computeProductionRates([
      job({ laborHours: 2, turfSqft: 10_000 }),
      job({ laborHours: 2, turfSqft: 10_000 }),
      job({ laborHours: 2, turfSqft: 10_000 }),
    ]);
    expect(estimateVisitLabor(mow, 10_000, 30)).toEqual({ laborHours: 2, laborCost: 60 });
  });
});

// ── wording ──────────────────────────────────────────────────────────────

describe('formatPace', () => {
  it('rounds the way a person would say it', () => {
    expect(formatPace(12_437)).toBe('12,400');
    expect(formatPace(1_049)).toBe('1,000');
    expect(formatPace(864)).toBe('860');
    expect(formatPace(86.4)).toBe('86');
    expect(formatPace(1.87)).toBe('1.9');
    expect(formatPace(0.444)).toBe('0.44');
  });

  it('never prints NaN', () => {
    expect(formatPace(NaN)).toBe('0');
    expect(formatPace(-1)).toBe('0');
    expect(formatPace(Infinity)).toBe('0');
  });
});

describe('describeRate', () => {
  it('says it in plain words per unit', () => {
    expect(describeRate({ unitKind: 'sqft', unitsPerLaborHour: 12_437 })).toBe('12,400 sq ft per labor-hour');
    expect(describeRate({ unitKind: 'yard', unitsPerLaborHour: 1.2 })).toBe('1.2 yards per labor-hour');
    expect(describeRate({ unitKind: 'unit', unitsPerLaborHour: 14 })).toBe('14 units per labor-hour');
    expect(describeRate({ unitKind: 'hour', unitsPerLaborHour: 0.5 })).toBe('0.50 billed hours per labor-hour');
  });

  it('reads flat services as labor-hours per visit', () => {
    expect(describeRate({ unitKind: 'visit', unitsPerLaborHour: 0.5 })).toBe('2.0 labor-hours per visit');
  });

  it('has a short form', () => {
    expect(describeRateShort({ unitKind: 'sqft', unitsPerLaborHour: 12_437 })).toBe('12,400 sq ft/labor-hr');
    expect(describeRateShort({ unitKind: 'visit', unitsPerLaborHour: 0.5 })).toBe('2.0 labor-hrs a visit');
  });

  it('is null when there is no rate', () => {
    expect(describeRate({ unitKind: 'sqft', unitsPerLaborHour: null })).toBeNull();
    expect(describeRateShort({ unitKind: 'sqft', unitsPerLaborHour: 0 })).toBeNull();
  });
});

describe('formatLaborHours / formatLaborCost', () => {
  it('formats hours to one decimal', () => {
    expect(formatLaborHours(7.24)).toBe('7.2');
    expect(formatLaborHours(0.1)).toBe('0.1');
    expect(formatLaborHours(0.04)).toBe('under 0.1');
    expect(formatLaborHours(NaN)).toBe('0');
    expect(formatLaborHours(0)).toBe('0');
  });

  it('formats cost in whole dollars, cents under $10', () => {
    expect(formatLaborCost(420.4)).toBe('$420');
    expect(formatLaborCost(1234.5)).toBe('$1,235');
    expect(formatLaborCost(10)).toBe('$10');
    expect(formatLaborCost(2.6)).toBe('$2.60');
    expect(formatLaborCost(NaN)).toBe('$0');
    expect(formatLaborCost(-4)).toBe('$0');
  });
});

describe('describeLinePace', () => {
  const sqft = { unitKind: 'sqft' as const, unitsPerLaborHour: 12_437 };

  it('writes the full line', () => {
    expect(describeLinePace(sqft, { laborHours: 7.2, laborCost: 420 }))
      .toBe('Actual pace 12,400 sq ft/labor-hr · about 7.2 labor-hrs · $420 labor a visit');
  });

  it('leaves the dollars off when no hourly rate is set', () => {
    expect(describeLinePace(sqft, { laborHours: 7.2, laborCost: null }))
      .toBe('Actual pace 12,400 sq ft/labor-hr · about 7.2 labor-hrs a visit');
  });

  it('asks for the lawn size when a per-sq-ft line has no real quantity', () => {
    expect(describeLinePace(sqft, null))
      .toBe("Actual pace 12,400 sq ft/labor-hr · enter the lawn's sq ft as Qty to see labor");
  });

  it('shows only the pace for other units with no estimate', () => {
    expect(describeLinePace({ unitKind: 'yard', unitsPerLaborHour: 1.2 }, null))
      .toBe('Actual pace 1.2 yards/labor-hr');
  });

  it('does not repeat the hours for a flat service', () => {
    const flat = { unitKind: 'visit' as const, unitsPerLaborHour: 0.5 };
    expect(describeLinePace(flat, { laborHours: 2, laborCost: 58.75 }))
      .toBe('Actual pace 2.0 labor-hrs a visit · $59 labor a visit');
    expect(describeLinePace(flat, { laborHours: 2, laborCost: null }))
      .toBe('Actual pace 2.0 labor-hrs a visit');
  });

  it('says "under 0.1" for a sliver of work', () => {
    expect(describeLinePace({ unitKind: 'unit', unitsPerLaborHour: 200 }, { laborHours: 0.005, laborCost: 0.15 }))
      .toBe('Actual pace 200 units/labor-hr · under 0.1 labor-hrs · $0.15 labor a visit');
  });

  it('is null when the service has no rate', () => {
    expect(describeLinePace({ unitKind: 'sqft', unitsPerLaborHour: null }, null)).toBeNull();
  });
});
