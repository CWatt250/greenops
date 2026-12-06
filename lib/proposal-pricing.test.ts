import { describe, expect, it } from 'vitest';
import { formatUnitPrice, laborMultiplier, lineTotal, type LineItemDraft, type PricingFlags } from './proposal-pricing';

const line = (over: Partial<LineItemDraft>): LineItemDraft => ({
  service_id: 's', description: 'Weekly Mowing', quantity: 1, unit_price: 0, markup_pct: 0, discount_pct: 0,
  frequency: 'one_time', frequency_discount_pct: 0, billing_mode: 'per_visit', ...over,
});

/** The generated `total` column of estimate_line_items (migration 062), in JS. */
function storedTotal(it: LineItemDraft, laborMult: number): number {
  const freq = it.billing_mode === 'per_month' ? 0 : it.frequency_discount_pct ?? 0;
  return Math.round(it.quantity * it.unit_price * laborMult * (1 + it.markup_pct / 100) * (1 - it.discount_pct / 100) * (1 - freq / 100) * 100) / 100;
}

describe('lineTotal', () => {
  it('prices a per-sq-ft weekly line: rate, markup, weekly discount', () => {
    // 88,816 sq ft × $0.008 × 1.20 markup × 0.85 weekly discount
    expect(lineTotal(line({ quantity: 88816, unit_price: 0.008, markup_pct: 20, frequency: 'weekly', frequency_discount_pct: 15 }))).toBe(724.74);
  });

  it('applies the property labor multiplier', () => {
    const flags: PricingFlags = { property_complexity: 'moderate', has_slopes: true, has_dogs: false, has_obstacles: false };
    expect(laborMultiplier(flags)).toBe(1.25);
    expect(lineTotal(line({ quantity: 10, unit_price: 20, markup_pct: 10 }), flags)).toBe(275);
  });
});

describe('the stored total (migration 062) equals the wizard total', () => {
  const flagSets: PricingFlags[] = [
    { property_complexity: 'simple', has_slopes: false, has_dogs: false, has_obstacles: false },
    { property_complexity: 'complex', has_slopes: true, has_dogs: true, has_obstacles: true },
  ];
  const lines = [
    line({ quantity: 88816, unit_price: 0.008, markup_pct: 20, frequency: 'weekly', frequency_discount_pct: 15 }),
    line({ quantity: 1192, unit_price: 0.5, markup_pct: 20, frequency: 'weekly', frequency_discount_pct: 15 }),
    line({ quantity: 88816, unit_price: 0.02, markup_pct: 20, frequency: 'seasonal' }),
    line({ quantity: 1, unit_price: 140, markup_pct: 20, frequency: 'monthly', frequency_discount_pct: 5 }),
    line({ quantity: 3, unit_price: 95, markup_pct: 0, discount_pct: 10, frequency: 'biweekly', frequency_discount_pct: 10 }),
  ];
  for (const flags of flagSets) {
    it(`labor ×${laborMultiplier(flags)}`, () => {
      for (const it_ of lines) expect(storedTotal(it_, laborMultiplier(flags))).toBe(lineTotal(it_, flags));
    });
  }
});

describe('formatUnitPrice', () => {
  it('keeps the decimals of a per-sq-ft rate', () => {
    expect(formatUnitPrice(0.008)).toBe('$0.008');
    expect(formatUnitPrice(0.02)).toBe('$0.02');
    expect(formatUnitPrice(140)).toBe('$140.00');
  });
});
