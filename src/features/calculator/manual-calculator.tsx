'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { Button } from '@/components/ui/button';
import { MAX_WORKLOADS, type WorkloadLine } from '@/lib/validation/contracts';
import { AiIntake } from './ai-intake';
import type { CalculatorCatalog } from './catalog';
import { createDraftStore } from './draft-store';
import { useReportSubmission } from './use-report-submission';
import { validateWorkload } from './validate-workload';
import { draftFieldOrder, type WorkloadDraft } from './workload-draft';
import { WorkloadFields, workloadFieldId, workloadHeadingId } from './workload-fields';
import { PUBLIC_CONSENT_ID, WorkloadReview } from './workload-review';

function focusWhenRendered(id: string) {
  window.requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function ManualCalculator({ initialCatalog }: { initialCatalog: CalculatorCatalog }) {
  const [storageNotice, setStorageNotice] = useState<'recovered' | 'unavailable'>();
  const [store] = useState(() => createDraftStore(notice => setStorageNotice(current =>
    current === 'unavailable' ? current : notice,
  )));
  const workloads = useStore(store, state => state.workloads);
  const [ready, setReady] = useState(false);
  const [catalogChanged, setCatalogChanged] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [consentedWorkloads, setConsentedWorkloads] = useState<WorkloadDraft[] | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const { catalog, status, busy, waiting, submit, retryCatalog } = useReportSubmission(initialCatalog, () => setConsentedWorkloads(null));

  useEffect(() => {
    let active = true;
    void Promise.resolve(store.persist.rehydrate()).then(() => {
      if (!active) return;
      const draft = store.getState();
      if (draft.catalogVersion && draft.catalogVersion !== initialCatalog.version) setCatalogChanged(true);
      if (!draft.workloads.length) draft.addWorkload();
      setReady(true);
    });
    return () => { active = false; };
  }, [initialCatalog.version, store]);

  useEffect(() => {
    if (ready && store.getState().catalogVersion !== catalog.version) store.getState().setCatalogVersion(catalog.version);
  }, [catalog.version, ready, store]);

  if (!ready) return <p className="mt-8 form-help" role="status">Loading your workload draft…</p>;

  const reviews = workloads.map(workload => validateWorkload(workload, catalog));
  const consent = consentedWorkloads === workloads;
  const allValid = reviews.every(review => review.line !== undefined);
  const atLimit = workloads.length >= MAX_WORKLOADS;

  function addWorkload() {
    const id = store.getState().addWorkload();
    if (!id) return;
    setAnnouncement(`Workload ${workloads.length + 1} added.`);
    focusWhenRendered(workloadHeadingId(id));
  }

  function duplicateWorkload(workload: WorkloadDraft, index: number) {
    const id = store.getState().duplicateWorkload(workload.id);
    if (!id) return;
    setAnnouncement(`Workload ${index + 1} duplicated.`);
    focusWhenRendered(workloadHeadingId(id));
  }

  function removeWorkload(workload: WorkloadDraft, index: number) {
    const remaining = workloads[index + 1] ?? workloads[index - 1];
    if (!remaining) return;
    store.getState().removeWorkload(workload.id);
    setAnnouncement(`Workload ${index + 1} removed.`);
    focusWhenRendered(workloadHeadingId(remaining.id));
  }

  function clearDraft() {
    const id = store.getState().clearDraft();
    setAttempted(false);
    setConfirmClear(false);
    setCatalogChanged(false);
    setAnnouncement('Draft cleared. One blank workload is ready.');
    focusWhenRendered(workloadFieldId(id, 'providerId'));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || waiting || status.kind === 'refresh-failed') return;
    setAttempted(true);
    const lines: WorkloadLine[] = [];
    for (const [index, review] of reviews.entries()) {
      if (!review.line) {
        const field = draftFieldOrder.find(field => review.errors[field]);
        const heading = workloadHeadingId(workloads[index].id);
        focusWhenRendered(field ? workloadFieldId(workloads[index].id, field)
          : review.inferencePending ? `${heading}-confirm` : heading);
        return;
      }
      lines.push(review.line);
    }
    if (!consent) {
      focusWhenRendered(PUBLIC_CONSENT_ID);
      return;
    }
    void submit(lines);
  }

  return (
    <>
      <AiIntake catalog={catalog} draft={workloads} disabled={busy} onApply={(incoming, mode) => {
        const id = store.getState().importWorkloads(incoming, mode);
        if (!id) return false;
        setAttempted(false);
        setConfirmClear(false);
        setAnnouncement('Suggestions added. Edit missing fields and confirm inferred values in the workload editor.');
        focusWhenRendered(workloadHeadingId(id));
        return true;
      }} />
      <form aria-label="Workload editor" className="calculator-layout" onSubmit={handleSubmit} noValidate>
        <section className="min-w-0" aria-labelledby="workloads-title">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="workloads-title" tabIndex={-1} className="text-xl font-semibold">Workloads</h2>
            <p className="form-help">{workloads.length} of {MAX_WORKLOADS} workloads</p>
          </div>
          {workloads.length > 1 && <a className="text-link mb-2 text-sm lg:hidden" href="#review-title">Go to review</a>}
          {(storageNotice || catalogChanged) && (
            <div className="mb-4 space-y-2 rounded-lg border border-border bg-canvas p-4 text-sm" role="status">
              {storageNotice === 'recovered' && <p>The saved draft could not be read. A blank draft is ready.</p>}
              {storageNotice === 'unavailable' && <p>Browser storage is unavailable. Keep this tab open to keep your draft.</p>}
              {catalogChanged && <p>The catalog changed since this draft was saved. Review your model selections before generating a report.</p>}
            </div>
          )}
          {workloads.map((workload, index) => (
            <WorkloadFields key={workload.id} workload={workload} index={index} catalog={catalog}
              errors={reviews[index].errors} showErrors={attempted || (Boolean(workload.modelId) && !reviews[index].model)}
              canDuplicate={!atLimit} canRemove={workloads.length > 1} disabled={busy}
              onChange={store.getState().updateWorkload}
              onDuplicate={() => duplicateWorkload(workload, index)}
              onRemove={() => removeWorkload(workload, index)}
              onConfirmInferences={reviews[index].inferencePending ? () => {
                store.getState().confirmInferences(workload.id);
                setAnnouncement(`Inferred values for workload ${index + 1} confirmed.`);
                focusWhenRendered(workloadHeadingId(workload.id));
              } : undefined}
            />
          ))}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" disabled={busy || atLimit} onClick={addWorkload}>Add workload</Button>
            <Button id="clear-draft" type="button" variant="ghost" disabled={busy} aria-expanded={confirmClear} onClick={() => {
              setConfirmClear(!confirmClear);
              if (!confirmClear) focusWhenRendered('cancel-clear-draft');
            }}>Clear draft</Button>
            {atLimit && <p className="form-help">Remove a workload to add another.</p>}
          </div>
          {confirmClear && (
            <div className="mt-3 rounded-lg border border-border p-4" aria-label="Confirm clearing the draft" role="group">
              <p className="text-sm">Clear all workloads saved in this browser?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button id="cancel-clear-draft" type="button" variant="outline" disabled={busy} onClick={() => {
                  setConfirmClear(false);
                  focusWhenRendered('clear-draft');
                }}>Keep draft</Button>
                <Button type="button" variant="destructive" disabled={busy} onClick={clearDraft}>Clear all workloads</Button>
              </div>
            </div>
          )}
          <p className="sr-only" role="status">{announcement}</p>
        </section>
        <WorkloadReview
          lines={workloads.map((workload, index) => ({
            id: workload.id,
            modelName: reviews[index].model?.displayName,
            monthlyRequests: reviews[index].line?.monthlyRequests,
          }))}
          catalogVersion={catalog.version}
          consent={consent}
          consentError={attempted && allValid && !consent && !busy}
          busy={busy}
          waiting={waiting}
          status={status}
          onConsent={accepted => setConsentedWorkloads(accepted ? workloads : null)}
          retryCatalog={() => { void retryCatalog(); }}
        />
      </form>
    </>
  );
}
