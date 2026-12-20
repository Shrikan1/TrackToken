'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { WorkloadLine } from '@/lib/validation/contracts';
import type { CalculatorCatalog } from './catalog';
import { createManualReport, fetchCalculatorCatalog } from './report-request';

export type ReportStatus =
  | { kind: 'idle' }
  | { kind: 'creating' | 'refreshing' | 'refreshed' | 'refresh-failed' }
  | { kind: 'error'; message: string }
  | { kind: 'limited'; retryAfterSeconds?: number }
  | { kind: 'created'; path: string };

export function useReportSubmission(initialCatalog: CalculatorCatalog, invalidateConsent: () => void) {
  const router = useRouter();
  const [catalog, setCatalog] = useState(initialCatalog);
  const [status, setStatus] = useState<ReportStatus>({ kind: 'idle' });
  const pending = useRef<AbortController | null>(null);
  const busy = status.kind === 'creating' || status.kind === 'refreshing' || status.kind === 'created';
  const waiting = status.kind === 'limited' && status.retryAfterSeconds !== undefined;

  useEffect(() => () => pending.current?.abort(), []);

  useEffect(() => {
    if (status.kind !== 'limited' || status.retryAfterSeconds === undefined) return;
    const timer = window.setTimeout(() => setStatus({ kind: 'idle' }), status.retryAfterSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function refreshCatalog(signal: AbortSignal) {
    setStatus({ kind: 'refreshing' });
    const updated = await fetchCalculatorCatalog(signal);
    if (signal.aborted) return;
    if (!updated || updated.version === catalog.version) {
      setStatus({ kind: 'refresh-failed' });
      return;
    }
    setCatalog(updated);
    setStatus({ kind: 'refreshed' });
  }

  async function retryCatalog() {
    if (pending.current || status.kind !== 'refresh-failed') return;
    const controller = new AbortController();
    pending.current = controller;
    await refreshCatalog(controller.signal);
    pending.current = null;
  }

  async function submit(workloads: WorkloadLine[]) {
    if (pending.current || waiting || status.kind === 'refresh-failed') return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus({ kind: 'creating' });
    const result = await createManualReport({
      catalogVersion: catalog.version,
      workloads,
      publicDisclosureAccepted: true,
    }, controller.signal);
    if (controller.signal.aborted) return;
    if (result.kind === 'created') {
      const path = `/report/${result.slug}`;
      setStatus({ kind: 'created', path });
      router.push(path);
      return;
    }
    if (result.kind === 'stale') {
      invalidateConsent();
      await refreshCatalog(controller.signal);
    } else {
      setStatus(result);
    }
    pending.current = null;
  }

  return { catalog, status, busy, waiting, submit, retryCatalog };
}
