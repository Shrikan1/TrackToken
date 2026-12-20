import { z } from 'zod';
import { ModelCatalogEntry, PricingCatalog } from '@/lib/validation/contracts';

const TokenBand = ModelCatalogEntry.shape.priceBands.element.pick({
  minInputTokens: true,
  maxInputTokens: true,
}).strip();

const CalculatorModel = ModelCatalogEntry.pick({
  id: true,
  providerId: true,
  displayName: true,
  maxContextTokens: true,
  maxOutputTokens: true,
}).extend({ priceBands: z.array(TokenBand).min(1) }).strip();

export const CalculatorCatalog = z.object({
  version: PricingCatalog.shape.version,
  models: z.array(CalculatorModel).min(1),
});

export type CalculatorCatalog = z.infer<typeof CalculatorCatalog>;
