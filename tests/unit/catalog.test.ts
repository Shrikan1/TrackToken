/**
 * Catalog integrity tests.
 *
 * These tests verify that the RAW_CATALOG data file is internally consistent
 * and passes the PricingCatalog Zod schema. A failure here means a developer
 * made a data error; it should block CI before bad rates reach production.
 */

import { describe, it, expect } from 'vitest';
import { PricingCatalog } from '../../src/lib/validation/contracts';
import { RAW_CATALOG, CATALOG_VERSION } from '../../src/lib/catalog/catalog';
import { getCatalog, getModel, getModelsByProvider } from '../../src/lib/catalog/index';

// ─── Schema compliance ────────────────────────────────────────────────────────

describe('catalog schema', () => {
  it('passes PricingCatalog Zod validation', () => {
    const result = PricingCatalog.safeParse(RAW_CATALOG);
    if (!result.success) {
      // Surface the first few issues for fast debugging.
      const issues = result.error.issues
        .slice(0, 5)
        .map(i => `${i.path.join('.')}: ${i.message}`)
        .join('\n');
      throw new Error(`Catalog schema validation failed:\n${issues}`);
    }
    expect(result.success).toBe(true);
  });

  it('exports a non-empty version string matching the catalog version field', () => {
    expect(CATALOG_VERSION).toBeTruthy();
    expect(RAW_CATALOG.version).toBe(CATALOG_VERSION);
  });
});

// ─── Provider coverage ────────────────────────────────────────────────────────

describe('provider coverage', () => {
  const REQUIRED_PROVIDERS = ['openai', 'anthropic', 'google', 'mistral', 'deepseek', 'together'];

  it('includes all six required providers', () => {
    const catalogProviders = new Set(RAW_CATALOG.models.map(m => m.providerId));
    for (const provider of REQUIRED_PROVIDERS) {
      expect(catalogProviders.has(provider), `Missing provider: ${provider}`).toBe(true);
    }
  });

  it('has at least two models per required provider', () => {
    for (const provider of REQUIRED_PROVIDERS) {
      const models = RAW_CATALOG.models.filter(m => m.providerId === provider);
      expect(models.length, `Provider "${provider}" has fewer than 2 models`).toBeGreaterThanOrEqual(2);
    }
  });
});

// ─── Model identity ───────────────────────────────────────────────────────────

describe('model identity', () => {
  it('has no duplicate model IDs', () => {
    const ids = RAW_CATALOG.models.map(m => m.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('every model has at least one price band', () => {
    for (const model of RAW_CATALOG.models) {
      expect(
        model.priceBands.length,
        `Model "${model.id}" has no price bands`,
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it('every price band has at least one source ID', () => {
    for (const model of RAW_CATALOG.models) {
      for (const band of model.priceBands) {
        expect(
          band.sourceIds.length,
          `Model "${model.id}" has a price band with no source IDs`,
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('every source ID in price bands exists in the top-level sources array', () => {
    const knownSourceIds = new Set(RAW_CATALOG.sources.map(s => s.id));
    for (const model of RAW_CATALOG.models) {
      for (const band of model.priceBands) {
        for (const sid of band.sourceIds) {
          expect(
            knownSourceIds.has(sid),
            `Model "${model.id}" references unknown source ID "${sid}"`,
          ).toBe(true);
        }
      }
    }
  });
});

// ─── Price band sanity ────────────────────────────────────────────────────────

describe('price band sanity', () => {
  it('standard rates are positive decimal strings', () => {
    // Matches any positive decimal: "0.10", "1", "2.50", "0.005", etc.
    // The value must be > 0, so "0" alone is not allowed.
    const positiveDecimal = /^(0\.[0-9]*[1-9][0-9]*|[1-9][0-9]*(\.[0-9]+)?)$/;
    for (const model of RAW_CATALOG.models) {
      for (const band of model.priceBands) {
        expect(
          positiveDecimal.test(band.standard.inputUsdPerMillion),
          `Model "${model.id}" has non-positive standard input rate: "${band.standard.inputUsdPerMillion}"`,
        ).toBe(true);
        expect(
          positiveDecimal.test(band.standard.outputUsdPerMillion),
          `Model "${model.id}" has non-positive standard output rate: "${band.standard.outputUsdPerMillion}"`,
        ).toBe(true);
      }
    }
  });

  it('price band minInputTokens is non-negative and maxInputTokens is null or >= min', () => {
    for (const model of RAW_CATALOG.models) {
      for (const band of model.priceBands) {
        expect(band.minInputTokens).toBeGreaterThanOrEqual(0);
        if (band.maxInputTokens !== null) {
          expect(band.maxInputTokens).toBeGreaterThanOrEqual(band.minInputTokens);
        }
      }
    }
  });
});

// ─── Lookup functions ─────────────────────────────────────────────────────────

describe('catalog lookup', () => {
  it('getCatalog returns the validated catalog', () => {
    const catalog = getCatalog();
    expect(catalog.version).toBe(CATALOG_VERSION);
    expect(catalog.models.length).toBeGreaterThan(0);
  });

  it('getModel returns the entry for a valid provider/model pair', () => {
    const model = getModel('openai', 'gpt-6.3-astra');
    expect(model).not.toBeNull();
    expect(model?.providerId).toBe('openai');
    expect(model?.id).toBe('gpt-6.3-astra');
  });

  it('getModel returns null for an unknown model', () => {
    expect(getModel('openai', 'does-not-exist')).toBeNull();
  });

  it('getModel returns null when the model exists but the provider does not match', () => {
    // 'gpt-6.3-astra' belongs to 'openai', not 'anthropic'
    expect(getModel('anthropic', 'gpt-6.3-astra')).toBeNull();
  });

  it('getModelsByProvider returns all models for a provider', () => {
    const openaiModels = getModelsByProvider('openai');
    expect(openaiModels.length).toBeGreaterThanOrEqual(2);
    expect(openaiModels.every(m => m.providerId === 'openai')).toBe(true);
  });

  it('getModelsByProvider returns an empty array for an unknown provider', () => {
    expect(getModelsByProvider('unknown-provider')).toEqual([]);
  });
});
