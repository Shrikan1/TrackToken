// Used only by the Playwright server to supply raw-text Neon HTTP rows.
const originalFetch = globalThis.fetch;
const approvedSlug = 'a'.repeat(22);
const historicalSlug = 'b'.repeat(22);
const unavailableSlug = 'c'.repeat(22);
const invalidSnapshotSlug = 'd'.repeat(22);
const savingsAtBoundary = new Map([
  ['e'.repeat(22), ['49.99999999', '1950.00000001', '599.99999988', '1930.00000001', '839.99999988']],
  ['f'.repeat(22), ['50', '1950', '600', '1930', '840']],
  ['g'.repeat(22), ['1000', '1000', '12000', '980', '12240']],
  ['h'.repeat(22), ['1000.00000001', '999.99999999', '12000.00000012', '979.99999999', '12240.00000012']],
]);
const model = { providerId: 'openai', modelId: 'gpt-6-luna' };
const baselineSource = { id: 'test-baseline', checkedOn: '2026-12-18', url: 'https://pricing.example.com/baseline' };
const selectedSource = { id: 'test-selected', checkedOn: '2026-12-18', url: 'https://pricing.example.com/selected' };
const unsafeSource = { id: 'test-invalid-link', checkedOn: '2026-12-18', url: 'javascript:alert(1)' };
const fullReview = { id: 'test-full', checkedOn: '2026-12-18', url: 'https://evaluation.example.com/full' };
const subsetReview = { id: 'test-subset', checkedOn: '2026-12-18', url: 'https://evaluation.example.com/subset' };
const zeroLevers = { downgradeUsd: '0', cachingUsd: '0', batchUsd: '0', routingUsd: '0' };
const first = {
  id: '31f07b3a-699f-41db-a10a-841809ff1857', providerId: 'openai', modelId: 'gpt-6.2-sol',
  monthlyRequests: 500000, avgInputTokens: 4000, avgOutputTokens: 800, taskType: 'classification_extraction',
  qualityRequirement: 'cheapest_that_works', repeatedPrefixShare: 0, batchEligibleShare: 0,
};
const second = { ...first, id: '61907b3a-699f-41db-a10a-841809ff1868' };
const sourceIds = [selectedSource.id, unsafeSource.id];
const replacementOption = { ...model, qualityTier: 'small', monthlyCostUsd: '400', tradeoff: 'Full replacement scenario. Review extraction accuracy.', sourceIds };
const routingOption = { ...model, qualityTier: 'small', monthlyCostUsd: '6100', tradeoff: 'Routing scenario. Review the evaluated subset.', sourceIds };
const routed = { ...model, strategy: 'route', monthlyCostUsd: '6100', evaluation: subsetReview, sourceIds, routedRequests: 125000 };

const approvedResult = {
  currency: 'USD', currentMonthlyUsd: '16000', optimizedMonthlyUsd: '6500', monthlySavingsUsd: '9500', annualSavingsUsd: '114000',
  committedCapacity: { assumedDiscountShare: 0.2, eligibleSpendUsd: '500', additionalMonthlySavingsUsd: '100', combinedMonthlyUsd: '6400', combinedAnnualSavingsUsd: '115200' },
  levers: { ...zeroLevers, downgradeUsd: '7600', routingUsd: '1900' },
  assumptions: [{ code: 'ANNUAL_VOLUME', description: 'Annual estimates use 12 months of unchanged traffic and rates.' }],
  lines: [
    {
      workloadId: first.id, currentCostUsd: '8000', optimizedCostUsd: '400', savingsUsd: '7600',
      strategy: 'replace', primaryModelId: model.modelId, routedModelId: null, routedShare: 0,
      reason: 'The selected full replacement has the lowest estimated monthly cost for this workload.',
      levers: { ...zeroLevers, downgradeUsd: '7600' }, options: [replacementOption, routingOption], assumptions: [],
    },
    {
      workloadId: second.id, currentCostUsd: '8000', optimizedCostUsd: '6100', savingsUsd: '1900',
      strategy: 'route', primaryModelId: second.modelId, routedModelId: model.modelId, routedShare: 0.25,
      reason: 'The selected routing split has the lowest estimated monthly cost for this workload.',
      levers: { ...zeroLevers, routingUsd: '1900' }, options: [routingOption], assumptions: [],
    },
  ],
  evidence: {
    catalogSources: [baselineSource, selectedSource, unsafeSource],
    committedCapacityModels: [model],
    workloads: [
      {
        workloadId: first.id, baselineSourceIds: [baselineSource.id], selectedSourceIds: [selectedSource.id],
        scenarios: [{ ...model, strategy: 'replace', monthlyCostUsd: '400', evaluation: fullReview, sourceIds }, routed],
      },
      {
        workloadId: second.id, baselineSourceIds: [baselineSource.id], selectedSourceIds: [selectedSource.id],
        requestedRoutableShare: 0.25, routingRationale: 'The simpler quarter of requests passed the subset evaluation.',
        scenarios: [routed],
      },
    ],
  },
};

const historicalResult = {
  currency: 'USD', currentMonthlyUsd: '0', optimizedMonthlyUsd: '0', monthlySavingsUsd: '0', annualSavingsUsd: '0',
  committedCapacity: { assumedDiscountShare: 0.2, eligibleSpendUsd: '0', additionalMonthlySavingsUsd: '0', combinedMonthlyUsd: '0', combinedAnnualSavingsUsd: '0' },
  levers: zeroLevers, assumptions: [],
  lines: [{
    workloadId: first.id, currentCostUsd: '0', optimizedCostUsd: '0', savingsUsd: '0',
    strategy: 'keep', primaryModelId: first.modelId, routedModelId: null, routedShare: 0,
    reason: 'The standard baseline is the lowest cost at report precision.',
    levers: zeroLevers, options: [], assumptions: [],
  }],
};

function reportRow(slug, catalog, workloads, result) {
  return [slug, catalog, '1.0.0', '1', '2026-12-19 12:00:00+00', JSON.stringify(workloads), JSON.stringify(result)];
}

function boundaryResult([monthlySavingsUsd, optimizedMonthlyUsd, annualSavingsUsd, combinedMonthlyUsd, combinedAnnualSavingsUsd]) {
  const levers = { ...zeroLevers, cachingUsd: monthlySavingsUsd };
  return {
    ...historicalResult, currentMonthlyUsd: '2000', optimizedMonthlyUsd, monthlySavingsUsd, annualSavingsUsd, levers,
    committedCapacity: {
      assumedDiscountShare: 0.2, eligibleSpendUsd: '100', additionalMonthlySavingsUsd: '20',
      combinedMonthlyUsd, combinedAnnualSavingsUsd,
    },
    lines: [{ ...historicalResult.lines[0], currentCostUsd: '2000', optimizedCostUsd: optimizedMonthlyUsd, savingsUsd: monthlySavingsUsd, levers }],
  };
}

globalThis.fetch = async (resource, init) => {
  const url = new URL(resource instanceof Request ? resource.url : resource);
  if (url.hostname === 'journey-redis.invalid') return (await import('./journey-services.mjs')).redisResponse(String(init?.body));
  if (url.hostname === 'generativelanguage.googleapis.com') return (await import('./journey-services.mjs')).intakeResponse();
  if (url.hostname === 'api.resend.com') return Response.json({ id: '49f3999a-0ce1-4ea6-ab68-afcd6dc2e794' });
  const connection = new Headers(init?.headers).get('Neon-Connection-String');
  if (!connection || new URL(connection).hostname !== 'report-fixture.invalid') return originalFetch(resource, init);
  const { query, params } = JSON.parse(String(init?.body));
  if (!query?.startsWith('select "public_slug"')) return (await import('./journey-services.mjs')).queryDatabase(query, params);
  const [slug] = params;
  if (slug === unavailableSlug) return new Response(null, { status: 503 });
  const rows = [];
  if (slug === approvedSlug) rows.push(reportRow(slug, '1.1.0', [first, second], approvedResult));
  if (slug === historicalSlug) rows.push(reportRow(slug, 'historical-catalog', [{ ...first, monthlyRequests: 0 }], historicalResult));
  if (savingsAtBoundary.has(slug)) rows.push(reportRow(slug, '1.1.0', [first], boundaryResult(savingsAtBoundary.get(slug))));
  if (slug === invalidSnapshotSlug) {
    rows.push(reportRow(slug, '1.1.0', [{ ...first, monthlyRequests: 0 }], { ...historicalResult, privateEmail: 'private@example.com' }));
  }
  if (!rows.length) return (await import('./journey-services.mjs')).queryDatabase(query, params);
  return Response.json({
    rows,
    fields: [
      ['public_slug', 25], ['catalog_version', 25], ['engine_version', 25], ['schema_version', 23],
      ['created_at', 1184], ['workload_snapshot', 3802], ['result_snapshot', 3802],
    ].map(([name, dataTypeID]) => ({ name, dataTypeID })),
  });
};
