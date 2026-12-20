import type { PricingCatalog, PublicReport } from '@/lib/validation/contracts';
import { buttonVariants } from '@/components/ui/button';
import { getAppOrigin, reportPath } from '@/lib/reports/links';
import { leadCopy } from './lead-copy';
import { primaryLeadIntent } from './lead-intent';
import { ReportContact } from './report-contact';
import { CapacityScenario, ReportCosts } from './report-costs';
import { reportEvidence } from './report-evidence';
import { ReportShare } from './report-share';
import { hasSpend, snapshotUsd } from './report-values';
import { ReportWorkloads } from './report-workloads';

const savedDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const assumptionLabels: Record<string, string> = {
  LIST_PRICES: 'Baseline and scope',
  CACHE_HIT_RATE: 'Cache hit assumptions',
  BATCH_COMPATIBILITY: 'Batching and overlap',
  ATTRIBUTION_ORDER: 'Order of savings attribution',
  ANNUAL_VOLUME: 'Annual projection',
  COMMITTED_CAPACITY: 'Meterline eligibility',
};

export function ReportDashboard({ report, currentCatalog }: { report: PublicReport; currentCatalog: PricingCatalog }) {
  const context = reportEvidence(report, currentCatalog);
  const monthlySavings = report.result.monthlySavingsUsd;
  const primaryIntent = primaryLeadIntent(monthlySavings);
  return (
    <>
      <p className="form-help mt-3">
        Saved <time dateTime={report.createdAt}>{savedDate.format(new Date(report.createdAt))}</time> (UTC)
        {' · '}USD list-price estimates · Catalog {report.catalogVersion}
      </p>
      <ReportShare path={reportPath(report.slug)} origin={getAppOrigin()?.origin} />
      {!context.catalog && (
        <p className="mt-4 rounded-lg border border-border bg-canvas p-3 text-sm">
          This historical report uses its saved amounts. Source links are available where the original evidence was retained.
        </p>
      )}
      <ReportCosts result={report.result} />
      <aside aria-label="Report next step" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-canvas p-4">
        <div className="min-w-0">
          <p className="font-semibold">
            {primaryIntent === 'request_call' ? 'Discuss your savings with Meterline' : primaryIntent === 'price_alert' ? 'Keep an eye on pricing' : 'Keep this report handy'}
          </p>
          <p className="form-help mt-1 wrap-anywhere">
            {primaryIntent === 'request_call'
              ? `This report estimates ${snapshotUsd(monthlySavings)} in monthly technical savings.`
              : primaryIntent === 'price_alert' && !hasSpend(monthlySavings)
                ? 'This report found zero technical savings. Register interest in future price changes.'
                : leadCopy[primaryIntent].description}
          </p>
        </div>
        <a className={buttonVariants({ variant: primaryIntent === 'request_call' ? 'default' : 'outline' })} href="#report-contact">
          {leadCopy[primaryIntent].label}
        </a>
      </aside>
      <ReportWorkloads report={report} context={context} />
      <CapacityScenario capacity={report.result.committedCapacity} />
      <section className="mt-8 border-t border-border pt-5" aria-labelledby="methodology-title">
        <h2 id="methodology-title" className="section-title">Methodology and assumptions</h2>
        <p className="form-help mt-2">
          Calculated with engine {report.engineVersion}, pricing catalog {report.catalogVersion}, and report schema {report.schemaVersion}.
          Amounts retain the precision saved by the engine. Percentages and bar lengths are display summaries.
        </p>
        {report.result.assumptions.length ? (
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {report.result.assumptions.map(assumption => (
              <div className="min-w-0 border-t border-border pt-3" key={assumption.code}>
                <dt className="text-sm font-semibold wrap-anywhere">{assumptionLabels[assumption.code] ?? assumption.code}</dt>
                <dd className="form-help mt-1 wrap-anywhere">{assumption.description}</dd>
              </div>
            ))}
          </dl>
        ) : <p className="form-help mt-2">This snapshot contains no supplemental assumptions.</p>}
        <a className="text-link mt-4 text-sm" href={`/api/reports/${encodeURIComponent(report.slug)}`}>View the saved report data</a>
      </section>
      <ReportContact slug={report.slug} primary={primaryIntent} />
    </>
  );
}
