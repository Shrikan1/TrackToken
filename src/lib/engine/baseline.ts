
import Decimal from 'decimal.js';
import type { WorkloadLine, ModelCatalogEntry } from '../validation/contracts';
import { getModel, selectPriceBand, validateWorkloadAgainstCatalog } from '../catalog/index';
import type {
  LineBaseCost,
  WorkloadCosts,
  EngineError,
  CostResult,
  UsdString,
} from './types';


Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

const MILLION = new Decimal(1_000_000);

const DISPLAY_DECIMAL_PLACES = 8;


function computeInputCost(
  requests: number,
  avgInputTokens: number,
  inputRatePerMillion: Decimal,
): Decimal {
  return new Decimal(requests)
    .times(avgInputTokens)
    .times(inputRatePerMillion)
    .dividedBy(MILLION);
}

function computeOutputCost(
  requests: number,
  avgOutputTokens: number,
  outputRatePerMillion: Decimal,
): Decimal {
  return new Decimal(requests)
    .times(avgOutputTokens)
    .times(outputRatePerMillion)
    .dividedBy(MILLION);
}

function toUsdString(value: Decimal): UsdString {
  return value.toDecimalPlaces(DISPLAY_DECIMAL_PLACES).toFixed(DISPLAY_DECIMAL_PLACES);
}


export function computeLineCost(
  line: WorkloadLine,
): CostResult<LineBaseCost> {
  if (line.monthlyRequests < 0 || line.avgInputTokens < 0 || line.avgOutputTokens < 0) {
    const error: EngineError = {
      code: 'INVALID_INPUT',
      workloadId: line.id,
      message: 'monthlyRequests, avgInputTokens and avgOutputTokens must be non-negative.',
    };
    return { ok: false, error };
  }

  const validationError = validateWorkloadAgainstCatalog(line);
  if (validationError) {
    const error: EngineError = {
      code: validationError.code,
      workloadId: line.id,
      message: validationError.message,
    };
    return { ok: false, error };
  }

  const model = getModel(line.providerId, line.modelId) as ModelCatalogEntry;
  const band = selectPriceBand(model, line.avgInputTokens)!;

  const inputRate  = new Decimal(band.standard.inputUsdPerMillion);
  const outputRate = new Decimal(band.standard.outputUsdPerMillion);

  const inputCost  = computeInputCost(line.monthlyRequests, line.avgInputTokens, inputRate);
  const outputCost = computeOutputCost(line.monthlyRequests, line.avgOutputTokens, outputRate);
  const totalCost  = inputCost.plus(outputCost);

  return {
    ok: true,
    value: {
      workloadId:   line.id,
      model,
      inputCostUsd: toUsdString(inputCost),
      outputCostUsd: toUsdString(outputCost),
      totalCostUsd:  toUsdString(totalCost),
    },
  };
}


export function computeWorkloadCosts(
  lines: WorkloadLine[],
): CostResult<WorkloadCosts> {
  const lineResults: LineBaseCost[] = [];
  let runningTotal = new Decimal(0);

  for (const line of lines) {
    const result = computeLineCost(line);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    lineResults.push(result.value);
    runningTotal = runningTotal.plus(new Decimal(result.value.totalCostUsd));
  }

  return {
    ok: true,
    value: {
      lines: lineResults,
      totalCostUsd: toUsdString(runningTotal),
    },
  };
}
