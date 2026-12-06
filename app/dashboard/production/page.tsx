export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { Gauge } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { PageIntro } from '@/components/help/page-intro';
import { HowProductionWorks } from '@/components/help/how-page-works';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { loadProductionRates, PRODUCTION_JOB_LIMIT } from '@/lib/production-data';
import {
  MIN_RELIABLE_JOBS, PRODUCTION_WINDOW_DAYS,
  describeRate, describeRateShort, formatPace,
  type CrewProduction, type ProductionFigures, type ServiceProduction,
} from '@/lib/production';
import { cn } from '@/lib/utils';

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
}

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Why a service or crew has no rate yet, in plain words. */
function noRateReason(f: ProductionFigures, s: ServiceProduction): string {
  if (s.unitKind === 'sqft') return 'No size on file';
  if (f.jobsWithoutSize > 0) return 'No quantity on file';
  return 'No rate yet';
}

function NotEnoughPill({ sampleSize }: { sampleSize: number }) {
  return (
    <span
      data-testid="production-not-enough"
      title={`A rate needs ${MIN_RELIABLE_JOBS} finished jobs with a size on file. This one has ${sampleSize}.`}
      className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
    >
      Not enough jobs yet
    </span>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="text-[11px] leading-tight text-muted-foreground">{sub}</dd>}
    </div>
  );
}

function CrewRow({ crew, service, fastest }: { crew: CrewProduction; service: ServiceProduction; fastest: number }) {
  const pace = crew.unitsPerLaborHour;
  const width = pace && fastest > 0 ? Math.max(4, Math.round((pace / fastest) * 100)) : 0;
  const rate = describeRateShort({ unitsPerLaborHour: pace, unitKind: service.unitKind });
  return (
    <li
      data-testid="production-crew-row"
      // Columns come from the list (subgrid) so every crew's bar sits on the
      // same track and the lengths can be compared.
      // Phone: name + rate on one row, bar + job count under it.
      // sm and up: name, bar, rate, job count across one row.
      className="col-span-full grid grid-cols-subgrid items-center gap-y-1 py-1.5 text-sm"
    >
      <span className="order-1 flex min-w-0 items-center gap-2 sm:order-none">
        <span
          className="inline-block h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40"
          style={crew.crewColor ? { backgroundColor: crew.crewColor } : undefined}
        />
        <span className="truncate font-medium">{crew.crewName}</span>
      </span>
      <span
        className="order-3 h-1.5 overflow-hidden rounded-full bg-muted sm:order-none"
        aria-hidden="true"
      >
        <span
          className={cn('block h-full rounded-full bg-muted-foreground/40', !crew.reliable && 'opacity-50')}
          style={{ width: `${width}%`, ...(crew.crewColor ? { backgroundColor: crew.crewColor } : {}) }}
        />
      </span>
      <span
        className={cn(
          'order-2 text-right font-semibold tabular-nums sm:order-none',
          !crew.reliable && 'text-muted-foreground',
        )}
      >
        {rate ?? noRateReason(crew, service)}
      </span>
      <span className="order-4 text-right text-xs tabular-nums text-muted-foreground sm:order-none">
        {plural(crew.jobs, 'job')}
        {!crew.reliable && rate ? ' · not enough yet' : ''}
      </span>
    </li>
  );
}

function ServiceCard({ service }: { service: ServiceProduction }) {
  const rate = describeRate(service);
  const fastest = Math.max(0, ...service.crews.map((c) => c.unitsPerLaborHour ?? 0));
  const onSite = service.avgOnSiteMinutesPerVisit;
  const sizeWord = service.unitKind === 'sqft' ? 'no size on file' : 'no quantity';

  return (
    <Card data-testid="production-service" data-service={service.serviceName}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="min-w-0 truncate text-base">{service.serviceName}</CardTitle>
          <span className="flex shrink-0 items-center gap-2">
            {!service.reliable && <NotEnoughPill sampleSize={service.sampleSize} />}
            {service.category && (
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {titleCase(service.category)}
              </span>
            )}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p
          data-testid="production-rate"
          className={cn(
            'text-xl font-bold leading-tight tabular-nums sm:text-2xl',
            !service.reliable && 'text-muted-foreground',
          )}
          style={service.reliable ? { color: 'var(--orange)' } : undefined}
        >
          {rate ?? (service.jobsWithoutSize > 0
            ? `No rate yet · ${noRateReason(service, service).toLowerCase()}`
            : 'No rate yet')}
        </p>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {service.unitKind === 'sqft' && (
            <Stat
              label="Per 1,000 sq ft"
              value={service.minutesPer1000Sqft !== null ? `${service.minutesPer1000Sqft.toFixed(1)} labor-min` : '—'}
            />
          )}
          <Stat
            label="Avg per visit"
            value={service.laborHoursPerVisit !== null ? `${formatPace(service.laborHoursPerVisit)} labor-hrs` : '—'}
          />
          <Stat
            label="Jobs measured"
            value={service.sampleSize.toLocaleString('en-US')}
            sub={service.jobsWithoutSize > 0 ? `+ ${service.jobsWithoutSize.toLocaleString('en-US')} with ${sizeWord}` : undefined}
          />
          {onSite !== null && (
            <Stat
              label="On site per visit"
              value={`${Math.round(onSite)} min`}
              sub={service.estimatedDurationMinutes !== null
                ? `Price book says ${Math.round(service.estimatedDurationMinutes)} min`
                : undefined}
            />
          )}
        </dl>

        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Crew by crew <span className="font-normal normal-case tracking-normal">· longer bar = faster</span>
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 divide-y sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto_auto]">
            {service.crews.map((c) => (
              <CrewRow key={c.crewId ?? 'none'} crew={c} service={service} fastest={fastest} />
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

export default async function ProductionPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Finished jobs with clock-ins, last 90 days. RLS scopes it to the company.
  const { rates, jobs, since, truncated, error } = await loadProductionRates(supabase);

  const measuredJobs = jobs.filter(
    (j) => (j.laborHours ?? 0) > 0 && j.lines.some((l) => l.serviceId),
  );
  const totalHours = measuredJobs.reduce((s, j) => s + (j.laborHours ?? 0), 0);
  const reliableCount = rates.filter((r) => r.reliable).length;
  const sinceLabel = new Date(`${since}T12:00`).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });

  return (
    <div>
      <PageHeader
        title="Production"
        eyebrow="How fast the work gets done"
        description="Actual production rates per service and per crew, so proposals can be priced on what the work really takes."
      >
        <HowProductionWorks />
      </PageHeader>

      <PageIntro
        id="production"
        title="Real pace, from clocked jobs"
        description="Every finished job your crews clocked in on feeds these rates. The proposal wizard uses the same numbers to show labor hours and labor cost for each line."
        steps={[
          'Each card is one service: its rate, labor per visit, and how many jobs it is based on.',
          'Crew by crew shows who is fastest at that service.',
          `A rate needs ${MIN_RELIABLE_JOBS} finished jobs before it is trusted.`,
        ]}
      />

      {error && (
        <div
          data-testid="production-error"
          className="mb-4 rounded-lg border-l-4 border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Could not load finished jobs: {error}
        </div>
      )}

      {rates.length === 0 ? (
        <div data-testid="production-empty">
          <EmptyState
            icon={Gauge}
            title="No production numbers yet"
            description={`Rates show up once crews clock in on jobs and those jobs are marked complete. Nothing finished with clock-ins in the last ${PRODUCTION_WINDOW_DAYS} days.`}
          />
        </div>
      ) : (
        <>
          <p data-testid="production-basis" className="mb-4 text-sm text-muted-foreground">
            Based on{' '}
            <strong className="text-foreground">
              {plural(measuredJobs.length, 'finished job')} with clock-ins
            </strong>{' '}
            {truncated
              ? `— the most recent ${PRODUCTION_JOB_LIMIT.toLocaleString('en-US')} since ${sinceLabel}`
              : `from the last ${PRODUCTION_WINDOW_DAYS} days (since ${sinceLabel})`}
            {' · '}
            <span className="tabular-nums">{Math.round(totalHours).toLocaleString('en-US')}</span> labor-hours
            {' · '}
            {reliableCount} of {plural(rates.length, 'service')} with enough jobs for a rate.
            {' '}A labor-hour is one person working one hour.
          </p>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {rates.map((r) => (
              <ServiceCard key={r.serviceId} service={r} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
