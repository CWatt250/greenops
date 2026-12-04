'use client';

import { downscaleImage } from '@/lib/image';
import { useRef, useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/utils';
import { StatusBadge } from '@/components/shared/status-badge';
import { SignaturePad, type SigCanvasType } from '@/components/shared/signature-pad';
import { MaterialsEntry } from '@/components/crew/materials-entry';
import {
  saveCompletion, getCompletion, removeCompletion, syncCompletions,
  type QueuedCompletion,
} from '@/lib/offline-completion';
import { notifyStaff } from '@/lib/notify';
import {
  ChevronLeft, PenLine, Trash2, Loader2, CheckCircle2, Camera, X, RotateCcw,
  Image as ImageIcon, CloudOff, RefreshCw,
} from 'lucide-react';
import type { Job, JobLineItem } from '@/types';

interface PendingPhoto {
  id: string;
  file: File;
  previewUrl: string;
  uploadedPath?: string;
  isAfter: boolean;
  uploading: boolean;
  error?: string;
}

type JobDetail = Job & {
  client: { name: string; service_address: string } | null;
};

type LineItemWithService = JobLineItem & {
  service: { name: string } | null;
};

export default function CompleteJobPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = createClient();
  const sigRef = useRef<SigCanvasType>(null);

  const [job, setJob] = useState<JobDetail | null>(null);
  const [lineItems, setLineItems] = useState<LineItemWithService[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [sigEmpty, setSigEmpty] = useState(true);
  const [signerName, setSignerName] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState<QueuedCompletion | null>(null);
  const [queuedSaved, setQueuedSaved] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) setUserId(user.id);
    });
  }, []);

  // Offline awareness + any completion already queued for this job.
  useEffect(() => {
    setOnline(window.navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    getCompletion(id).then((q) => setQueued(q ?? null)).catch(() => {});
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [id]);

  useEffect(() => {
    async function load() {
      const [jobRes, lineRes] = await Promise.all([
        supabase
          .from('jobs')
          .select('*, client:clients(name,service_address)')
          .eq('id', id)
          .single(),
        supabase
          .from('job_line_items')
          .select('*, service:services(name)')
          .eq('job_id', id)
          .order('created_at'),
      ]);
      if (jobRes.data) {
        setJob(jobRes.data as JobDetail);
        setCompanyId((jobRes.data as JobDetail).company_id);
      }
      setLineItems((lineRes.data ?? []) as LineItemWithService[]);
      setLoading(false);
    }
    load();
  }, [id]);

  function handleSigEnd() {
    setSigEmpty(sigRef.current?.isEmpty() ?? true);
  }

  function clearSig() {
    sigRef.current?.clear();
    setSigEmpty(true);
  }

  // ── Photos ─────────────────────────────────────────────────────────────
  /** Upload one pending photo to storage, recording success/failure on its
   *  row. Shared by the initial pick and tap-to-retry. */
  async function uploadOne(p: PendingPhoto) {
    try {
      const ext = (p.file.name.split('.').pop() ?? 'jpg').toLowerCase();
      const path = `${companyId}/${id}/${Date.now()}-${p.id}.${ext}`;
      const { error: uploadErr } = await supabase
        .storage
        .from('job-photos')
        .upload(path, p.file, { contentType: p.file.type, upsert: false });
      if (uploadErr) throw uploadErr;

      setPhotos((prev) =>
        prev.map((x) =>
          x.id === p.id ? { ...x, uploadedPath: path, uploading: false, error: undefined } : x,
        ),
      );
    } catch (err) {
      setPhotos((prev) =>
        prev.map((x) =>
          x.id === p.id
            ? { ...x, uploading: false, error: (err as Error).message ?? 'Upload failed' }
            : x,
        ),
      );
    }
  }

  /** Tap-to-retry on a failed tile (the error copy promises this). */
  async function retryPhoto(photoId: string) {
    const photo = photos.find((p) => p.id === photoId);
    if (!photo || photo.uploading) return;
    setPhotos((prev) =>
      prev.map((x) => (x.id === photoId ? { ...x, uploading: true, error: undefined } : x)),
    );
    await uploadOne(photo);
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    const files = await Promise.all(picked.map((f) => downscaleImage(f)));
    if (!companyId) return;

    // Show previews immediately, then upload in the background. When
    // offline, skip the doomed upload attempt — the blobs ride along in
    // the offline queue at submit time instead.
    const offline = !window.navigator.onLine;
    const fresh: PendingPhoto[] = files.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file: f,
      previewUrl: URL.createObjectURL(f),
      isAfter: true,
      uploading: !offline,
    }));
    setPhotos((prev) => [...prev, ...fresh]);
    e.target.value = '';
    if (offline) return;

    // Sequential upload — keeps the UI responsive on slow networks and
    // avoids saturating the worker's mobile data plan.
    for (const p of fresh) {
      await uploadOne(p);
    }
  }

  function togglePhotoBeforeAfter(photoId: string) {
    setPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, isAfter: !p.isAfter } : p)),
    );
  }

  async function removePhoto(photoId: string) {
    const photo = photos.find((p) => p.id === photoId);
    if (photo?.uploadedPath) {
      // Best-effort cleanup — if it fails the photo just won't appear since
      // we never wrote a job_photos row yet.
      try {
        await supabase.storage.from('job-photos').remove([photo.uploadedPath]);
      } catch {}
    }
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
  }

  /** Persist everything (photo/signature blobs included) to IndexedDB and
   *  let the sync engine finish the job when signal returns. */
  async function handleOfflineSave() {
    if (!userId || !companyId || !job) return;
    setSubmitting(true);
    setError(null);
    try {
      let signatureBlob: Blob | null = null;
      if (!sigRef.current?.isEmpty()) {
        const dataUrl = sigRef.current!.getTrimmedCanvas().toDataURL('image/png');
        signatureBlob = await (await fetch(dataUrl)).blob();
      }
      // GPS still works without a data connection — quick best-effort try.
      let lat: number | null = null;
      let lng: number | null = null;
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false, timeout: 4000, maximumAge: 300_000,
          }),
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch { /* fine — RPC accepts nulls */ }

      await saveCompletion({
        jobId: id,
        companyId,
        userId,
        jobTitle: job.title,
        clientName: job.client?.name ?? null,
        notes,
        signerName,
        signatureBlob,
        photos: photos.map((p) => ({
          id: p.id,
          blob: p.file,
          contentType: p.file.type || 'image/jpeg',
          ext: (p.file.name.split('.').pop() ?? 'jpg').toLowerCase(),
          isAfter: p.isAfter,
        })),
        lat,
        lng,
        queuedAt: Date.now(),
      });
      // No auto-forward: an offline client-side navigation can wedge the tab
      // waiting on a dead network stack. The splash links back instead.
      setQueuedSaved(true);
    } catch (err) {
      setError(`Couldn't save offline: ${(err as Error).message ?? 'unknown'}`);
      setSubmitting(false);
    }
  }

  async function handleSyncNow() {
    setSyncingNow(true);
    const result = await syncCompletions(supabase);
    setSyncingNow(false);
    if (result.synced.some((s) => s.jobId === id)) {
      setQueued(null);
      setDone(true);
      setTimeout(() => router.push('/today'), 1200);
      return;
    }
    const failure = result.failed.find((f) => f.jobId === id);
    if (failure) {
      setQueued((prev) => (prev ? { ...prev, lastError: failure.error } : prev));
      setError(failure.error);
    }
  }

  async function handleDiscardQueued() {
    await removeCompletion(id);
    setQueued(null);
    setError(null);
  }

  async function handleSubmit() {
    if (!userId || !companyId) return;
    if (!window.navigator.onLine) {
      await handleOfflineSave();
      return;
    }

    // Block submit if any photo is still uploading or had an upload error.
    // Without this, the job could be marked complete while photos are
    // missing — exactly the failure mode the audit flagged.
    if (photos.some((p) => p.uploading)) {
      setError('Wait for photos to finish uploading before completing.');
      return;
    }
    if (photos.some((p) => p.error)) {
      setError('Some photos failed to upload. Tap the red ones to retry, or remove them.');
      return;
    }
    // Photos picked while offline never started uploading — kick them off
    // now that we're online, then ask for one more tap. Never silently drop.
    const notUploaded = photos.filter((p) => !p.uploading && !p.error && !p.uploadedPath);
    if (notUploaded.length > 0) {
      setPhotos((prev) =>
        prev.map((x) => (notUploaded.some((n) => n.id === x.id) ? { ...x, uploading: true } : x)),
      );
      for (const p of notUploaded) await uploadOne(p);
      setError('Photos are uploading now — tap Mark Job Complete again when they finish.');
      return;
    }

    setSubmitting(true);
    setError(null);

    // Upload signature → job-signatures bucket. URL is passed to the RPC.
    let signatureUrl: string | null = null;
    if (!sigRef.current?.isEmpty()) {
      try {
        const dataUrl = sigRef.current?.getTrimmedCanvas().toDataURL('image/png') ?? '';
        const blob = await (await fetch(dataUrl)).blob();
        const sigPath = `${companyId}/${id}/${Date.now()}.png`;
        const { error: uploadErr } = await supabase
          .storage
          .from('job-signatures')
          .upload(sigPath, blob, { contentType: 'image/png', upsert: false });
        if (uploadErr) throw uploadErr;
        const { data: pub } = supabase.storage.from('job-signatures').getPublicUrl(sigPath);
        signatureUrl = pub.publicUrl;
      } catch (err) {
        setError(`Signature upload failed: ${(err as Error).message ?? 'unknown'}`);
        setSubmitting(false);
        return;
      }
    }

    // Best-effort GPS for the implicit clock-out.
    let lat: number | null = null;
    let lng: number | null = null;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 8000,
          maximumAge: 60_000,
        }),
      );
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
    } catch {
      // No coords is fine — the RPC accepts nulls.
    }

    const photoPayload = photos
      .filter((p) => p.uploadedPath && !p.error)
      .map((p) => ({
        storage_path: p.uploadedPath,
        caption: p.isAfter ? 'After' : 'Before',
      }));

    // ALL critical writes (job update, clock_out, photo rows, activity
    // log) happen inside the complete_job() RPC's single transaction.
    // Any failure rolls back the whole thing — no partial completes.
    const { error: rpcErr } = await supabase.rpc('complete_job', {
      p_job_id: id,
      p_signature_url: signatureUrl ?? '',
      p_signed_by_name: signerName.trim(),
      p_photos: photoPayload,
      p_clock_event_lat: lat,
      p_clock_event_lng: lng,
      p_user_id: userId,
    });

    if (rpcErr) {
      // Connection died between page load and submit — queue instead of
      // stranding the crew on an error.
      if (!window.navigator.onLine) {
        setSubmitting(false);
        await handleOfflineSave();
        return;
      }
      // The RPC transaction rolled back, so no job_photos rows reference the
      // objects we just uploaded — clean them up (best-effort) instead of
      // orphaning them in the bucket, and flip the tiles to tap-to-retry so
      // a resubmit re-uploads fresh copies.
      const uploadedPaths = photos
        .map((p) => p.uploadedPath)
        .filter((path): path is string => !!path);
      if (uploadedPaths.length > 0) {
        try {
          await supabase.storage.from('job-photos').remove(uploadedPaths);
        } catch {
          // Orphans are cosmetic; the error the worker needs to see is rpcErr.
        }
        setPhotos((prev) =>
          prev.map((p) =>
            p.uploadedPath
              ? { ...p, uploadedPath: undefined, error: 'Upload rolled back — tap to retry' }
              : p,
          ),
        );
      }
      setError(rpcErr.message);
      setSubmitting(false);
      return;
    }

    // Notes ride alongside as a separate non-critical activity_log entry
    // (the RPC's metadata covers the status change + counts; this adds
    // the free-form notes). Failure here doesn't roll back the complete.
    if (notes.trim()) {
      // supabase-js builders are lazy — .then() forces the fire-and-forget
      // to actually execute (a bare `void builder` never sends the request).
      void supabase.from('activity_log').insert({
        company_id: companyId,
        entity_type: 'job',
        entity_id: id,
        action: 'completion_notes',
        actor_id: userId,
        metadata: { completion_notes: notes },
      }).then(() => {});
    }

    // Notify the dispatcher (best-effort; outside the critical transaction).
    void notifyStaff(supabase, {
      companyId,
      title: `Job completed: ${job?.title ?? id}`,
      body: job?.client?.name
        ? `${job.client.name} — ${job.client.service_address}`
        : undefined,
      entityType: 'job',
      entityId: id,
    });

    void supabase.rpc('refresh_analytics').then(() => {});

    // Auto-forward to next stop. Find the next scheduled job for the same
    // crew today (drive order first, then scheduled_start). If nothing's
    // left, /today shows the End-of-Day card.
    let nextJobId: string | null = null;
    try {
      if (companyId && job?.crew_id && job?.scheduled_date) {
        const { data: nextRows } = await supabase
          .from('jobs')
          .select('id, route_order, scheduled_start')
          .eq('company_id', companyId)
          .eq('crew_id', job.crew_id)
          .eq('scheduled_date', job.scheduled_date)
          .neq('id', id)
          .in('status', ['scheduled', 'en_route', 'in_progress'])
          .order('route_order', { ascending: true, nullsFirst: false })
          .order('scheduled_start', { ascending: true, nullsFirst: false })
          .limit(1);
        nextJobId = (nextRows?.[0]?.id as string | undefined) ?? null;
      }
    } catch {
      // Best-effort — failure just sends the worker to /today with no focus.
    }

    setDone(true);
    setSubmitting(false);

    // Brief success splash, then push to /today (focused on the next stop).
    setTimeout(() => {
      const url = nextJobId ? `/today?focus=${nextJobId}` : '/today';
      router.push(url);
    }, 1200);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!job) {
    return <p className="text-sm text-muted-foreground text-center py-16">Job not found.</p>;
  }

  // Already completed (direct URL — the job page hides its Complete button).
  // The complete_job RPC rejects a re-submit too (migration 046); this state
  // keeps the worker from filling the whole form before finding that out.
  if (job.status === 'complete' && !done) {
    return (
      <div className="flex flex-col items-center justify-center gap-5 py-20 text-center">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--color-brand-green-raw)' }}
        >
          <CheckCircle2 className="h-8 w-8 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">This job is already complete</h1>
          <p className="text-sm text-muted-foreground mt-2">
            {job.client?.name ?? job.title} was marked complete
            {job.actual_end ? ` at ${new Date(job.actual_end).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : ''}.
          </p>
        </div>
        <Link
          href="/today"
          className="rounded-lg border bg-card px-5 py-3 text-sm font-semibold"
        >
          Back to Today
        </Link>
      </div>
    );
  }

  // Saved-offline splash (mirrors the success splash, amber).
  if (queuedSaved) {
    return (
      <div className="flex flex-col items-center justify-center gap-5 py-20 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500">
          <CloudOff className="h-8 w-8 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Saved offline</h1>
          <p className="text-sm text-muted-foreground mt-2">
            {job.client?.name ?? job.title} will be marked complete automatically
            when you&apos;re back in signal — photos and signature included.
          </p>
        </div>
        <Link
          href="/today"
          className="rounded-lg border bg-card px-5 py-3 text-sm font-semibold"
        >
          Back to Today
        </Link>
      </div>
    );
  }

  // A completion is already queued for this job — don't let the crew fill
  // the form twice; offer sync-now / discard instead.
  if (queued && !done) {
    return (
      <div className="space-y-5 py-10 px-1">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500">
            <CloudOff className="h-8 w-8 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Completion saved offline</h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              {queued.clientName ?? queued.jobTitle} — saved{' '}
              {new Date(queued.queuedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
              {' '}with {queued.photos.length} photo{queued.photos.length === 1 ? '' : 's'}
              {queued.signatureBlob ? ' and a signature' : ''}.
              It syncs automatically when you have signal.
            </p>
          </div>
        </div>
        {queued.lastError && (
          <div className="rounded-lg border-l-4 border-red-500 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            <span className="font-semibold">Last sync attempt failed:</span> {queued.lastError}
            <br />Nothing was lost — fix the issue (or ask dispatch) and try again, or discard this draft.
          </div>
        )}
        <div className="space-y-2">
          <Button
            onClick={handleSyncNow}
            disabled={!online || syncingNow}
            className="w-full h-12 text-base font-semibold gap-2 text-white"
            style={{ backgroundColor: 'var(--color-brand-green-raw)' }}
          >
            {syncingNow ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
            {online ? 'Sync Now' : 'Waiting for signal…'}
          </Button>
          <Button
            variant="outline"
            onClick={handleDiscardQueued}
            disabled={syncingNow}
            className="w-full gap-1.5 text-destructive"
          >
            <Trash2 className="h-4 w-4" /> Discard &amp; start over
          </Button>
        </div>
        {error && <p className="text-sm text-destructive text-center">{error}</p>}
      </div>
    );
  }

  const grandTotal = lineItems.reduce((s, li) => s + (li.total ?? 0), 0);

  // Success state — brief flash before the auto-forward kicks in (1.2s).
  if (done) {
    // Compute the on-site duration to surface in the toast.
    let durationLabel: string | null = null;
    if (job.actual_start) {
      const ms = Date.now() - new Date(job.actual_start).getTime();
      if (ms > 0) {
        const mins = Math.round(ms / 60_000);
        durationLabel = mins >= 60
          ? `${Math.floor(mins / 60)}h ${mins % 60}m`
          : `${mins} min`;
      }
    }
    const clientName = job.client?.name ?? 'Job';
    return (
      <div className="flex flex-col items-center justify-center gap-5 py-20 text-center">
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--color-brand-green-raw)' }}
        >
          <CheckCircle2 className="h-8 w-8 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">
            ✅ {clientName} complete{durationLabel ? ` in ${durationLabel}` : ''}
          </h1>
          <p className="text-xs text-muted-foreground mt-2">Heading to next stop…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Back */}
      <div>
        <Link href={`/job/${id}`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-3.5 w-3.5" /> Back to Job
        </Link>
        <h1 className="text-xl font-bold mt-2">Complete Job</h1>
        <p className="text-sm text-muted-foreground">{job.title}</p>
        {job.client && (
          <p className="text-xs text-muted-foreground">{job.client.name}</p>
        )}
      </div>

      {/* Status */}
      <div className="flex items-center gap-2">
        <StatusBadge status={job.status} type="job" />
        {job.client?.service_address && (
          <span className="text-xs text-muted-foreground truncate">
            {job.client.service_address}
          </span>
        )}
      </div>

      {/* Line items summary */}
      {lineItems.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
            Services Rendered
          </p>
          <div className="space-y-2">
            {lineItems.map((li) => (
              <div key={li.id} className="flex justify-between text-sm gap-2">
                <span className="truncate">
                  {li.description ?? li.service?.name ?? '—'}
                  <span className="text-muted-foreground"> ×{li.quantity}</span>
                </span>
                <span className="font-medium tabular-nums shrink-0">
                  {formatCurrency(li.total ?? 0)}
                </span>
              </div>
            ))}
            <Separator />
            <div className="flex justify-between font-semibold">
              <span>Total</span>
              <span
                className="tabular-nums"
                style={{ color: 'var(--color-brand-green-raw)' }}
              >
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Completion notes */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium">Completion Notes (optional)</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="Any notes about the job, issues encountered, materials used…"
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 placeholder:text-muted-foreground"
        />
      </div>

      {/* Materials & expenses — captured per job so labor isn't the only cost. */}
      {userId && companyId && (
        <MaterialsEntry jobId={id} companyId={companyId} userId={userId} />
      )}

      {/* Photos */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Photos (optional)</span>
          </div>
          <label
            className="inline-flex items-center gap-1 rounded-md border bg-card px-2.5 py-1 text-xs font-medium cursor-pointer hover:bg-accent/40"
          >
            <Camera className="h-3.5 w-3.5" />
            Add photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              data-testid="photo-input"
              onChange={handlePhotoPick}
            />
          </label>
        </div>
        {photos.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Snap before/after shots so dispatch and the customer have a record.
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {photos.map((p) => (
              <li
                key={p.id}
                className="relative rounded-lg border overflow-hidden bg-muted/30"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.previewUrl}
                  alt=""
                  className="aspect-square w-full object-cover"
                />
                {p.uploading && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                  </div>
                )}
                {p.error && (
                  <button
                    type="button"
                    onClick={() => retryPhoto(p.id)}
                    className="absolute inset-0 bg-rose-600/80 flex flex-col items-center justify-center gap-0.5 text-[10px] text-white text-center px-1"
                    aria-label="Retry photo upload"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Failed — tap to retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removePhoto(p.id)}
                  className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white"
                  aria-label="Remove photo"
                >
                  <X className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => togglePhotoBeforeAfter(p.id)}
                  className="absolute bottom-1 left-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: p.isAfter ? 'var(--orange)' : '#1C2B1A',
                    color: '#fff',
                  }}
                  title="Toggle before/after label"
                >
                  {p.isAfter ? 'After' : 'Before'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Signature pad */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenLine className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Customer Signature</span>
          </div>
          {!sigEmpty && (
            <button
              onClick={clearSig}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
        <div className="rounded-xl border bg-white overflow-hidden touch-none">
          <SignaturePad
            ref={sigRef}
            onEnd={handleSigEnd}
            // Height comes from CSS, not the canvas attribute: with a fixed
            // attribute the pad shrank to 180 / devicePixelRatio (60 px on a
            // phone) because only its width was scaled for the screen.
            canvasProps={{
              className: 'w-full h-[180px]',
              style: { touchAction: 'none' },
            }}
            backgroundColor="white"
            penColor="#1C2B1A"
          />
        </div>
        {sigEmpty && (
          <p className="text-xs text-muted-foreground">
            Have the customer sign above to confirm completion.
          </p>
        )}
        {!sigEmpty && (
          <div className="space-y-1.5 mt-2">
            <label className="text-xs font-medium" htmlFor="signer-name">
              Customer name (printed)
            </label>
            <Input
              id="signer-name"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="e.g., John Smith"
              className="h-9 text-sm"
            />
          </div>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!online && (
        <div className="rounded-lg border-l-4 border-amber-500 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 flex items-start gap-2">
          <CloudOff className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <span className="font-semibold">No signal.</span> Finish the form and
            save — everything (photos and signature included) syncs automatically
            when you&apos;re back online.
          </span>
        </div>
      )}

      {/* Submit */}
      <Button
        onClick={handleSubmit}
        disabled={submitting}
        data-testid="complete-submit"
        className="w-full h-12 text-base font-semibold gap-2"
        style={{
          backgroundColor: online ? 'var(--color-brand-green-raw)' : '#d97706',
          color: '#fff',
        }}
      >
        {submitting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : online ? (
          <CheckCircle2 className="h-5 w-5" />
        ) : (
          <CloudOff className="h-5 w-5" />
        )}
        {submitting ? 'Saving…' : online ? 'Mark Job Complete' : 'Save Offline — Sync Later'}
      </Button>
    </div>
  );
}
