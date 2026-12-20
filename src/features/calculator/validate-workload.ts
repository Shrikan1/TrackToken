import { selectPriceBand } from '@/lib/catalog/price-bands';
import { WorkloadLine } from '@/lib/validation/contracts';
import type { CalculatorCatalog } from './catalog';
import type { DraftField, WorkloadDraft } from './workload-draft';

const wholeNumberFormat = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
const percentageFormat = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
const numbers = new Intl.NumberFormat('en-US');

export type FieldErrors = Partial<Record<DraftField, string>>;

export const draftFieldOrder = [
  'providerId', 'modelId', 'monthlyRequests', 'avgInputTokens', 'avgOutputTokens',
  'taskType', 'qualityRequirement', 'repeatedPrefixPercent', 'batchEligiblePercent',
] as const satisfies readonly DraftField[];

function parseWholeNumber(value: string) {
  return wholeNumberFormat.test(value.trim()) ? Number(value.replaceAll(',', '')) : NaN;
}

function parseShare(value: string) {
  const trimmed = value.trim();
  if (!percentageFormat.test(trimmed)) return NaN;
  const [whole, fraction = ''] = trimmed.split('.');
  if (Number(whole) === 100 && /[1-9]/.test(fraction)) return NaN;
  return Number(trimmed) / 100;
}

export function validateWorkload(workload: WorkloadDraft, catalog: CalculatorCatalog) {
  const {
    monthlyRequests, avgInputTokens, avgOutputTokens, repeatedPrefixPercent, batchEligiblePercent, ...fields
  } = workload;
  const inputTokens = parseWholeNumber(avgInputTokens);
  const outputTokens = parseWholeNumber(avgOutputTokens);
  const parsed = WorkloadLine.safeParse({
    ...fields,
    monthlyRequests: parseWholeNumber(monthlyRequests),
    avgInputTokens: inputTokens,
    avgOutputTokens: outputTokens,
    repeatedPrefixShare: parseShare(repeatedPrefixPercent),
    batchEligibleShare: parseShare(batchEligiblePercent),
  });
  const errors: FieldErrors = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      switch (field) {
        case 'monthlyRequests':
        case 'avgInputTokens':
        case 'avgOutputTokens':
          errors[field] = workload[field].trim()
            ? `Enter a whole number from 0 to ${numbers.format(WorkloadLine.shape[field].maxValue ?? 0)}.`
            : 'Enter a value. Use 0 if none.';
          break;
        case 'taskType':
          errors.taskType = 'Choose a task type.';
          break;
        case 'qualityRequirement':
          errors.qualityRequirement = 'Choose a quality requirement.';
          break;
        case 'repeatedPrefixShare':
          errors.repeatedPrefixPercent = 'Enter a percentage from 0 to 100. Use 0 if none.';
          break;
        case 'batchEligibleShare':
          errors.batchEligiblePercent = 'Enter a percentage from 0 to 100. Use 0 if none.';
          break;
        case undefined:
          errors.avgInputTokens = 'A workload with requests needs input or output tokens above 0.';
          break;
      }
    }
  }

  const providers = catalog.models.some(model => model.providerId === workload.providerId);
  const model = catalog.models.find(model => model.providerId === workload.providerId && model.id === workload.modelId);
  if (!providers) errors.providerId = workload.providerId ? 'This provider is unavailable. Choose another provider.' : 'Choose a provider.';
  if (!model) errors.modelId = workload.modelId && providers ? 'This model is unavailable. Choose another model.' : 'Choose a model.';

  if (model) {
    if (!errors.avgOutputTokens && outputTokens > model.maxOutputTokens) {
      errors.avgOutputTokens = `This model allows up to ${numbers.format(model.maxOutputTokens)} output tokens.`;
    }
    if (!errors.avgInputTokens && !errors.avgOutputTokens && inputTokens + outputTokens > model.maxContextTokens) {
      errors.avgInputTokens = `Input and output together must fit the ${numbers.format(model.maxContextTokens)}-token context limit.`;
    }
    if (!errors.avgInputTokens && !selectPriceBand(model, inputTokens)) {
      errors.avgInputTokens = 'The catalog has no rate for this input token count. Check the count or choose another model.';
    }
  }

  return { errors, model, line: parsed.success && !Object.keys(errors).length ? parsed.data : undefined };
}
