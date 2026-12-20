import { selectPriceBand } from '@/lib/catalog/price-bands';
import { providerNames } from '@/lib/catalog/provider-names';
import type { PricingCatalog, PublicReport, ResultSnapshot, WorkloadLine } from '@/lib/validation/contracts';
import { hasSpend } from './report-values';

type ReportLine = ResultSnapshot['lines'][number];
type Evidence = NonNullable<ResultSnapshot['evidence']>;
type LineEvidence = Evidence['workloads'][number];
type Option = ReportLine['options'][number];
type Strategy = LineEvidence['scenarios'][number]['strategy'];

export function sourceUrl(value: string) {
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.username && !url.password && !url.search ? url.href : undefined;
}

export function reportEvidence(report: PublicReport, currentCatalog: PricingCatalog) {
  const catalog = currentCatalog.version === report.catalogVersion ? currentCatalog : undefined;
  const evidence = report.result.evidence;
  const sources = new Map((catalog?.sources ?? []).map(source => [source.id, source]));
  for (const source of evidence?.catalogSources ?? []) sources.set(source.id, source);
  return { catalog, sources, evidence };
}

export type ReportEvidence = ReturnType<typeof reportEvidence>;

export function modelLabel(catalog: PricingCatalog | undefined, modelId: string, providerId?: string) {
  const model = catalog?.models.find(model => model.id === modelId && model.providerId === providerId);
  const provider = providerId && (providerNames[providerId] ?? providerId);
  return provider ? `${provider} · ${model?.displayName ?? modelId}` : modelId;
}

function strategyFromOption(option: Option): Strategy | undefined {
  if (option.tradeoff.startsWith('Routing scenario.')) return 'route';
  if (option.tradeoff.startsWith('Full replacement scenario.')) return 'replace';
}

export function optionEvidence(option: Option, evidence?: LineEvidence) {
  const strategy = strategyFromOption(option);
  const matches = evidence?.scenarios.filter(scenario => scenario.providerId === option.providerId &&
    scenario.modelId === option.modelId && scenario.monthlyCostUsd === option.monthlyCostUsd &&
    (!strategy || scenario.strategy === strategy));
  const scenario = matches?.length === 1 ? matches[0] : undefined;
  return { strategy: scenario?.strategy ?? strategy, scenario };
}

export function selectedModelId(line: ReportLine, evidence?: LineEvidence) {
  const modelId = line.strategy === 'route' ? line.routedModelId : line.primaryModelId;
  if (line.strategy === 'keep' || !modelId) return null;
  const matched = evidence?.scenarios.filter(scenario => scenario.modelId === modelId &&
    scenario.strategy === line.strategy && scenario.monthlyCostUsd === line.optimizedCostUsd);
  const scenario = matched?.length === 1 ? matched[0] : undefined;
  const providers = new Set(matched?.map(item => item.providerId) ?? []);
  if (!providers.size) {
    for (const option of line.options) {
      if (option.modelId === modelId && option.monthlyCostUsd === line.optimizedCostUsd &&
        strategyFromOption(option) === line.strategy) providers.add(option.providerId);
    }
  }
  return { modelId, providerId: providers.size === 1 ? [...providers][0] : undefined, scenario };
}

export function baselineSourceIds(workload: WorkloadLine, catalog: PricingCatalog | undefined) {
  const model = catalog?.models.find(model => model.id === workload.modelId && model.providerId === workload.providerId);
  return model ? selectPriceBand(model, workload.avgInputTokens)?.sourceIds ?? [] : [];
}

export function workloadLimitations(workload: WorkloadLine, line: ReportLine, catalog: PricingCatalog | undefined, evidence?: LineEvidence) {
  if (!workload.monthlyRequests) return ['This workload has zero monthly requests.'];

  const reasons: string[] = [];
  if (!line.options.length) {
    reasons.push(evidence
      ? 'The saved evaluation contains no eligible, priceable model alternatives for this workload.'
      : 'Replacement and routing require reviewed workload-specific approvals. This snapshot contains no priced model alternatives.');
  } else if (line.strategy === 'keep') {
    reasons.push('The selected plan retains the current model after comparing the eligible priced alternatives.');
  }
  if (line.options.length && evidence) {
    if (!evidence.scenarios.some(scenario => scenario.strategy === 'route')) {
      reasons.push('The saved evaluation contains no eligible priced routing split. Routing requires a reviewed subset and a valid split.');
    }
    if (!evidence.scenarios.some(scenario => scenario.strategy === 'replace')) {
      reasons.push('The saved evaluation contains no eligible priced replacement. A replacement requires approval for the full workload and compatible pricing.');
    }
  }
  const currentModel = catalog?.models.find(model => model.providerId === workload.providerId && model.id === workload.modelId);
  if (line.strategy === 'keep' && currentModel?.optimizationSupport === 'baseline_only') {
    return [...reasons, 'The saved catalog supports baseline pricing only for the current model.'];
  }
  const band = line.strategy === 'keep' && currentModel ? selectPriceBand(currentModel, workload.avgInputTokens) : undefined;
  if (!hasSpend(line.levers.cachingUsd)) {
    if (!workload.repeatedPrefixShare) reasons.push('Prompt caching has no declared repeated input prefix.');
    else if (band && !band.cache) reasons.push('The saved catalog has no cache rate for this model and input band.');
    else reasons.push('The selected plan records no prompt caching contribution.');
  }
  if (!hasSpend(line.levers.batchUsd)) {
    if (!workload.batchEligibleShare) reasons.push('Batching has no declared eligible requests.');
    else if (band && !band.batch) reasons.push('The saved catalog has no batch rate for this model and input band.');
    else reasons.push('The selected plan records no batching contribution.');
  }
  return reasons;
}
