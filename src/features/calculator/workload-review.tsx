import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { ReportStatus } from './use-report-submission';
import { workloadHeadingId } from './workload-fields';

export const PUBLIC_CONSENT_ID = 'public-report-consent';

type ReviewLine = { id: string; modelName?: string; monthlyRequests?: number };
const quantity = new Intl.NumberFormat('en-US');

function ReportFeedback({ status, retryCatalog }: { status: ReportStatus; retryCatalog: () => void }) {
  switch (status.kind) {
    case 'idle': return null;
    case 'creating': return <p role="status">Creating your report…</p>;
    case 'refreshing': return <p role="status">The catalog changed. Loading the latest models…</p>;
    case 'refreshed': return <p role="status">Catalog updated. Review your model selections and confirm public sharing again.</p>;
    case 'refresh-failed': return (
      <div>
        <p role="alert" className="form-error">The latest catalog is temporarily unavailable. Your draft is still here.</p>
        <Button type="button" variant="outline" className="mt-2" onClick={retryCatalog}>Retry catalog refresh</Button>
      </div>
    );
    case 'error': return <p role="alert" className="form-error">{status.message}</p>;
    case 'limited': {
      const seconds = status.retryAfterSeconds;
      const delay = seconds === undefined ? 'in a moment' : seconds <= 60
        ? `in about ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
        : `in about ${Math.ceil(seconds / 60)} minutes`;
      return <p role="status">Too many report requests. Your draft is still here. Try again {delay}.</p>;
    }
    case 'created': return <p role="status">Report ready. <Link className="text-link" href={status.path}>Open report</Link></p>;
  }
}

export function WorkloadReview({
  lines, catalogVersion, consent, consentError, busy, waiting, status, onConsent, retryCatalog,
}: {
  lines: ReviewLine[];
  catalogVersion: string;
  consent: boolean;
  consentError: boolean;
  busy: boolean;
  waiting: boolean;
  status: ReportStatus;
  onConsent: (accepted: boolean) => void;
  retryCatalog: () => void;
}) {
  const complete = lines.filter(line => line.monthlyRequests !== undefined).length;

  return (
    <aside className={lines.length <= 4 ? 'calculator-review calculator-review-sticky' : 'calculator-review'} aria-labelledby="review-title">
      <h2 id="review-title" tabIndex={-1} className="text-lg font-semibold">Review workloads</h2>
      <p className="form-help mt-1">
        {complete} of {lines.length} ready · Catalog {catalogVersion}
      </p>
      <ol className="review-list" role="list">
        {lines.map((line, index) => (
          <li key={line.id}>
            <a href={`#${workloadHeadingId(line.id)}`} className="review-line">
              <span className="font-semibold">Workload {index + 1}</span>
              <span className="form-help">
                {line.modelName ?? 'Model to be selected'} · {line.monthlyRequests === undefined
                  ? 'Needs input'
                  : `${quantity.format(line.monthlyRequests)} requests/month`}
              </span>
            </a>
          </li>
        ))}
      </ol>
      <div>
        <h3 className="text-sm font-semibold">Public report</h3>
        <p id="public-report-help" className="form-help mt-1">
          Anyone with the report link can see your models, request volumes, token counts, and estimates.
          Share the link only with people who should see those details.
        </p>
        <label className="consent-field" htmlFor={PUBLIC_CONSENT_ID}>
          <input
            id={PUBLIC_CONSENT_ID}
            type="checkbox"
            checked={consent}
            disabled={busy}
            required
            aria-describedby={consentError ? 'public-report-help public-report-error' : 'public-report-help'}
            aria-invalid={consentError || undefined}
            onChange={event => onConsent(event.target.checked)}
          />
          I agree to create a report anyone with the link can view.
        </label>
        {consentError && <p id="public-report-error" className="form-error">Confirm public sharing to continue.</p>}
      </div>
      <Button type="submit" size="lg" className="w-full aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        aria-disabled={busy || waiting || status.kind === 'refresh-failed'}>
        {status.kind === 'creating' ? 'Creating report…' : 'Generate report'}
      </Button>
      {status.kind !== 'idle' && (
        <div className="text-sm leading-relaxed text-secondary-foreground">
          <ReportFeedback status={status} retryCatalog={retryCatalog} />
        </div>
      )}
    </aside>
  );
}
