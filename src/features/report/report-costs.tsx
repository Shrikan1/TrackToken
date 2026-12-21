import type { ResultSnapshot } from '@/lib/validation/contracts';
import { barWidth, hasSpend, savingsLevers, savingsPercentage, snapshotUsd } from './report-values';

function Amount({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border-t border-border py-3">
      <dt className="text-sm text-secondary-foreground">{label}</dt>
      <dd className={`mt-1 text-xl font-semibold tracking-tight tabular-nums wrap-anywhere ${accent ? 'text-accent' : ''}`}>{value}</dd>
    </div>
  );
}

function CostChart({ title, description, rows, scale }: {
  title: string;
  description: string;
  rows: { label: string; value: string; accent?: boolean }[];
  scale: string;
}) {
  return (
    <figure aria-label={title} className="min-w-0 border-t border-border pt-4">
      <figcaption>
        <h3 className="text-lg font-semibold">{title}</h3>
        <p className="form-help">{description}</p>
      </figcaption>
      <ul className="mt-4 space-y-3" role="list">
        {rows.map(({ label, value, accent }) => (
          <li key={label}>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
              <span>{label}</span>
              <span className="font-semibold tabular-nums wrap-anywhere">{snapshotUsd(value)}</span>
            </div>
            <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div className={`h-full rounded-full ${accent ? 'bg-accent' : 'bg-primary'}`} style={{ width: barWidth(value, scale) }} />
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function ReportCosts({ result }: { result: ResultSnapshot }) {
  const { currentMonthlyUsd, optimizedMonthlyUsd, monthlySavingsUsd, annualSavingsUsd, levers } = result;
  return (
    <section className="mt-8" aria-labelledby="cost-summary-title">
      <h2 id="cost-summary-title" className="section-title">Cost summary</h2>
      <dl className="mt-4 grid gap-x-5 sm:grid-cols-2 lg:grid-cols-5">
        <Amount label="Current monthly cost" value={snapshotUsd(currentMonthlyUsd)} />
        <Amount label="Optimized monthly cost" value={snapshotUsd(optimizedMonthlyUsd)} />
        <Amount label="Monthly technical savings" value={snapshotUsd(monthlySavingsUsd)} accent />
        <Amount label="Annual technical savings" value={snapshotUsd(annualSavingsUsd)} accent />
        <Amount label="Share of current spend saved" value={savingsPercentage(monthlySavingsUsd, currentMonthlyUsd) ?? 'Unavailable at zero spend'} accent />
      </dl>
      {!hasSpend(monthlySavingsUsd) && (
        <p className="mt-4 rounded-lg border border-border bg-canvas p-3 text-sm">
          {hasSpend(currentMonthlyUsd) ? 'The evaluated optimizations produce no technical savings for this report.' : 'This report has zero current spend and zero estimated savings.'}
        </p>
      )}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <CostChart title="Monthly cost comparison" description="Both bars use current monthly cost as the reference." scale={currentMonthlyUsd}
          rows={[
            { label: 'Current monthly cost', value: currentMonthlyUsd },
            { label: 'Optimized monthly cost', value: optimizedMonthlyUsd, accent: true },
          ]} />
        <CostChart title="Monthly savings breakdown" description="Each bar shows this lever’s share of total technical savings." scale={monthlySavingsUsd}
          rows={savingsLevers.map(({ key, label }) => ({ label, value: levers[key], accent: true }))} />
      </div>
    </section>
  );
}

export function CapacityScenario({ capacity }: { capacity: ResultSnapshot['committedCapacity'] }) {
  return (
    <section className="mt-8 rounded-lg border border-border bg-canvas p-4 sm:p-5" aria-labelledby="capacity-title">
      <h2 id="capacity-title" className="section-title">Hypothetical Meterline discount</h2>
      <p className="form-help mt-2">
        This scenario assumes {capacity.assumedDiscountShare * 100}% off eligible standard uncached spend after technical optimization.
        The technical savings above exclude this scenario.
      </p>
      {!hasSpend(capacity.eligibleSpendUsd) && (
        <p className="mt-2 text-sm">This snapshot has no eligible remaining spend for the discount.</p>
      )}
      <dl className="mt-4 grid gap-x-5 sm:grid-cols-2 lg:grid-cols-4">
        <Amount label="Eligible monthly spend" value={snapshotUsd(capacity.eligibleSpendUsd)} />
        <Amount label="Additional monthly discount" value={snapshotUsd(capacity.additionalMonthlySavingsUsd)} />
        <Amount label="Combined monthly cost" value={snapshotUsd(capacity.combinedMonthlyUsd)} />
        <Amount label="Combined annual savings" value={snapshotUsd(capacity.combinedAnnualSavingsUsd)} />
      </dl>
    </section>
  );
}
