import { Disclosure } from '@/components/ui/disclosure';
import { qualityLabels, taskLabels } from '@/features/calculator/workload-labels';
import type { PublicReport, ResultSnapshot } from '@/lib/validation/contracts';
import { baselineSourceIds, modelLabel, optionEvidence, selectedModelId, sourceUrl, workloadLimitations, type ReportEvidence } from './report-evidence';
import { savingsLevers, snapshotUsd } from './report-values';

const counts = new Intl.NumberFormat('en-US');
const ratio = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
const strategyLabels = { keep: 'Retain current model', replace: 'Replace current model', route: 'Route part of this workload' } as const;

type LineEvidence = NonNullable<ResultSnapshot['evidence']>['workloads'][number];
type Source = NonNullable<ResultSnapshot['evidence']>['catalogSources'][number];

function SourceLink({ source, label }: { source: Source; label?: string }) {
  const url = sourceUrl(source.url);
  return (
    <>
      {url ? <a href={url} className="font-medium text-accent underline underline-offset-2 wrap-anywhere">{label ?? source.id}</a>
        : <span className="wrap-anywhere">{label ?? source.id} (link unavailable)</span>}
      {' · Checked '}<time dateTime={source.checkedOn}>{source.checkedOn}</time>
    </>
  );
}

function Sources({ ids, sources }: { ids: readonly string[]; sources: ReportEvidence['sources'] }) {
  if (!ids.length) return <p className="form-help">Source references are unavailable in this snapshot.</p>;
  return (
    <ul className="mt-1 space-y-1 text-sm" role="list">
      {[...new Set(ids)].map(id => {
        const source = sources.get(id);
        return <li key={id}>{source ? <SourceLink source={source} /> : <span className="wrap-anywhere">{id} (archived link unavailable)</span>}</li>;
      })}
    </ul>
  );
}

function ModelOptions({ line, evidence, context }: {
  line: ResultSnapshot['lines'][number];
  evidence?: LineEvidence;
  context: ReportEvidence;
}) {
  if (!line.options.length) return null;
  return (
    <Disclosure title={`Eligible alternatives (${line.options.length})`}>
      <p className="form-help">These are separate monthly scenarios. Validate workload quality before switching models.</p>
      <ol className="mt-3 divide-y divide-border" role="list">
        {line.options.map((option, index) => {
          const { strategy, scenario } = optionEvidence(option, evidence);
          return (
            <li className="py-3" key={`${option.providerId}:${option.modelId}:${index}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="font-semibold wrap-anywhere">{modelLabel(context.catalog, option.modelId, option.providerId)}</p>
                <p className="tabular-nums wrap-anywhere">{snapshotUsd(option.monthlyCostUsd)}/month</p>
              </div>
              <p className="form-help">
                Task quality tier {option.qualityTier}{strategy && ` · ${strategyLabels[strategy]}`}
              </p>
              <p className="mt-2 text-sm wrap-anywhere">{option.tradeoff}</p>
              {scenario?.routedRequests !== undefined && (
                <p className="form-help">{counts.format(scenario.routedRequests)} monthly requests to the evaluated destination.</p>
              )}
              <p className="mt-2 text-sm">
                {scenario ? <SourceLink source={scenario.evaluation} label="Workload quality evaluation" /> : 'A workload evaluation link was not saved for this option.'}
              </p>
              <p className="mt-2 text-sm font-medium">Pricing and tier references</p>
              <Sources ids={option.sourceIds} sources={context.sources} />
            </li>
          );
        })}
      </ol>
    </Disclosure>
  );
}

export function ReportWorkloads({ report, context }: { report: PublicReport; context: ReportEvidence }) {
  return (
    <section className="mt-8" aria-labelledby="recommendations-title">
      <h2 id="recommendations-title" className="section-title">Workload recommendations</h2>
      <p className="form-help mt-1">The selected technical plan accounts for model choice, batching, and caching together.</p>
      <div className="mt-4 divide-y divide-border border-y border-border">
        {report.workloads.map((workload, index) => {
          const line = report.result.lines[index];
          const evidence = context.evidence?.workloads[index];
          const selected = selectedModelId(line, evidence);
          const limitations = workloadLimitations(workload, line, context.catalog, evidence);
          const sourceIds = evidence?.baselineSourceIds ?? baselineSourceIds(workload, context.catalog);
          return (
            <article key={workload.id} className="py-5" aria-labelledby={`report-workload-${index + 1}`}>
              <h3 className="text-lg font-semibold" id={`report-workload-${index + 1}`}>Workload {index + 1} · {taskLabels[workload.taskType]}</h3>
              <p className="form-help">{counts.format(workload.monthlyRequests)} requests/month · {qualityLabels[workload.qualityRequirement]}</p>
              <dl className="my-3 grid gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <dt className="form-help">Current model and monthly cost</dt>
                  <dd className="font-semibold wrap-anywhere">{modelLabel(context.catalog, workload.modelId, workload.providerId)}</dd>
                  <dd className="tabular-nums wrap-anywhere">{snapshotUsd(line.currentCostUsd)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="form-help">Selected plan and monthly cost</dt>
                  <dd className="font-semibold wrap-anywhere">
                    {strategyLabels[line.strategy]}{selected && ` · ${modelLabel(context.catalog, selected.modelId, selected.providerId)}`}
                  </dd>
                  <dd className="tabular-nums wrap-anywhere">{snapshotUsd(line.optimizedCostUsd)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="form-help">Monthly technical savings</dt>
                  <dd className="font-semibold text-accent tabular-nums wrap-anywhere">{snapshotUsd(line.savingsUsd)}</dd>
                </div>
              </dl>
              <p className="text-sm wrap-anywhere">
                {line.strategy === 'keep' && line.options.length === 0
                  ? 'The selected plan retains the current model and accounts for supported pricing changes.'
                  : line.reason}
              </p>
              {line.strategy === 'route' && <p className="form-help mt-1">Applied routing share {ratio.format(line.routedShare)}.</p>}
              <Disclosure title="Workload inputs, savings and sources">
                <p className="text-sm">
                  Average tokens per request {counts.format(workload.avgInputTokens)} input and {counts.format(workload.avgOutputTokens)} output.
                  {' '}Repeated prefix {ratio.format(workload.repeatedPrefixShare)} · batch eligible {ratio.format(workload.batchEligibleShare)}.
                </p>
                <dl className="my-3 grid gap-2 sm:grid-cols-2">
                  {savingsLevers.map(({ key, label }) => (
                    <div key={key} className="flex flex-wrap gap-x-2 text-sm">
                      <dt>{label}</dt><dd className="font-semibold tabular-nums wrap-anywhere">{snapshotUsd(line.levers[key])}/month</dd>
                    </div>
                  ))}
                </dl>
                {evidence?.routingRationale && (
                  <p className="form-help">
                    {evidence.requestedRoutableShare !== undefined && `Reviewed routing split ${ratio.format(evidence.requestedRoutableShare)}. `}
                    {evidence.routingRationale}
                  </p>
                )}
                {line.assumptions.map(assumption => <p key={assumption.code} className="form-help">{assumption.description}</p>)}
                {selected?.scenario && <p className="mt-2 text-sm"><SourceLink source={selected.scenario.evaluation} label="Selected model quality evaluation" /></p>}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div><p className="text-sm font-semibold">Baseline pricing sources</p><Sources ids={sourceIds} sources={context.sources} /></div>
                  <div><p className="text-sm font-semibold">Selected plan pricing sources</p><Sources ids={evidence?.selectedSourceIds ?? (line.strategy === 'keep' ? sourceIds : [])} sources={context.sources} /></div>
                </div>
              </Disclosure>
              <ModelOptions line={line} evidence={evidence} context={context} />
              {limitations.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-secondary-foreground">
                  {limitations.map(reason => <li key={reason}>{reason}</li>)}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
