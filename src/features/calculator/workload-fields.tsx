'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { providerNames } from '@/lib/catalog/provider-names';
import { QualityRequirement, TaskType } from '@/lib/validation/contracts';
import type { CalculatorCatalog } from './catalog';
import { FieldOrigin } from './field-origin';
import type { FieldErrors } from './validate-workload';
import { MAX_NUMBER_LENGTH, type DraftField, type WorkloadDraft } from './workload-draft';
import { fieldLabels, qualityLabels, taskLabels } from './workload-labels';

const usageFields = [
  { name: 'monthlyRequests', help: 'Count API calls, including calls made by multi-step workflows.' },
  { name: 'avgInputTokens', help: 'Include the system prompt, user message, and any retrieved context per request.' },
  { name: 'avgOutputTokens', help: 'Average tokens generated per request. Round to a whole token.' },
] as const;

const opportunityFields = [
  { name: 'repeatedPrefixPercent', help: 'Percent of each prompt that begins with identical tokens. Reuse makes those tokens candidates for caching.' },
  { name: 'batchEligiblePercent', help: 'Percent of requests that can wait up to 24 hours. Enter 0 for interactive traffic.' },
] as const;

type NumberField = (typeof usageFields | typeof opportunityFields)[number];
const number = new Intl.NumberFormat('en-US');

export function workloadHeadingId(id: string) {
  return `workload-${id}`;
}

export function workloadFieldId(id: string, field: DraftField) {
  return `${workloadHeadingId(id)}-${field}`;
}

export function WorkloadFields({
  workload, index, catalog, errors, showErrors, canDuplicate, canRemove, disabled, onChange, onDuplicate, onRemove, onConfirmInferences,
}: {
  workload: WorkloadDraft;
  index: number;
  catalog: CalculatorCatalog;
  errors: FieldErrors;
  showErrors: boolean;
  canDuplicate: boolean;
  canRemove: boolean;
  disabled: boolean;
  onChange: (workload: WorkloadDraft) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onConfirmInferences?: () => void;
}) {
  const [touched, setTouched] = useState<Partial<Record<DraftField, boolean>>>({});
  const label = `Workload ${index + 1}`;
  const providers = [...new Set(catalog.models.map(model => model.providerId))];
  const models = catalog.models.filter(model => model.providerId === workload.providerId);
  const selectedModel = models.find(model => model.id === workload.modelId);

  function fieldProps(field: DraftField) {
    const origin = workload.origins?.[field];
    return {
      id: workloadFieldId(workload.id, field),
      error: showErrors || touched[field] ? errors[field] : undefined,
      label: fieldLabels[field],
      note: origin ? <FieldOrigin field={field} origin={origin} /> : undefined,
    };
  }

  function touch(field: DraftField) {
    setTouched(current => ({ ...current, [field]: true }));
  }

  function renderNumberField({ name, help }: NumberField) {
    return (
      <FormField key={name} {...fieldProps(name)} help={help}>
        {attributes => (
          <input
            {...attributes}
            className="form-control"
            type="text"
            inputMode={name.endsWith('Percent') ? 'decimal' : 'numeric'}
            autoComplete="off"
            maxLength={MAX_NUMBER_LENGTH}
            required
            value={workload[name]}
            onBlur={() => touch(name)}
            onChange={event => onChange({ ...workload, [name]: event.target.value })}
          />
        )}
      </FormField>
    );
  }

  return (
    <fieldset className="workload-fields" aria-labelledby={workloadHeadingId(workload.id)} disabled={disabled}>
      <div className="workload-heading">
        <h3 id={workloadHeadingId(workload.id)} tabIndex={-1} className="text-lg font-semibold">{label}</h3>
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" size="sm" aria-label={`Duplicate ${label.toLowerCase()}`} disabled={!canDuplicate} onClick={onDuplicate}>Duplicate</Button>
          <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${label.toLowerCase()}`} disabled={!canRemove} onClick={onRemove}>Remove</Button>
        </div>
      </div>
      <div className="workload-field-grid">
        <FormField {...fieldProps('providerId')} help="Choose the provider that bills this workload.">
          {attributes => (
            <select {...attributes} className="form-control" required value={workload.providerId}
              onBlur={() => touch('providerId')}
              onChange={event => {
                setTouched(current => ({ ...current, modelId: false }));
                onChange({ ...workload, providerId: event.target.value, modelId: '' });
              }}
            >
              <option value="">Choose a provider</option>
              {workload.providerId && !providers.includes(workload.providerId) && (
                <option value={workload.providerId} disabled>Unavailable provider ({workload.providerId})</option>
              )}
              {providers.map(id => <option key={id} value={id}>{providerNames[id] ?? id}</option>)}
            </select>
          )}
        </FormField>
        <FormField {...fieldProps('modelId')} help={selectedModel
          ? `Up to ${number.format(selectedModel.maxContextTokens)} total context tokens and ${number.format(selectedModel.maxOutputTokens)} output tokens.`
          : 'Select the model currently in use.'}
        >
          {attributes => (
            <select {...attributes} className="form-control" required disabled={!models.length && !workload.modelId}
              value={workload.modelId} onBlur={() => touch('modelId')}
              onChange={event => onChange({ ...workload, modelId: event.target.value })}
            >
              <option value="">{models.length ? 'Choose a model' : 'Choose a provider first'}</option>
              {workload.modelId && !selectedModel && (
                <option value={workload.modelId} disabled>Unavailable model ({workload.modelId})</option>
              )}
              {models.map(model => <option key={model.id} value={model.id}>{model.displayName}</option>)}
            </select>
          )}
        </FormField>
      </div>
      <div className="workload-field-grid workload-usage-grid">{usageFields.map(renderNumberField)}</div>
      <div className="workload-field-grid">
        <FormField {...fieldProps('taskType')} help="Choose the main job this model performs.">
          {attributes => (
            <select {...attributes} className="form-control" required value={workload.taskType}
              onBlur={() => touch('taskType')}
              onChange={event => onChange({ ...workload, taskType: TaskType.safeParse(event.target.value).data ?? '' })}
            >
              <option value="">Choose a task type</option>
              {TaskType.options.map(task => <option key={task} value={task}>{taskLabels[task]}</option>)}
            </select>
          )}
        </FormField>
        <FormField {...fieldProps('qualityRequirement')} help="Choose the minimum quality you can accept for this task.">
          {attributes => (
            <select {...attributes} className="form-control" required value={workload.qualityRequirement}
              onBlur={() => touch('qualityRequirement')}
              onChange={event => onChange({ ...workload, qualityRequirement: QualityRequirement.safeParse(event.target.value).data ?? '' })}
            >
              <option value="">Choose a quality requirement</option>
              {QualityRequirement.options.map(quality => <option key={quality} value={quality}>{qualityLabels[quality]}</option>)}
            </select>
          )}
        </FormField>
        {opportunityFields.map(renderNumberField)}
      </div>
      {onConfirmInferences && (
        <div className="mt-5 border-t border-border pt-3">
          <p className="form-help">Review the inferred values above before you generate a report.</p>
          <Button id={`${workloadHeadingId(workload.id)}-confirm`} type="button" variant="outline" className="mt-2"
            onClick={onConfirmInferences}>Confirm inferred values</Button>
        </div>
      )}
    </fieldset>
  );
}
