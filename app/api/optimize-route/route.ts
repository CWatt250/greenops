import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { optimizeProblem } from '@/lib/route-optimizer';
import { parseProblem } from '@/lib/route-solver';

// Large days make several drive-time requests before solving.
export const maxDuration = 30;

const MAX_JOBS = 300;

export async function POST(req: Request) {
  // Require a signed-in user. This endpoint spends the server's routing and
  // map credits, so leaving it open would let anyone drain them. The only
  // caller is the (authenticated) route builder.
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body.' },
      { status: 400 },
    );
  }

  const parsed = parseProblem(payload);
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }
  if (parsed.problem.jobs.length > MAX_JOBS) {
    return NextResponse.json(
      { ok: false, error: `Too many stops for one optimize (${parsed.problem.jobs.length}, limit ${MAX_JOBS}).` },
      { status: 400 },
    );
  }

  // The hosted VROOM service answers when ORS_API_KEY works; otherwise the
  // built-in solver does, so this never comes back "service unavailable".
  try {
    const outcome = await optimizeProblem(parsed.problem, {
      hostedKey: process.env.ORS_API_KEY,
      hostedUrl: process.env.ORS_OPTIMIZATION_URL,
      mapboxToken: process.env.MAPBOX_SERVER_TOKEN || process.env.NEXT_PUBLIC_MAPBOX_TOKEN,
      referer: req.headers.get('origin') ?? req.headers.get('referer') ?? undefined,
    });
    return NextResponse.json(outcome);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message ?? 'Could not optimize this route.' },
      { status: 500 },
    );
  }
}
