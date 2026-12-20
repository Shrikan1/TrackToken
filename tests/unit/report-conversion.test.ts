import { afterEach, describe, expect, it, vi } from 'vitest';
import { primaryLeadIntent } from '@/features/report/lead-intent';
import { prepareLeadRequest, submitLead } from '@/features/report/lead-request';

const slug = 'a'.repeat(22);
const contact = { email: ' Test@Example.COM ', company: ' ', role: ' FinOps Lead ', spendBand: '50_to_999', consent: true };
const expectedPayload = { reportSlug: slug, email: 'test@example.com', role: 'FinOps Lead', spendBand: '50_to_999', consent: true, intent: 'save_report' };

describe('report lead conversion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['0.00000000', 'price_alert'],
    ['49.99999999', 'price_alert'],
    ['50', 'save_report'],
    ['50.00000001', 'save_report'],
    ['999.99999999', 'save_report'],
    ['1000.00000000', 'save_report'],
    ['1000.00000001', 'request_call'],
  ])('selects the CTA for exact monthly technical savings %s', (savings, intent) => {
    expect(primaryLeadIntent(savings)).toBe(intent);
  });

  it('normalizes fields, requires intent-specific consent, and omits empty optional fields', () => {
    expect(prepareLeadRequest(slug, 'save_report', contact)).toEqual({ payload: expectedPayload, errors: {} });
    expect(prepareLeadRequest(slug, 'price_alert', { ...contact, consent: false, spendBand: 'custom' })).toMatchObject({
      payload: undefined, errors: { consent: expect.any(String), spendBand: expect.any(String) },
    });
  });

  it('recognizes only a matching HTTP 202 receipt as success', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: { status: 'received', reportPath: `/report/${slug}` } }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ data: { status: 'received', reportPath: '/elsewhere' } }, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ data: { status: 'received', reportPath: `/report/${slug}` } }));
    vi.stubGlobal('fetch', fetch);
    const { payload } = prepareLeadRequest(slug, 'save_report', contact);
    if (!payload) throw new Error('Lead fixture must be valid.');
    const { signal } = new AbortController();
    expect(await submitLead(payload, signal)).toEqual({ kind: 'received' });
    expect(fetch).toHaveBeenCalledWith('/api/leads', expect.objectContaining({ method: 'POST', body: JSON.stringify(payload) }));
    expect(await submitLead(payload, signal)).toMatchObject({ kind: 'error' });
    expect(await submitLead(payload, signal)).toMatchObject({ kind: 'error' });
  });

  it('uses Retry-After and reports network errors without echoing contact details', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '13' } }))
      .mockRejectedValueOnce(new Error('Private test@example.com')));
    const { payload } = prepareLeadRequest(slug, 'request_call', contact);
    if (!payload) throw new Error('Lead fixture must be valid.');
    const { signal } = new AbortController();
    expect(await submitLead(payload, signal)).toEqual({ kind: 'limited', retryAfterSeconds: 13 });
    expect(await submitLead(payload, signal)).toEqual({ kind: 'error', message: 'The request did not finish. Check your connection and try again.' });
  });
});
