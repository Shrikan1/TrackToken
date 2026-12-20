import { describe, expect, it, vi } from 'vitest';
import { createDraftStore, DRAFT_STORAGE_KEY, DRAFT_STORAGE_VERSION } from '@/features/calculator/draft-store';
import { emptyWorkload } from '@/features/calculator/workload-draft';
import { MAX_WORKLOADS } from '@/lib/validation/contracts';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe('manual workload drafts', () => {
  it('hydrates on demand and persists stable IDs, partial numbers, and the catalog version', async () => {
    const storage = memoryStorage();
    const notify = vi.fn();
    const draft = createDraftStore(notify, () => storage);
    draft.getState().addWorkload();
    const [line] = draft.getState().workloads;
    draft.getState().updateWorkload({
      ...line, providerId: 'openai', monthlyRequests: '10,000', repeatedPrefixPercent: '12.',
      avgInputTokens: 'someone@example.com',
    });
    draft.getState().setCatalogVersion('catalog-1');

    const restored = createDraftStore(notify, () => storage);
    expect(restored.getState().workloads).toEqual([]);
    await restored.persist.rehydrate();
    expect(restored.getState().workloads).toEqual([{
      ...line, providerId: 'openai', monthlyRequests: '10,000', repeatedPrefixPercent: '12.',
    }]);
    expect(restored.getState().catalogVersion).toBe('catalog-1');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).not.toContain('someone@example.com');
    expect(notify).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid JSON', () => '{'],
    ['unrecognized version', () => JSON.stringify({ version: 2, state: { workloads: [emptyWorkload()], catalogVersion: null } })],
    ['unexpected data', () => JSON.stringify({ version: DRAFT_STORAGE_VERSION, state: { workloads: [emptyWorkload()], catalogVersion: null, consent: true } })],
    ['duplicate IDs', () => {
      const line = emptyWorkload();
      return JSON.stringify({ version: DRAFT_STORAGE_VERSION, state: { workloads: [line, { ...line, id: line.id.toUpperCase() }], catalogVersion: null } });
    }],
  ])('recovers from %s by clearing only the draft key', async (_, serialized) => {
    const storage = memoryStorage();
    storage.setItem(DRAFT_STORAGE_KEY, serialized());
    storage.setItem('unrelated', 'keep');
    const notify = vi.fn();
    const draft = createDraftStore(notify, () => storage);
    await draft.persist.rehydrate();
    expect(notify).toHaveBeenCalledWith('recovered');
    expect(storage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
    expect(storage.getItem('unrelated')).toBe('keep');
    expect(draft.getState().addWorkload()).toBeDefined();
    expect(draft.getState().workloads).toHaveLength(1);
  });

  it('keeps editing and clearing possible when browser storage throws', async () => {
    const notify = vi.fn();
    const draft = createDraftStore(notify, () => { throw new DOMException('Denied', 'SecurityError'); });
    await draft.persist.rehydrate();
    const firstId = draft.getState().addWorkload();
    const secondId = draft.getState().duplicateWorkload(firstId!);
    expect(secondId).toBeDefined();
    expect(draft.getState().workloads).toHaveLength(2);
    const clearedId = draft.getState().clearDraft();
    expect(draft.getState().workloads).toMatchObject([{ id: clearedId, monthlyRequests: '' }]);
    expect(notify).toHaveBeenCalledWith('unavailable');
  });

  it('duplicates next to the original and enforces the minimum and maximum', () => {
    const storage = memoryStorage();
    const draft = createDraftStore(vi.fn(), () => storage);
    const firstId = draft.getState().addWorkload()!;
    draft.getState().removeWorkload(firstId);
    expect(draft.getState().workloads).toHaveLength(1);
    const [first] = draft.getState().workloads;
    draft.getState().updateWorkload({ ...first, monthlyRequests: '42' });
    const lastId = draft.getState().addWorkload();
    const copyId = draft.getState().duplicateWorkload(firstId);
    expect(draft.getState().workloads).toMatchObject([
      { id: firstId, monthlyRequests: '42' }, { id: copyId, monthlyRequests: '42' }, { id: lastId, monthlyRequests: '' },
    ]);
    while (draft.getState().workloads.length < MAX_WORKLOADS) draft.getState().addWorkload();
    expect(draft.getState().addWorkload()).toBeUndefined();
    expect(draft.getState().duplicateWorkload(firstId)).toBeUndefined();
    draft.getState().removeWorkload(firstId);
    expect(draft.getState().workloads).toHaveLength(MAX_WORKLOADS - 1);
  });
});
