import 'server-only';

import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { ApiError } from '../api/responses';
import { getCatalog, getModel, getModelsByProvider } from '../catalog';
import { blockIntakeBudget, reserveIntakeBudget, settleIntakeBudget } from '../security/spending-budget';
import { LLMOutput, type IntakeDraft, type TaskType } from '../validation/contracts';
import { ExtractionOutput, type ExtractedLine } from './prompts';
import { MAX_INTAKE_COST, prepareIntakeCall } from './provider';

type Cited<T> = { value: T | null; quote: string | null };
type DraftLine = IntakeDraft['workloads'][number];
const unknown = { value: null, origin: 'unknown' } as const;
const explicit = <T>(value: T) => ({ value, origin: 'explicit' as const });
const inferred = <T>(value: T, reason: string) => ({ value, origin: 'inferred' as const, reason });

function groundedQuote<T>(description: string, field: Cited<T>): string | null {
  const quote = field.quote;
  if (field.value === null || !quote) return null;
  const escaped = quote.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  // Reject clipped numbers, ranges and model names that merely start with a catalog ID.
  const wholeQuote = new RegExp('(?<![\\w./:+−–—-]|\\d,)' + escaped + '(?![\\w/:+−–—-]|[.,]\\w)');
  return wholeQuote.test(description) ? quote : null;
}

function modelFields(description: string, line: ExtractedLine) {
  const providerQuote = groundedQuote(description, line.providerId);
  const providerId = line.providerId.value;
  const provider = providerId && providerQuote?.toLowerCase() === providerId &&
    getModelsByProvider(providerId).length > 0 ? providerId : null;

  const modelId = line.modelId.value;
  const quote = groundedQuote(description, line.modelId);
  const model = modelId && (provider
    ? getModel(provider, modelId)
    : !providerId && getCatalog().models.find(entry => entry.id === modelId));
  if (!model || !quote || ![model.id, model.displayName.toLowerCase()].includes(quote.toLowerCase())) {
    return { providerId: provider ? explicit(provider) : unknown, modelId: unknown };
  }

  return {
    providerId: provider ? explicit(provider) : inferred(model.providerId, 'The catalog identifies the provider for the stated model.'),
    modelId: explicit(model.id),
  };
}

const numericLiteral = /(?<![\w.,])([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(?:\s*(thousand|million|billion|[kmb]|%|percent\b))?(?![\w,]|\.\d)/gi;
const multipliers: Record<string, number> = {
  k: 1_000, thousand: 1_000,
  m: 1_000_000, million: 1_000_000,
  b: 1_000_000_000, billion: 1_000_000_000,
};

function quantity(
  description: string,
  field: Cited<number>,
  context: readonly RegExp[],
  kind: 'count' | 'share' = 'count',
) {
  const quote = groundedQuote(description, field);
  if (!quote || !context.every(pattern => pattern.test(quote)) ||
      /\b(?:no|not|never|between|from|less than|more than|at least|at most|up to)\b/i.test(quote)) {
    return unknown;
  }
  const matches = [...quote.matchAll(numericLiteral)];
  if (matches.length !== 1) return unknown;

  const [, number, suffix = ''] = matches[0];
  const unit = suffix.toLowerCase();
  const percent = unit === '%' || unit === 'percent';
  if ((kind === 'count' && percent) || (kind === 'share' && unit && !percent)) return unknown;
  const stated = new Decimal(number.replace(/,/g, ''));
  if (stated.isNegative()) return unknown;
  const normalized = percent ? stated.div(100) : stated.times(multipliers[unit] ?? 1);
  return field.value !== null && normalized.equals(field.value) ? explicit(field.value) : unknown;
}

function label(value: string): string {
  return value.toLowerCase().replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();
}

const taskEvidence: Record<TaskType, RegExp> = {
  chat: /\b(?:chatbots?|conversation(?:al)?|chatting)\b/i,
  classification_extraction: /\b(?:classif\w*|extract\w*|categoriz\w*)\b/i,
  summarization: /\bsummari[sz]\w*\b/i,
  code_generation: /\b(?:generat\w+|writ\w+)\s+(?:\w+\s+){0,2}code\b/i,
  rag_qa: /\b(?:rag|retrieval[ -]augmented)\b/i,
  agentic_multi_step: /\b(?:multi[ -]step agents?|agentic workflows?)\b/i,
};

function taskType(description: string, field: ExtractedLine['taskType']) {
  const quote = groundedQuote(description, field);
  if (!field.value || !quote) return unknown;
  if (label(quote) === label(field.value)) return explicit(field.value);
  return taskEvidence[field.value].test(quote)
    ? inferred(field.value, 'The described activity matches this task category.')
    : unknown;
}

function normalizeLine(description: string, line: ExtractedLine): DraftLine {
  const quality = groundedQuote(description, line.qualityRequirement);
  return {
    ...modelFields(description, line),
    monthlyRequests: quantity(description, line.monthlyRequests, [
      /\b(?:requests?|reqs?|calls?|queries|invocations?)\b/i,
      /\b(?:monthly|per month|a month|each month)\b|\/month\b/i,
    ]),
    avgInputTokens: quantity(description, line.avgInputTokens, [/\b(?:input|prompt)\b/i, /\btokens?\b/i]),
    avgOutputTokens: quantity(description, line.avgOutputTokens, [/\b(?:output|completion)\b/i, /\btokens?\b/i]),
    taskType: taskType(description, line.taskType),
    qualityRequirement: quality && line.qualityRequirement.value && label(quality) === label(line.qualityRequirement.value)
      ? explicit(line.qualityRequirement.value)
      : unknown,
    repeatedPrefixShare: quantity(description, line.repeatedPrefixShare, [
      /\b(?:repeat\w*|shared|same)\b/i, /\bprefix(?:es)?\b/i,
    ], 'share'),
    batchEligibleShare: quantity(description, line.batchEligibleShare, [/\bbatch(?:es|ed|ing)?\b/i], 'share'),
  };
}

function parseDraft(description: string, draftJson: string | null): IntakeDraft {
  if (!draftJson || draftJson.length > 32_768) throw new ApiError('INTAKE_INVALID_DRAFT');
  try {
    const extracted = ExtractionOutput.parse(JSON.parse(draftJson));
    return LLMOutput.parse({ workloads: extracted.workloads.map(line => normalizeLine(description, line)) });
  } catch {
    throw new ApiError('INTAKE_INVALID_DRAFT');
  }
}

export async function extractWorkload(description: string, requestId: string) {
  const catalog = getCatalog();
  const generateDraft = prepareIntakeCall(description, catalog);
  await reserveIntakeBudget(requestId, MAX_INTAKE_COST);

  const { draftJson, usage } = await generateDraft();
  if (usage === 'unpriced') {
    await blockIntakeBudget(requestId);
    throw new ApiError('INTAKE_BUDGET_UNAVAILABLE');
  }
  if (typeof usage === 'number') await settleIntakeBudget(requestId, usage);
  const { workloads } = parseDraft(description, draftJson);
  return { catalogVersion: catalog.version, workloads: workloads.map(line => ({ id: randomUUID(), ...line })) };
}
