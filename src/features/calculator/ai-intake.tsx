'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { MAX_WORKLOADS } from '@/lib/validation/contracts';
import type { CalculatorCatalog } from './catalog';
import { IntakePreview } from './intake-preview';
import { requestIntake, type IntakePreview as Preview } from './intake-request';
import type { WorkloadDraft } from './workload-draft';

const MAX_DESCRIPTION_LENGTH = 4000;

export function AiIntake({ catalog, draft, disabled, onApply }: {
  catalog: CalculatorCatalog;
  draft: WorkloadDraft[];
  disabled: boolean;
  onApply: (workloads: WorkloadDraft[], mode: 'append' | 'replace') => boolean;
}) {
  const [description, setDescription] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof requestIntake>> | null>(null);
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [replaceDraft, setReplaceDraft] = useState<WorkloadDraft[] | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const appliedPreview = useRef<Preview | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(0), Math.max(0, cooldown - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function extract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || activeRequest.current || cooldown > Date.now() || !description.trim()) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setExtracting(true);
    setNotice('');
    setResult(null);
    setReplaceDraft(null);
    const outcome = await requestIntake(description, catalog, controller.signal);
    if (activeRequest.current !== controller || controller.signal.aborted) return;
    activeRequest.current = null;
    setExtracting(false);
    setResult(outcome);
    if (outcome.kind === 'preview') {
      setDescription('');
      const count = outcome.preview.workloads.length;
      setNotice(`${count} suggested ${count === 1 ? 'workload' : 'workloads'} ready to review.`);
    } else if (outcome.retryAfterSeconds) {
      setCooldown(Date.now() + outcome.retryAfterSeconds * 1000);
    }
  }

  function cancel() {
    const request = activeRequest.current;
    activeRequest.current = null;
    request?.abort();
    setExtracting(false);
    setNotice('Extraction canceled. You can continue editing your draft.');
  }

  const preview = result?.kind === 'preview' ? result.preview : null;
  const stale = preview !== null && preview.catalogVersion !== catalog.version;

  function apply(mode: 'append' | 'replace') {
    if (!preview || stale || disabled || appliedPreview.current === preview) return;
    if (!onApply(preview.workloads, mode)) return;
    appliedPreview.current = preview;
    setResult(null);
    setReplaceDraft(null);
    setNotice('');
  }

  return (
    <details className="mt-7 rounded-lg border border-border bg-canvas px-4 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Describe a workload with AI</summary>
      <div className="pb-4">
        <form onSubmit={extract}>
          <FormField id="intake-description" label="Workload description"
            help="Describe models, monthly requests, average tokens, and how you use them. AI processes this text. Leave out API keys, contact details, and confidential prompts."
            note={<span>{description.length.toLocaleString('en-US')} of {MAX_DESCRIPTION_LENGTH.toLocaleString('en-US')} characters</span>}
          >
            {attributes => (
              <textarea {...attributes} className="form-control min-h-28 resize-y" value={description} maxLength={MAX_DESCRIPTION_LENGTH}
                autoComplete="off" spellCheck={false} disabled={extracting || disabled}
                placeholder="We use GPT-6.2 Sol to classify tickets. We send 20,000 requests per month with 800 input tokens and 100 output tokens."
                onChange={event => setDescription(event.target.value)}
              />
            )}
          </FormField>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={disabled || extracting || Boolean(cooldown) || !description.trim()}>Extract workloads</Button>
            {extracting && <Button type="button" variant="outline" onClick={cancel}>Cancel extraction</Button>}
            <a href="#workloads-title" className="text-link px-2 text-sm">Enter manually</a>
          </div>
        </form>
        <p role="status" className="form-help">{extracting ? 'Extracting workload details…' : notice}</p>
        {result?.kind === 'error' && <p role="alert" className="form-error mt-2">{result.message}</p>}
        {stale && <p role="alert" className="form-error mt-2">The catalog changed during extraction. Extract again using the updated catalog.</p>}
        {preview && !stale && (
          <IntakePreview workloads={preview.workloads} catalog={catalog} disabled={disabled}
            canAppend={draft.length + preview.workloads.length <= MAX_WORKLOADS} confirmingReplace={replaceDraft === draft}
            onAppend={() => apply('append')}
            onReplace={() => replaceDraft === draft ? apply('replace') : setReplaceDraft(draft)}
            onCancelReplace={() => setReplaceDraft(null)}
          />
        )}
      </div>
    </details>
  );
}
