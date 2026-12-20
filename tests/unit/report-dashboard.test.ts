import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { baselineSourceIds, optionEvidence, reportEvidence, selectedModelId, sourceUrl, workloadLimitations } from '@/features/report/report-evidence';
import { barWidth, savingsLevers, savingsPercentage, snapshotUsd } from '@/features/report/report-values';
import { getCatalog } from '@/lib/catalog';
import { optimizeWorkloads } from '@/lib/engine';
import type { PublicReport, ResultSnapshot, WorkloadLine } from '@/lib/validation/contracts';

const catalog = getCatalog();
const workload: WorkloadLine = {
  id: '163896a1-faf6-4e05-9fdc-feb6d85a9b73',
  providerId: 'anthropic', modelId: 'claude-sonnet-5.5',
  monthlyRequests: 100_000, avgInputTokens: 2_000, avgOutputTokens: 300,
  taskType: 'classification_extraction', qualityRequirement: 'good_enough',
  repeatedPrefixShare: 0.6, batchEligibleShare: 0.5,
};
const optimized = optimizeWorkloads([workload]);
if (!optimized.ok) throw new Error('Invalid report fixture.');
const result = optimized.value.result;

describe('report snapshot presentation', () => {
  it('keeps exact dollars and sub-cent values without floating-point rounding', () => {
    expect(snapshotUsd('12345678901234567890.00000001')).toBe('$12,345,678,901,234,567,890.00000001');
    expect(snapshotUsd('2.56000000')).toBe('$2.56');
    expect(snapshotUsd('0.00000000')).toBe('$0.00');
    expect(snapshotUsd('331')).toBe('$331.00');
  });

  it('handles zero and tiny percentages and uses the declared chart scale', () => {
    expect(savingsPercentage('0', '0.00')).toBeNull();
    expect(savingsPercentage('0', '1')).toBe('0%');
    expect(savingsPercentage('9500', '16000')).toBe('59.38%');
    expect(savingsPercentage('0.00000001', '100')).toBe('<0.01%');
    expect(savingsPercentage('99.99999999', '100')).toBe('>99.99%');
    expect(barWidth('0', '0')).toBe('0%');
    expect(barWidth('25', '100')).toBe('25%');
  });

  it('reads technical lever amounts whose exact sum reconciles to the saved engine result', () => {
    const levers = savingsLevers.map(({ key }) => result.levers[key]);
    expect(Decimal.sum(...levers).eq(result.monthlySavingsUsd)).toBe(true);
    expect(new Decimal(result.currentMonthlyUsd).minus(result.optimizedMonthlyUsd).eq(result.monthlySavingsUsd)).toBe(true);
    expect(new Decimal(result.monthlySavingsUsd).times(12).eq(result.annualSavingsUsd)).toBe(true);
    expect(savingsLevers.map(({ key }) => key)).toEqual(['downgradeUsd', 'cachingUsd', 'batchUsd', 'routingUsd']);
  });

  it('resolves pricing references from the saved catalog version and prefers snapshot copies', () => {
    const source = { id: catalog.sources[0].id, url: 'https://archive.example.com/pricing', checkedOn: '2026-12-17' };
    const report: PublicReport = {
      slug: 'a'.repeat(22), catalogVersion: catalog.version, engineVersion: '1.0.0',
      schemaVersion: 1, createdAt: '2026-12-19T12:00:00Z', workloads: [workload], result: {
        ...result, evidence: {
          catalogSources: [source], committedCapacityModels: [],
          workloads: [{ workloadId: workload.id, baselineSourceIds: [source.id], selectedSourceIds: [source.id], scenarios: [] }],
        },
      },
    };
    expect(reportEvidence(report, catalog).sources.get(source.id)).toEqual(source);
    const historical = reportEvidence({ ...report, catalogVersion: 'earlier' }, catalog);
    expect(historical.catalog).toBeUndefined();
    expect([...historical.sources.values()]).toEqual([source]);
    expect(baselineSourceIds(workload, historical.catalog)).toEqual([]);
    expect(baselineSourceIds(workload, catalog).length).toBeGreaterThan(0);
  });

  it('maps evidence to the specific saved scenario when one model has two options', () => {
    const identity = { providerId: 'mistral', modelId: 'mistral-small-4' };
    const replace = { ...identity, strategy: 'replace' as const, monthlyCostUsd: '100', sourceIds: ['pricing'],
      evaluation: { id: 'replace', url: 'https://evaluation.example.com/full', checkedOn: '2026-12-18' } };
    const route = { ...replace, strategy: 'route' as const, routedRequests: 20,
      evaluation: { ...replace.evaluation, id: 'route' } };
    const option = { ...identity, monthlyCostUsd: '100', qualityTier: 'small' as const, sourceIds: ['pricing'] };
    const evidence = { workloadId: workload.id, baselineSourceIds: ['pricing'], selectedSourceIds: ['pricing'], scenarios: [replace, route] };
    expect(optionEvidence({ ...option, tradeoff: 'Routing scenario. Test.' }, evidence).scenario).toEqual(route);
    expect(optionEvidence({ ...option, tradeoff: 'Full replacement scenario. Test.' }, evidence).scenario).toEqual(replace);
    expect(optionEvidence({ ...option, tradeoff: 'Unclassified option.' }, evidence).scenario).toBeUndefined();
    expect(selectedModelId({ ...result.lines[0], strategy: 'route', routedModelId: identity.modelId, optimizedCostUsd: '100' }, evidence))
      .toMatchObject({ ...identity, scenario: route });
  });

  it('explains missing approvals and unsupported input from saved facts', () => {
    const line: ResultSnapshot['lines'][number] = { ...result.lines[0], levers: {
      downgradeUsd: '0', cachingUsd: '0', batchUsd: '0', routingUsd: '0',
    } };
    const reasons = workloadLimitations({ ...workload, repeatedPrefixShare: 0, batchEligibleShare: 0 }, line, catalog);
    expect(reasons).toEqual([
      'Replacement and routing require reviewed workload-specific approvals. This snapshot contains no priced model alternatives.',
      'Prompt caching has no declared repeated input prefix.',
      'Batching has no declared eligible requests.',
    ]);
    expect(workloadLimitations({ ...workload, monthlyRequests: 0 }, line, undefined)).toEqual(['This workload has zero monthly requests.']);
  });

  it.each(['javascript:alert(1)', 'https://name:secret@example.com', 'https://example.com/?token=secret', 'http://example.com'])(
    'rejects unsafe source URL %j', url => expect(sourceUrl(url)).toBeUndefined(),
  );
});
