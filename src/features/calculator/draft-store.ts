import { persist, type PersistStorage } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { z } from 'zod';
import { MAX_WORKLOADS } from '@/lib/validation/contracts';
import { applyWorkloadEdit, draftFieldOrder, emptyWorkload, needsInferenceReview, retainWorkloadInputs, SavedDraft, type WorkloadDraft } from './workload-draft';

export const DRAFT_STORAGE_KEY = 'tracktoken-workloads';
export const DRAFT_STORAGE_VERSION = 1;
const MAX_SAVED_LENGTH = 16_384;

const StoredDraft = z.strictObject({ state: SavedDraft, version: z.literal(DRAFT_STORAGE_VERSION) });
type StorageNotice = 'recovered' | 'unavailable';
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function draftStorage(
  getStorage: () => DraftStorage,
  notify: (notice: StorageNotice) => void,
): PersistStorage<SavedDraft> {
  return {
    getItem(name) {
      let value: string | null;
      try {
        value = getStorage().getItem(name);
      } catch {
        notify('unavailable');
        return null;
      }
      if (value === null) return null;
      try {
        if (value.length <= MAX_SAVED_LENGTH) {
          const result = StoredDraft.safeParse(JSON.parse(value));
          if (result.success) return result.data;
        }
      } catch {
        // A malformed JSON draft follows the same recovery path as an invalid shape.
      }
      this.removeItem(name);
      notify('recovered');
      return null;
    },
    setItem(name, value) {
      try {
        getStorage().setItem(name, JSON.stringify(value));
      } catch {
        notify('unavailable');
      }
    },
    removeItem(name) {
      try {
        getStorage().removeItem(name);
      } catch {
        notify('unavailable');
      }
    },
  };
}

type DraftStore = SavedDraft & {
  addWorkload: () => string | undefined;
  duplicateWorkload: (id: string) => string | undefined;
  removeWorkload: (id: string) => void;
  updateWorkload: (workload: WorkloadDraft) => void;
  importWorkloads: (incoming: WorkloadDraft[], mode: 'append' | 'replace') => string | undefined;
  confirmInferences: (id: string) => void;
  clearDraft: () => string;
  setCatalogVersion: (version: string) => void;
};

export function createDraftStore(
  notify: (notice: StorageNotice) => void,
  getStorage: () => DraftStorage = () => window.localStorage,
) {
  const storage = draftStorage(getStorage, notify);
  return createStore<DraftStore>()(persist((set, get) => ({
    workloads: [],
    catalogVersion: null,
    addWorkload() {
      const { workloads } = get();
      if (workloads.length >= MAX_WORKLOADS) return;
      const workload = emptyWorkload();
      set({ workloads: [...workloads, workload] });
      return workload.id;
    },
    duplicateWorkload(id) {
      const { workloads } = get();
      const index = workloads.findIndex(workload => workload.id === id);
      if (index < 0 || workloads.length >= MAX_WORKLOADS) return;
      const copy = { ...workloads[index], id: crypto.randomUUID() };
      set({ workloads: [...workloads.slice(0, index + 1), copy, ...workloads.slice(index + 1)] });
      return copy.id;
    },
    removeWorkload(id) {
      const { workloads } = get();
      if (workloads.length > 1) set({ workloads: workloads.filter(workload => workload.id !== id) });
    },
    updateWorkload(workload) {
      set(state => ({ workloads: state.workloads.map(line => line.id === workload.id ? applyWorkloadEdit(line, workload) : line) }));
    },
    importWorkloads(incoming, mode) {
      const current = mode === 'append' ? get().workloads : [];
      if (!incoming.length || current.length + incoming.length > MAX_WORKLOADS) return;
      const imported = incoming.map(line => ({ ...line, id: crypto.randomUUID() }));
      set({ workloads: [...current, ...imported] });
      return imported[0].id;
    },
    confirmInferences(id) {
      set(state => ({ workloads: state.workloads.map(line => {
        if (line.id !== id || !needsInferenceReview(line)) return line;
        const origins = { ...line.origins };
        for (const field of draftFieldOrder) {
          if (origins[field] === 'inferred') origins[field] = 'confirmed';
        }
        return { ...line, origins };
      }) }));
    },
    clearDraft() {
      const workload = emptyWorkload();
      storage.removeItem(DRAFT_STORAGE_KEY);
      set({ workloads: [workload] });
      return workload.id;
    },
    setCatalogVersion(catalogVersion) {
      set({ catalogVersion });
    },
  }), {
    name: DRAFT_STORAGE_KEY,
    version: DRAFT_STORAGE_VERSION,
    skipHydration: true,
    storage,
    partialize: ({ workloads, catalogVersion }) => ({ workloads: workloads.map(retainWorkloadInputs), catalogVersion }),
    merge: (saved, current) => {
      const draft = SavedDraft.safeParse(saved);
      return draft.success ? { ...current, ...draft.data } : current;
    },
  }));
}
