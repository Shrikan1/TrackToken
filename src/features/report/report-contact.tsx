'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { SpendBand } from '@/lib/validation/contracts';
import { leadCopy } from './lead-copy';
import type { ReportLeadIntent } from './lead-intent';
import { prepareLeadRequest, submitLead, type LeadErrors, type LeadFields } from './lead-request';

const emptyFields: LeadFields = { email: '', company: '', role: '', spendBand: '', consent: false };
const textFields = [
  { name: 'email', label: 'Email address', type: 'email', limit: 254 },
  { name: 'company', label: 'Company (optional)', type: 'text', limit: 120 },
  { name: 'role', label: 'Professional role (optional)', type: 'text', limit: 120 },
] as const;
const spendLabels = {
  under_50: 'Under $50',
  '50_to_999': '$50 to under $1,000',
  '1000_to_4999': '$1,000 to under $5,000',
  '5000_to_19999': '$5,000 to under $20,000',
  '20000_plus': '$20,000 or more',
} satisfies Record<(typeof SpendBand.options)[number], string>;
const fieldOrder = ['email', 'company', 'role', 'spendBand', 'consent'] as const;

export function ReportContact({ slug, primary }: { slug: string; primary: ReportLeadIntent }) {
  const id = useId();
  const [intent, setIntent] = useState(primary);
  const [fields, setFields] = useState(emptyFields);
  const [errors, setErrors] = useState<LeadErrors>({});
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  const [receipts, setReceipts] = useState<ReportLeadIntent[]>([]);
  const request = useRef<AbortController | null>(null);
  const receipt = useRef<HTMLParagraphElement>(null);
  const received = receipts.includes(intent);
  const options: ReportLeadIntent[] = primary === 'save_report' ? [primary] : [primary, 'save_report'];
  const copy = leadCopy[intent];

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (received) receipt.current?.focus();
  }, [intent, received]);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => {
      setRetryAt(0);
      setMessage('You can retry your request now.');
    }, Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  function fieldId(field: keyof LeadFields) {
    return `${id}-${field}`;
  }

  function changeField<Field extends keyof LeadFields>(field: Field, value: LeadFields[Field]) {
    setFields(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
  }

  function selectIntent(next: ReportLeadIntent) {
    if (intent === next || request.current) return;
    setIntent(next);
    setFields(current => ({ ...current, consent: false }));
    setErrors({});
    if (!retryAt) setMessage('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || retryAt > Date.now() || received) return;
    const { payload, errors: invalid } = prepareLeadRequest(slug, intent, fields);
    setErrors(invalid);
    setMessage('');
    if (!payload) {
      const first = fieldOrder.find(field => invalid[field]);
      if (first) window.requestAnimationFrame(() => document.getElementById(fieldId(first))?.focus());
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    const outcome = await submitLead(payload, controller.signal);
    if (controller.signal.aborted) return;
    request.current = null;
    setPending(false);
    if (outcome.kind === 'received') {
      setFields(emptyFields);
      setReceipts(current => [...current, intent]);
    } else if (outcome.kind === 'limited') {
      if (outcome.retryAfterSeconds) setRetryAt(Date.now() + outcome.retryAfterSeconds * 1000);
      setMessage('Too many contact requests. Try again later or use the public report link.');
    } else {
      setMessage(outcome.message);
    }
  }

  return (
    <section className="mt-8 border-t border-border pt-5" aria-labelledby="report-contact">
      <h2 id="report-contact" tabIndex={-1} className="section-title">Report contact options</h2>
      <p className="form-help mt-2">The public report stays available through its link. Submitted contact details are kept private.</p>
      {options.length > 1 && (
        <div role="group" aria-label="Contact options" className="mt-4 flex flex-wrap gap-2">
          {options.map(option => (
            <Button key={option} type="button" variant={option === intent ? 'secondary' : 'outline'}
              disabled={pending} aria-pressed={option === intent} onClick={() => selectIntent(option)}>
              {leadCopy[option].label}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-4 max-w-2xl rounded-lg border border-border bg-canvas p-4 sm:p-5">
        <h3 id="lead-form-title" tabIndex={-1} className="text-lg font-semibold">{copy.label}</h3>
        {received ? (
          <p ref={receipt} tabIndex={-1} className="mt-2 text-sm text-accent" role="status">{copy.receipt}</p>
        ) : (
          <>
            <p className="form-help mt-1">{copy.description}</p>
            <form method="post" autoComplete="off" noValidate aria-labelledby="lead-form-title" onSubmit={handleSubmit}>
              <fieldset aria-label="Contact details" className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2" disabled={pending}>
                {textFields.map(({ name, label, type, limit }) => (
                  <FormField key={name} id={fieldId(name)} label={label} error={errors[name]}>
                    {attributes => (
                      <input {...attributes} className="form-control" type={type} maxLength={limit}
                        autoComplete="off" spellCheck={false} required={name === 'email'} value={fields[name]}
                        onChange={event => changeField(name, event.target.value)} />
                    )}
                  </FormField>
                ))}
                <FormField id={fieldId('spendBand')} label="Monthly LLM spend in USD (optional)" error={errors.spendBand}>
                  {attributes => (
                    <select {...attributes} className="form-control" value={fields.spendBand}
                      onChange={event => changeField('spendBand', event.target.value)}>
                      <option value="">Choose a range</option>
                      {SpendBand.options.map(band => <option key={band} value={band}>{spendLabels[band]}</option>)}
                    </select>
                  )}
                </FormField>
              </fieldset>
              <label className="consent-field" htmlFor={fieldId('consent')}>
                <input id={fieldId('consent')} type="checkbox" required disabled={pending} checked={fields.consent}
                  aria-invalid={errors.consent ? true : undefined} aria-describedby={errors.consent ? `${id}-consent-error` : undefined}
                  onChange={event => changeField('consent', event.target.checked)} />
                {copy.consent}
              </label>
              {errors.consent && <p id={`${id}-consent-error`} className="form-error">{errors.consent}</p>}
              <Button type="submit" className="mt-3 aria-disabled:opacity-60" aria-disabled={pending || Boolean(retryAt)}>
                {pending ? 'Submitting request…' : 'Submit request'}
              </Button>
              <p role="status" className="form-help mt-2">{pending ? 'Submitting your request…' : message}</p>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
