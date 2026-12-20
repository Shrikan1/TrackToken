import { describe, expect, it, vi } from 'vitest';
import { CalculatorCatalog } from '@/features/calculator/catalog';
import { createDraftStore } from '@/features/calculator/draft-store';
import { readIntakePreview } from '@/features/calculator/intake-request';
import { validateWorkload } from '@/features/calculator/validate-workload';
import { getCatalog } from '@/lib/catalog';
import { extractedWorkload } from '../fixtures/intake';

const catalog = CalculatorCatalog.parse(getCatalog());
const response = (workload = extractedWorkload, version = catalog.version) => ({
  data: { catalogVersion: version, workloads: [workload] },
});

describe('AI workload preview', () => {
  it('normalizes fractions, preserves unknown fields and excludes server reason text', () => {
    const result = readIntakePreview(response(), catalog);
    expect(result).toMatchObject({ kind: 'preview', preview: { workloads: [{
      monthlyRequests: '12000', avgOutputTokens: '', repeatedPrefixPercent: '29', batchEligiblePercent: '0',
      origins: { providerId: 'inferred', avgOutputTokens: 'unknown', repeatedPrefixPercent: 'explicit' },
    }] } });
    expect(JSON.stringify(result)).not.toContain('fixture evidence');
  });

  it.each([
    ['invalid catalog version', response(extractedWorkload, 'old-catalog')],
    ['unsupported model', response({ ...extractedWorkload, modelId: { value: 'unknown-model', origin: 'explicit' } })],
    ['missing shape', { data: { catalogVersion: catalog.version } }],
    ['duplicate UUIDs', { data: { catalogVersion: catalog.version, workloads: [extractedWorkload, extractedWorkload] } }],
    ['private fields', { data: { ...response().data, description: 'contact@example.com' } }],
  ])('rejects %s', (_, body) => {
    expect(readIntakePreview(body, catalog)).toMatchObject({ kind: 'error' });
  });

  it('preserves pending inference across hydration and duplication, then submits only confirmed structured fields', async () => {
    const preview = readIntakePreview(response(), catalog);
    if (preview.kind !== 'preview') throw new Error('Expected a usable preview.');
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); },
    };
    const store = createDraftStore(vi.fn(), () => storage);
    store.getState().importWorkloads(preview.preview.workloads, 'replace');
    const [imported] = store.getState().workloads;
    store.getState().updateWorkload({ ...imported, avgOutputTokens: '200' });
    store.getState().duplicateWorkload(imported.id);
    const restored = createDraftStore(vi.fn(), () => storage);
    await restored.persist.rehydrate();
    const [first, copy] = restored.getState().workloads;
    expect(first.origins?.avgOutputTokens).toBeUndefined();
    expect(validateWorkload(first, catalog)).toMatchObject({ inferencePending: true, line: undefined });
    expect(validateWorkload(copy, catalog)).toMatchObject({ inferencePending: true, line: undefined });
    restored.getState().confirmInferences(first.id);
    const reviewed = validateWorkload(restored.getState().workloads[0], catalog);
    expect(reviewed.line).toMatchObject({ avgOutputTokens: 200, repeatedPrefixShare: 0.29 });
    expect(reviewed.line).not.toHaveProperty('origins');
  });
});
