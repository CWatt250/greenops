import type { SupabaseClient } from '@supabase/supabase-js';
import { localDateStrOffset } from '@/lib/dates';
import {
  PRODUCTION_JOBS_SELECT, PRODUCTION_WINDOW_DAYS,
  computeProductionRates, toProductionJob,
  type ProductionJob, type ProductionJobRow, type ServiceProduction,
} from '@/lib/production';

/** Most jobs one request returns (the Supabase API row cap). When a company
 *  finishes more than this in the window, the newest ones are used. */
export const PRODUCTION_JOB_LIMIT = 1000;

export interface ProductionData {
  rates: ServiceProduction[];
  /** Finished jobs with clock-ins that fed the rates. */
  jobs: ProductionJob[];
  /** First day of the window, YYYY-MM-DD. */
  since: string;
  /** True when the window held more jobs than PRODUCTION_JOB_LIMIT. */
  truncated: boolean;
  error: string | null;
}

/**
 * Finished jobs with clock-ins from the last PRODUCTION_WINDOW_DAYS days and
 * the production rates they give. Works with the server or the browser
 * client; row-level security scopes it to the signed-in user's company.
 */
export async function loadProductionRates(supabase: SupabaseClient): Promise<ProductionData> {
  const since = localDateStrOffset(-PRODUCTION_WINDOW_DAYS);
  const { data, error } = await supabase
    .from('jobs')
    .select(PRODUCTION_JOBS_SELECT)
    .eq('status', 'complete')
    .gt('actual_labor_hours', 0)
    .gte('scheduled_date', since)
    .order('scheduled_date', { ascending: false })
    .limit(PRODUCTION_JOB_LIMIT);

  const rows = (data ?? []) as unknown as ProductionJobRow[];
  const jobs = rows.map(toProductionJob);
  return {
    rates: computeProductionRates(jobs),
    jobs,
    since,
    truncated: rows.length >= PRODUCTION_JOB_LIMIT,
    error: error?.message ?? null,
  };
}
