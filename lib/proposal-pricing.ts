import type {
  BillingMode, LineItemFrequency, PropertyComplexity,
} from '@/types';

export const FREQUENCY_LABELS: Record<LineItemFrequency, string> = {
  one_time: 'One-time',
  weekly: 'Weekly',
  biweekly: 'Bi-weekly',
  monthly: 'Monthly',
  seasonal: 'Seasonal',
  annual: 'Annual',
};

// Number of paid visits per year for each frequency (used for annual value).
export const FREQUENCY_VISITS_PER_YEAR: Record<LineItemFrequency, number> = {
  one_time: 1,
  weekly: 26, // mowing-season weeks
  biweekly: 13,
  monthly: 12,
  seasonal: 4,
  annual: 1,
};

// Auto-applied loyalty discount when a line is set to a recurring frequency.
export const FREQUENCY_DISCOUNT_PCT: Record<LineItemFrequency, number> = {
  one_time: 0,
  weekly: 15,
  biweekly: 10,
  monthly: 5,
  seasonal: 0,
  annual: 0,
};

// Per-flag percent bumps. ADDITIVE — flags sum, then we add to 1.
//   moderate (15) + slopes (10) + dogs (5) = 1 + 0.30 = 1.30
// (Previously these were multiplicative, which produced 1.328 for the
// same flags. Industry convention in landscaping is additive.)
export const COMPLEXITY_PCT: Record<PropertyComplexity, number> = {
  simple: 0,
  moderate: 15,
  complex: 30,
};
export const SLOPE_PCT = 10;
export const DOGS_PCT = 5;
export const OBSTACLES_PCT = 5;

// Back-compat exports for callers that imported the old constants.
export const COMPLEXITY_LABOR_MULTIPLIER: Record<PropertyComplexity, number> = {
  simple: 1,
  moderate: 1.15,
  complex: 1.30,
};
export const SLOPE_MULTIPLIER = 1.10;
export const DOGS_MULTIPLIER = 1.05;

export interface PricingFlags {
  property_complexity: PropertyComplexity;
  has_slopes: boolean;
  has_dogs: boolean;
  has_obstacles: boolean;
}

export interface MultiplierBreakdown {
  factor: number;
  parts: Array<{ label: string; pct: number }>;
}

/** Resolve the labor multiplier as an additive sum of percentage bumps,
 *  plus a parts list so the UI can show the breakdown. */
export function laborMultiplierBreakdown(flags: PricingFlags): MultiplierBreakdown {
  const parts: MultiplierBreakdown['parts'] = [];
  const cPct = COMPLEXITY_PCT[flags.property_complexity];
  if (cPct > 0) parts.push({ label: capitalize(flags.property_complexity), pct: cPct });
  if (flags.has_slopes) parts.push({ label: 'Slopes', pct: SLOPE_PCT });
  if (flags.has_dogs) parts.push({ label: 'Dogs', pct: DOGS_PCT });
  if (flags.has_obstacles) parts.push({ label: 'Obstacles', pct: OBSTACLES_PCT });
  const total = parts.reduce((s, p) => s + p.pct, 0);
  return { factor: 1 + total / 100, parts };
}

export function laborMultiplier(flags: PricingFlags): number {
  return laborMultiplierBreakdown(flags).factor;
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface LineItemDraft {
  service_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  markup_pct: number;
  discount_pct: number;
  frequency: LineItemFrequency;
  frequency_discount_pct: number;
  // New billing fields (migration 013).
  billing_mode?: BillingMode;
  monthly_rate?: number;
  unit?: string | null;
  notes?: string | null;
}

/**
 * Cost of one line item *for the unit it's billed in*:
 *  - per_visit: cost per visit
 *  - per_month: monthly_rate (markup + discount + frequency discount applied)
 */
export function lineTotal(item: LineItemDraft, flags?: PricingFlags): number {
  const labor = flags ? laborMultiplier(flags) : 1;
  if (item.billing_mode === 'per_month') {
    // Monthly billing — base is the monthly rate the dispatcher entered.
    const base = (item.monthly_rate ?? 0) * labor;
    const afterMarkup = base * (1 + item.markup_pct / 100);
    const afterDiscount = afterMarkup * (1 - item.discount_pct / 100);
    return Math.round(afterDiscount * 100) / 100;
  }
  // Per-visit / per-service: classic math.
  const base = item.quantity * item.unit_price * labor;
  const afterMarkup = base * (1 + item.markup_pct / 100);
  const afterDiscount = afterMarkup * (1 - item.discount_pct / 100);
  const afterFrequency = afterDiscount * (1 - (item.frequency_discount_pct ?? 0) / 100);
  return Math.round(afterFrequency * 100) / 100;
}

/** Annual contract value across all recurring lines (both billing modes). */
export function annualValue(items: LineItemDraft[], flags?: PricingFlags): number {
  let total = 0;
  for (const item of items) {
    if (item.billing_mode === 'per_month') {
      total += lineTotal(item, flags) * 12;
    } else {
      const visits = FREQUENCY_VISITS_PER_YEAR[item.frequency] ?? 1;
      total += lineTotal(item, flags) * visits;
    }
  }
  return Math.round(total * 100) / 100;
}

/** Sum of monthly recurring revenue across per_month lines. */
export function monthlyRecurring(items: LineItemDraft[], flags?: PricingFlags): number {
  let total = 0;
  for (const item of items) {
    if (item.billing_mode !== 'per_month') continue;
    total += lineTotal(item, flags);
  }
  return Math.round(total * 100) / 100;
}

/** Sum of per-visit / per-service totals (excludes per_month lines). */
export function perVisitSubtotal(items: LineItemDraft[], flags?: PricingFlags): number {
  let total = 0;
  for (const item of items) {
    if (item.billing_mode === 'per_month') continue;
    total += lineTotal(item, flags);
  }
  return Math.round(total * 100) / 100;
}

/**
 * When the user toggles a recurring line from Per Visit → Per Month, suggest
 * an equivalent monthly rate based on the visit math.
 *   monthly = (per-visit total × visits-per-year) ÷ 12
 * Returns 0 for one-time / annual / seasonal / unconfigured frequencies
 * because monthly billing makes no sense there.
 */
export function suggestedMonthlyRate(
  item: LineItemDraft,
  flags?: PricingFlags
): number {
  // Use a synthetic per-visit version to compute its visit cost.
  const visitCopy: LineItemDraft = { ...item, billing_mode: 'per_visit' };
  const perVisit = lineTotal(visitCopy, flags);
  const visits = FREQUENCY_VISITS_PER_YEAR[item.frequency] ?? 0;
  if (visits <= 1) return 0;
  return Math.round(((perVisit * visits) / 12) * 100) / 100;
}

/**
 * Rough profit margin: revenue - estimated cost / revenue.
 * Cost = labor (assumed 50% of price) + 15% overhead.
 * The threshold colours give the dispatcher a fast read on whether the
 * proposal is healthy.
 */
export function profitMargin(items: LineItemDraft[], flags?: PricingFlags): number {
  const revenue = items.reduce((s, i) => s + lineTotal(i, flags), 0);
  if (revenue === 0) return 0;
  const labor = flags ? laborMultiplier(flags) : 1;
  // Labor portion scales with the multiplier; materials assumed 15% of base.
  const cost = items.reduce((s, i) => {
    const base = i.quantity * i.unit_price;
    return s + base * 0.5 * labor + base * 0.15;
  }, 0);
  return Math.round(((revenue - cost) / revenue) * 100);
}

// Margin thresholds are owned by the shared util in lib/margin-colors.ts —
// re-exported here so legacy imports keep working with one source of truth.
export { marginTone as marginColor } from '@/lib/margin-colors';

/** A unit price as money, keeping the extra decimals of per-sq-ft rates
 *  ($0.008 must not read as $0.01). Whole-cent prices look as usual. */
export function formatUnitPrice(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4,
  }).format(amount);
}
