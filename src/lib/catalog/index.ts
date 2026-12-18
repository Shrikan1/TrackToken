
import { PricingCatalog, type ModelCatalogEntry, type WorkloadLine } from '../validation/contracts';
import { RAW_CATALOG } from './catalog';


function loadAndValidateCatalog(): PricingCatalog {
  const result = PricingCatalog.safeParse(RAW_CATALOG);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map(i => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Pricing catalog failed schema validation:\n${issues}`);
  }
  return result.data;
}

const CATALOG: PricingCatalog = loadAndValidateCatalog();


export function getCatalog(): PricingCatalog {
  return CATALOG;
}

export function getModel(
  providerId: string,
  modelId: string,
): ModelCatalogEntry | null {
  return (
    CATALOG.models.find(
      m => m.providerId === providerId && m.id === modelId,
    ) ?? null
  );
}

export function getModelsByProvider(providerId: string): ModelCatalogEntry[] {
  return CATALOG.models.filter(m => m.providerId === providerId);
}


export type WorkloadValidationError =
  | { code: 'UNKNOWN_MODEL';    message: string }
  | { code: 'NO_PRICE_BAND';    message: string }
  | { code: 'ZERO_TOKEN_USAGE'; message: string };

export function validateWorkloadAgainstCatalog(
  line: WorkloadLine,
): WorkloadValidationError | null {
  const pricing = resolveWorkloadPricing(line);
  return pricing.ok ? null : pricing.error;
}

type PriceBand = ModelCatalogEntry['priceBands'][number];

export function resolveWorkloadPricing(line: WorkloadLine):
  | { ok: true; model: ModelCatalogEntry; band: PriceBand }
  | { ok: false; error: WorkloadValidationError } {
  const model = getModel(line.providerId, line.modelId);

  if (!model) {
    return {
      ok: false,
      error: {
        code: 'UNKNOWN_MODEL',
        message: `Model "${line.modelId}" from provider "${line.providerId}" is not in the catalog.`,
      },
    };
  }

  const band = selectPriceBand(model, line.avgInputTokens);
  if (!band) {
    return {
      ok: false,
      error: {
        code: 'NO_PRICE_BAND',
        message: `No price band covers ${line.avgInputTokens} input tokens for model "${line.modelId}".`,
      },
    };
  }

  if (line.monthlyRequests > 0 && line.avgInputTokens + line.avgOutputTokens === 0) {
    return {
      ok: false,
      error: {
        code: 'ZERO_TOKEN_USAGE',
        message: 'A workload with requests > 0 must have at least one positive token count.',
      },
    };
  }

  return { ok: true, model, band };
}


export function selectPriceBand(
  model: ModelCatalogEntry,
  inputTokens: number,
): PriceBand | null {
  for (const band of model.priceBands) {
    const withinLower = inputTokens >= band.minInputTokens;
    const withinUpper = band.maxInputTokens === null || inputTokens <= band.maxInputTokens;
    if (withinLower && withinUpper) return band;
  }
  return null;
}
