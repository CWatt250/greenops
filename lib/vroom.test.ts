import { describe, expect, it } from 'vitest';
import {
  MAX_COUNT_QUANTITY,
  isMeasuredUnit,
  jobServiceMinutes,
  resolveJobDurationMinutes,
} from './vroom';

describe('resolveJobDurationMinutes — job converted from a measured proposal', () => {
  // The rows /api/proposals/[id]/convert writes for a proposal built from the
  // Measure tool: the line quantity is the lawn's square feet / the edging's
  // linear feet, and duration_minutes is the catalog's per-visit duration.
  const measuredJob = {
    estimated_duration_minutes: null,
    scheduled_start: null,
    scheduled_end: null,
    job_services: [
      // Weekly Mowing, 88,816 sq ft at $0.008 per sq ft, catalog 45 min.
      { duration_minutes: 45, quantity: 88816, service: { unit: 'per_sqft', category: 'mowing' } },
      // Edging, 491 ft at $0.50 per ft. The catalog prices it "per unit", so
      // only the size of the quantity says it is a length. Catalog 20 min.
      { duration_minutes: 20, quantity: 491, service: { unit: 'per_unit', category: 'edging' } },
    ],
  };

  it('plans one visit of each service, not minutes per square foot or per foot', () => {
    // Before the fix this was 45 × 88,816 + 20 × 491 = 4,006,540 minutes
    // (about 66,776 hours).
    expect(resolveJobDurationMinutes(measuredJob)).toBe(65);
  });

  it('stays sane when the row has no catalog service to read a unit from', () => {
    expect(
      resolveJobDurationMinutes({
        job_services: [{ duration_minutes: 30, quantity: 88816, service: null }],
      }),
    ).toBe(30);
  });
});

describe('resolveJobDurationMinutes — counts still multiply', () => {
  it('3 trees × 30 min = 90 min', () => {
    expect(
      resolveJobDurationMinutes({
        job_services: [{ duration_minutes: 30, quantity: 3, service: { unit: 'per_unit' } }],
      }),
    ).toBe(90);
  });

  it('multiplies for flat, per-visit, per-hour and custom (no service) rows', () => {
    expect(
      resolveJobDurationMinutes({
        job_services: [
          { duration_minutes: 60, quantity: 2, service: { unit: 'flat' } },
          { duration_minutes: 45, quantity: 2, service: { unit: 'per_visit' } },
          { duration_minutes: 90, quantity: 1.5, service: { unit: 'per_hour' } },
          { duration_minutes: 10, quantity: 4, service: null },
          { duration_minutes: 15, quantity: 2 },
        ],
      }),
    ).toBe(120 + 90 + 135 + 40 + 30);
  });

  it('treats a missing or non-positive quantity as 1', () => {
    expect(
      resolveJobDurationMinutes({
        job_services: [
          { duration_minutes: 30, quantity: null },
          { duration_minutes: 30, quantity: 0 },
        ],
      }),
    ).toBe(60);
  });

  it('mixes measured and counted rows on one job', () => {
    expect(
      resolveJobDurationMinutes({
        job_services: [
          { duration_minutes: 45, quantity: 12000, service: { unit: 'per_sqft' } },
          { duration_minutes: 30, quantity: 3, service: { unit: 'per_unit' } },
        ],
      }),
    ).toBe(45 + 90);
  });
});

describe('jobServiceMinutes', () => {
  it('never multiplies a service priced by area or volume, however small the quantity', () => {
    expect(jobServiceMinutes({ duration_minutes: 45, quantity: 40, unit: 'per_sqft' })).toBe(45);
    expect(jobServiceMinutes({ duration_minutes: 120, quantity: 22, unit: 'per_yard' })).toBe(120);
  });

  it('multiplies up to the count limit and not past it', () => {
    expect(
      jobServiceMinutes({ duration_minutes: 10, quantity: MAX_COUNT_QUANTITY, unit: 'per_unit' }),
    ).toBe(10 * MAX_COUNT_QUANTITY);
    expect(
      jobServiceMinutes({ duration_minutes: 10, quantity: MAX_COUNT_QUANTITY + 1, unit: 'per_unit' }),
    ).toBe(10);
  });

  it('returns 0 when the row has no duration', () => {
    expect(jobServiceMinutes({ duration_minutes: null, quantity: 3 })).toBe(0);
    expect(jobServiceMinutes({ duration_minutes: 0, quantity: 3 })).toBe(0);
  });
});

describe('isMeasuredUnit', () => {
  it('recognises the catalog units that measure the property', () => {
    expect(isMeasuredUnit('per_sqft')).toBe(true);
    expect(isMeasuredUnit('per_yard')).toBe(true);
  });

  it('accepts the spaced form the proposal wizard writes', () => {
    expect(isMeasuredUnit('per sqft')).toBe(true);
    expect(isMeasuredUnit(' Per Yard ')).toBe(true);
  });

  it('leaves count-like and time units alone', () => {
    for (const u of ['per_unit', 'per unit', 'each', 'flat', 'per_visit', 'visit', 'per_hour', '', null, undefined]) {
      expect(isMeasuredUnit(u), String(u)).toBe(false);
    }
  });
});
