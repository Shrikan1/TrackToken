/**
 * Public engine exports.
 *
 * Consumers import from here, not from individual engine modules.
 * This keeps internal implementation details (arithmetic helpers, Decimal
 * configuration) private and gives us one stable surface to change.
 */

export { computeLineCost, computeWorkloadCosts } from './baseline';
export type {
  LineBaseCost,
  WorkloadCosts,
  EngineError,
  CostResult,
  UsdString,
} from './types';
