import 'server-only';

import type { OptimizationResult, ScenarioDecision } from '../engine';
import type { PricingCatalog, ResultSnapshot } from '../validation/contracts';
import type { ScenarioApproval } from './scenario-approvals';

function pricingSources(scenario: ScenarioDecision) {
  return [...new Set(scenario.segments.flatMap(segment => segment.pricingSourceIds))];
}

export function collectScenarioEvidence(
  decisions: OptimizationResult['decisions'],
  catalog: PricingCatalog,
  approval: ScenarioApproval,
): NonNullable<ResultSnapshot['evidence']> {
  const catalogSourceIds = new Set<string>();
  const workloads = decisions.map((decision, index) => {
    const { replacements, routing } = approval.workloads[index];
    const baselineSourceIds = pricingSources(decision.baseline);
    const selectedSourceIds = pricingSources(decision.selected);
    const scenarios = decision.scenarios.flatMap(scenario => {
      const { candidate, strategy } = scenario;
      if (!candidate || strategy === 'keep') return [];

      const approvals = strategy === 'replace' ? replacements : routing?.candidates;
      const reviewed = approvals?.find(model =>
        model.providerId === candidate.providerId && model.modelId === candidate.modelId,
      );
      if (!reviewed) throw new Error('Missing evidence for evaluated scenario.');

      const sourceIds = [...new Set([...pricingSources(scenario), ...(scenario.qualitySourceIds ?? [])])];
      sourceIds.forEach(id => catalogSourceIds.add(id));
      return [{
        ...candidate,
        strategy,
        monthlyCostUsd: scenario.optimizedCostUsd,
        sourceIds,
        evaluation: reviewed.evaluation,
        ...(strategy === 'route' && {
          routedRequests: scenario.segments
            .filter(segment => segment.providerId === candidate.providerId && segment.modelId === candidate.modelId)
            .reduce((total, segment) => total + segment.requests, 0),
        }),
      }];
    });
    [...baselineSourceIds, ...selectedSourceIds].forEach(id => catalogSourceIds.add(id));
    const requestedRoutableShare = decision.routing.requestedDistribution?.routableShare;
    return {
      workloadId: decision.workloadId,
      baselineSourceIds,
      selectedSourceIds,
      ...(routing && requestedRoutableShare !== undefined && {
        requestedRoutableShare,
        routingRationale: routing.rationale,
      }),
      scenarios,
    };
  });

  const catalogSources = catalog.sources.filter(source => catalogSourceIds.has(source.id));
  if (catalogSources.length !== catalogSourceIds.size) throw new Error('Missing catalog sources for evaluated scenario.');
  return { catalogSources, workloads, committedCapacityModels: approval.committedCapacityModels };
}
