import { Button } from '@/components/ui/button';
import { providerNames } from '@/lib/catalog/provider-names';
import type { CalculatorCatalog } from './catalog';
import { FieldOrigin } from './field-origin';
import { draftFieldOrder, type DraftField, type WorkloadDraft } from './workload-draft';
import { fieldLabels, qualityLabels, taskLabels } from './workload-labels';

function displayValue(workload: WorkloadDraft, field: DraftField, catalog: CalculatorCatalog) {
  const value = workload[field];
  if (!value) return 'Missing';
  if (field === 'providerId') return providerNames[value] ?? value;
  if (field === 'modelId') return catalog.models.find(model => model.id === value && model.providerId === workload.providerId)?.displayName ?? value;
  if (field === 'taskType' && workload.taskType) return taskLabels[workload.taskType];
  if (field === 'qualityRequirement' && workload.qualityRequirement) return qualityLabels[workload.qualityRequirement];
  return field.endsWith('Percent') ? `${value}%` : value;
}

export function IntakePreview({
  workloads, catalog, canAppend, disabled, confirmingReplace, onAppend, onReplace, onCancelReplace,
}: {
  workloads: WorkloadDraft[];
  catalog: CalculatorCatalog;
  canAppend: boolean;
  disabled: boolean;
  confirmingReplace: boolean;
  onAppend: () => void;
  onReplace: () => void;
  onCancelReplace: () => void;
}) {
  return (
    <section aria-labelledby="intake-preview-title" className="mt-5 border-t border-border pt-4">
      <h3 id="intake-preview-title" className="text-lg font-semibold">Extracted workload preview</h3>
      <p className="form-help mt-1">Review the suggestions, then add or replace your draft. You can edit every field in the workload editor.</p>
      {workloads.map((workload, index) => (
        <details key={workload.id} open={index === 0} className="disclosure mt-3">
          <summary>Suggested workload {index + 1}<span className="disclosure-icon" aria-hidden="true" /></summary>
          <dl className="grid gap-x-5 gap-y-3 pb-4 sm:grid-cols-2 lg:grid-cols-3">
            {draftFieldOrder.map(field => (
              <div className="min-w-0" key={field}>
                <dt className="text-sm font-semibold">{fieldLabels[field]}</dt>
                <dd className="text-sm wrap-anywhere">{displayValue(workload, field, catalog)}</dd>
                <dd className="form-help"><FieldOrigin field={field} origin={workload.origins?.[field] ?? 'unknown'} /></dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled || !canAppend} onClick={onAppend}>Add to draft</Button>
        <Button type="button" variant="ghost" disabled={disabled} onClick={onReplace}>
          {confirmingReplace ? 'Replace all workloads' : 'Replace draft'}
        </Button>
        {confirmingReplace && <Button type="button" variant="outline" onClick={onCancelReplace}>Keep current draft</Button>}
      </div>
      {confirmingReplace && <p className="form-help mt-2" role="status">Replacing the draft removes every workload currently in the editor.</p>}
      {!canAppend && <p className="form-help mt-2">Adding the suggestions would exceed the 10-workload limit.</p>}
    </section>
  );
}
