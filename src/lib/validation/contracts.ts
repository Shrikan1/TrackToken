import { z } from 'zod';

export const TaskType = z.enum([
  'chat', 'classification_extraction', 'summarization',
  'code_generation', 'rag_qa', 'agentic_multi_step',
]);
export const QualityRequirement = z.enum([
  'must_stay_frontier', 'good_enough', 'cheapest_that_works',
]);
export const QualityTier = z.enum(['frontier', 'mid', 'small']);
const ModelId = z.string().regex(/^[a-z0-9][a-z0-9._:/-]{0,159}$/);
const ProviderId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);
const LineId = z.string().uuid();
const Requests = z.number().int().min(0).max(1_000_000_000);
const Tokens = z.number().int().min(0).max(10_000_000);
const Share = z.number().finite().min(0).max(1);
const Version = z.string().min(1).max(100);
export const ScenarioApprovalId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);
export const ReportSlug = z.string().length(22).regex(/^[A-Za-z0-9_-]+$/);
export const USD = z.string().regex(/^(0|[1-9][0-9]*)(\.[0-9]+)?$/).max(80);
export const ModelIdentity = z.object({ providerId: ProviderId, modelId: ModelId }).strict();
export const MAX_WORKLOADS = 10;

export const WorkloadLine = z.object({
  id: LineId,
  providerId: ProviderId,
  modelId: ModelId,
  monthlyRequests: Requests,
  avgInputTokens: Tokens,
  avgOutputTokens: Tokens,
  taskType: TaskType,
  qualityRequirement: QualityRequirement,
  repeatedPrefixShare: Share,
  batchEligibleShare: Share,
}).strict().superRefine((line, ctx) => {
  if (line.monthlyRequests > 0 && line.avgInputTokens + line.avgOutputTokens === 0) {
    ctx.addIssue({ code: 'custom', message: 'Nonempty workloads require positive token usage.' });
  }
});
export const Workloads = z.array(WorkloadLine).min(1).max(MAX_WORKLOADS).superRefine((lines, ctx) => {
  if (new Set(lines.map(line => line.id.toLowerCase())).size !== lines.length) {
    ctx.addIssue({ code: 'custom', message: 'Workload IDs must be unique.' });
  }
});
export const RoutingInput = z.object({
  workloadId: LineId,
  catalogVersion: Version,
  distribution: z.object({ routableShare: Share, retainedShare: Share }).strict(),
  verifiedCandidates: z.array(z.object({
    providerId: ProviderId,
    modelId: ModelId,
    taskType: TaskType,
    qualityRequirement: QualityRequirement,
    evidenceId: z.string().trim().min(1).max(160),
  }).strict()),
}).strict();
export type RoutingInput = z.infer<typeof RoutingInput>;

export const IntakeRequest = z.object({ description: z.string().trim().min(1).max(4000) }).strict();

const draftField = <T extends z.ZodTypeAny>(schema: T) => z.object({
  value: schema.nullable(),
  origin: z.enum(['explicit','inferred','unknown']),
  reason: z.string().max(240).optional(),
}).superRefine((field, ctx) => {
  const f = field as { value: unknown; origin: string; reason?: string };
  if ((f.origin === 'unknown') !== (f.value === null)) {
    ctx.addIssue({ code: 'custom', message: 'Only unknown values may be null.' });
  }
  if (f.origin === 'inferred' && !f.reason?.trim()) {
    ctx.addIssue({ code: 'custom', message: 'Inferred values require a reason.' });
  }
});
export const IntakeDraftLine = z.object({
  providerId: draftField(ProviderId), modelId: draftField(ModelId),
  monthlyRequests: draftField(Requests), avgInputTokens: draftField(Tokens),
  avgOutputTokens: draftField(Tokens), taskType: draftField(TaskType),
  qualityRequirement: draftField(QualityRequirement),
  repeatedPrefixShare: draftField(Share), batchEligibleShare: draftField(Share),
}).strict();
export const LLMOutput = z.object({ workloads: z.array(IntakeDraftLine).min(1).max(10) }).strict();
export const CreateReportRequest = z.object({
  catalogVersion: Version,
  workloads: Workloads,
  publicDisclosureAccepted: z.literal(true),
  scenarioApprovalId: ScenarioApprovalId.optional(),
}).strict();
export type CreateReportRequest = z.infer<typeof CreateReportRequest>;

const ModelOption = z.object({
  modelId: ModelId, providerId: ProviderId, qualityTier: QualityTier,
  monthlyCostUsd: USD, tradeoff: z.string().max(500),
  sourceIds: z.array(z.string().max(160)).min(1).max(20),
}).strict();
const LeverSavings = z.object({
  downgradeUsd: USD, cachingUsd: USD, batchUsd: USD, routingUsd: USD,
}).strict();
const Assumption = z.object({ code: z.string().max(100), description: z.string().max(1000) }).strict();
export const Source = z.object({ id: z.string().min(1), url: z.string().url(), checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
export const EvaluationSource = Source.extend({
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/),
  url: z.url({ protocol: /^https$/, hostname: z.regexes.domain }).max(500).refine(value => {
    const url = URL.parse(value);
    return url !== null && !url.username && !url.password && !url.search;
  }),
  checkedOn: z.iso.date(),
}).strict();
const ScenarioEvidence = ModelIdentity.extend({
  strategy: z.enum(['replace', 'route']),
  monthlyCostUsd: USD,
  sourceIds: z.array(z.string()),
  evaluation: EvaluationSource,
  routedRequests: Requests.optional(),
}).strict();
const ReportEvidence = z.object({
  catalogSources: z.array(Source),
  committedCapacityModels: z.array(ModelIdentity),
  workloads: z.array(z.object({
    workloadId: LineId,
    baselineSourceIds: z.array(z.string()),
    selectedSourceIds: z.array(z.string()),
    requestedRoutableShare: Share.optional(),
    routingRationale: z.string().min(1).max(300).optional(),
    scenarios: z.array(ScenarioEvidence),
  }).strict()).min(1).max(10),
}).strict();
const ReportLine = z.object({
  workloadId: LineId,
  currentCostUsd: USD, optimizedCostUsd: USD, savingsUsd: USD,
  strategy: z.enum(['keep','replace','route']),
  primaryModelId: ModelId,
  routedModelId: ModelId.nullable(), routedShare: Share,
  reason: z.string().max(1000),
  levers: LeverSavings,
  options: z.array(ModelOption).max(3),
  assumptions: z.array(Assumption).max(40),
}).strict();
export const ResultSnapshot = z.object({
  currency: z.literal('USD'),
  currentMonthlyUsd: USD, optimizedMonthlyUsd: USD, monthlySavingsUsd: USD,
  annualSavingsUsd: USD,
  committedCapacity: z.object({
    assumedDiscountShare: z.literal(0.2), eligibleSpendUsd: USD,
    additionalMonthlySavingsUsd: USD, combinedMonthlyUsd: USD,
    combinedAnnualSavingsUsd: USD,
  }).strict(),
  levers: LeverSavings,
  lines: z.array(ReportLine).min(1).max(10),
  assumptions: z.array(Assumption).max(40),
  evidence: ReportEvidence.optional(),
}).strict();
export const REPORT_SCHEMA_VERSION = 1;
export const PublicReport = z.object({
  slug: ReportSlug, catalogVersion: Version, engineVersion: Version,
  schemaVersion: z.literal(REPORT_SCHEMA_VERSION), createdAt: z.string().datetime({ offset: true }),
  workloads: Workloads, result: ResultSnapshot,
}).strict().refine(report =>
  report.workloads.length === report.result.lines.length &&
  report.workloads.every((line, index) => line.id === report.result.lines[index].workloadId) &&
  (!report.result.evidence || (
    report.workloads.length === report.result.evidence.workloads.length &&
    report.workloads.every((line, index) => line.id === report.result.evidence?.workloads[index]?.workloadId)
  )),
  { message: 'Result lines must correspond to the report workloads.' },
);

export const LeadIntent = z.enum(['save_report','request_call','price_alert']);
export const SpendBand = z.enum(['under_50','50_to_999','1000_to_4999','5000_to_19999','20000_plus']);
export const CreateLeadRequest = z.object({
  reportSlug: ReportSlug,
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  company: z.string().trim().min(1).max(120).optional(),
  role: z.string().trim().min(1).max(120).optional(),
  spendBand: SpendBand.optional(),
  intent: LeadIntent,
  consent: z.literal(true),
}).strict();
export type WorkloadLine = z.infer<typeof WorkloadLine>;
export type IntakeDraft = z.infer<typeof LLMOutput>;
export type ResultSnapshot = z.infer<typeof ResultSnapshot>;
export type PublicReport = z.infer<typeof PublicReport>;
export type CreateLeadRequest = z.infer<typeof CreateLeadRequest>;
export type TaskType = z.infer<typeof TaskType>;
export type QualityTier = z.infer<typeof QualityTier>;
export type QualityRequirement = z.infer<typeof QualityRequirement>;

const RatePair = z.object({ inputUsdPerMillion: USD, outputUsdPerMillion: USD }).strict();
const CacheRates = z.object({
  minPrefixTokens: Tokens,
  readUsdPerMillion: USD,
  storageUsdPerMillionTokenHour: USD.nullable(),
  batchReadUsdPerMillion: USD.nullable(),
}).strict();
const CachePricing = z.discriminatedUnion('writeBilling', [
  CacheRates.extend({
    writeBilling: z.literal('implicit'),
    writeUsdPerMillion: z.null(),
    batchWriteUsdPerMillion: z.null(),
  }),
  CacheRates.extend({
    writeBilling: z.enum(['inclusive', 'surcharge']),
    writeUsdPerMillion: USD,
    batchWriteUsdPerMillion: USD.nullable(),
  }),
]);
const PriceBand = z.object({
  minInputTokens: Tokens, maxInputTokens: Tokens.nullable(), standard: RatePair,
  batch: RatePair.nullable(),
  cache: CachePricing.nullable(),
  sourceIds: z.array(z.string().min(1)).min(1),
}).strict();
export const ModelCatalogEntry = z.object({
  id: ModelId, providerId: ProviderId, displayName: z.string().min(1).max(120),
  providerTier: z.enum(['flagship','mid','small']),
  maxContextTokens: Tokens, maxOutputTokens: Tokens,
  priceBands: z.array(PriceBand).min(1),
  quality: z.array(z.object({ taskType: TaskType, tier: QualityTier,
    sourceIds: z.array(z.string().min(1)).min(1), note: z.string().max(1000),
  }).strict()),
  pricingNotes: z.array(z.string().max(1000)),
  optimizationSupport: z.enum(['supported','baseline_only']),
}).strict();
export const PricingCatalog = z.object({ version: Version, sources: z.array(Source), models: z.array(ModelCatalogEntry).min(1) }).strict();
export type ModelCatalogEntry = z.infer<typeof ModelCatalogEntry>;
export type PricingCatalog = z.infer<typeof PricingCatalog>;
