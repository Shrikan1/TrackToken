import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/leads/route';
import { GET as getSavedReport } from '@/app/api/reports/[slug]/route';
import ReportImage, { size } from '@/app/report/[slug]/opengraph-image';
import { generateMetadata } from '@/app/report/[slug]/page';
import { getDatabase, getLeadDatabase } from '@/lib/db/client';
import { leads, reports } from '@/lib/db/schema';
import { getCatalog } from '@/lib/catalog';
import { prepareLeadRequest } from '@/features/report/lead-request';
import { ENGINE_VERSION, optimizeWorkloads } from '@/lib/engine';
import type { WorkloadLine } from '@/lib/validation/contracts';

const jobs = vi.hoisted(() => [] as Array<() => Promise<void>>);
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: (job: () => Promise<void>) => jobs.push(job) }));
vi.mock('@/lib/db/client', () => ({ getDatabase: vi.fn(), getLeadDatabase: vi.fn() }));

const postgres = new PGlite();
const db = drizzle(postgres);
const slug = 'R'.repeat(22);
const email = 'recipient@example.com';
const input = {
  reportSlug: slug, email: ' Recipient@Example.COM ',
  company: ' External company ', role: ' Engineer ', spendBand: '50_to_999',
  intent: 'save_report', consent: true,
};
const workload = {
  id: 'abcdefab-cdef-4abc-8def-abcdefabcdef',
  providerId: 'openai', modelId: 'gpt-6.2-sol',
  monthlyRequests: 500_000, avgInputTokens: 4_000, avgOutputTokens: 800,
  taskType: 'classification_extraction', qualityRequirement: 'cheapest_that_works',
  repeatedPrefixShare: 0.5, batchEligibleShare: 0.3,
} satisfies WorkloadLine;
const optimized = optimizeWorkloads([workload]);
if (!optimized.ok) throw new Error('Could not price the fixture report.');
const reportResult = optimized.value.result;
const redis = vi.fn<typeof fetch>();
const sendEmail = vi.fn<typeof fetch>();
const providerId = '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794';
const nativeFetch = globalThis.fetch;

function submit(body: unknown = input) {
  return POST(new Request('https://request-origin.example/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'untrusted.example' },
    body: JSON.stringify(body),
  }));
}

function image(reportSlug = slug) {
  return ReportImage({ params: Promise.resolve({ slug: reportSlug }) });
}

async function deliverJobs() {
  await Promise.all(jobs.splice(0).map(job => job()));
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('X-Request-Id')).toMatch(/^[\da-f-]{36}$/);
  expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } });
}

beforeAll(async () => {
  for (const filename of ['0001_initial.sql', '0002_report_fingerprint.sql']) {
    const migration = await readFile(new URL('../../db/migrations/' + filename, import.meta.url), 'utf-8');
    await postgres.exec(migration);
  }
}, 15_000);

beforeEach(async () => {
  jobs.length = 0;
  await postgres.exec('TRUNCATE leads, reports');
  await db.insert(reports).values({
    publicSlug: slug,
    catalogVersion: getCatalog().version,
    engineVersion: ENGINE_VERSION,
    workloadSnapshot: [workload],
    resultSnapshot: reportResult,
  });
  vi.mocked(getDatabase).mockReturnValue(db);
  vi.mocked(getLeadDatabase).mockReturnValue(db);
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'private-test-token');
  vi.stubEnv('REPORT_RATE_LIMIT_SECRET', 'test-key-with-at-least-32-bytes-long');
  vi.stubEnv('REPORT_CLIENT_IP_HEADER', '');
  vi.stubEnv('APP_URL', 'https://tracktoken.example');
  vi.stubEnv('EMAIL_FROM', 'sender@example.com');
  vi.stubEnv('RESEND_API_KEY', 're_test_key');
  redis.mockReset().mockImplementation(async (_url, request) => {
    const key = JSON.parse(String(request?.body))[3];
    return Response.json({ result: key === 'email:resend:attempts' ? 1 : [1, 3_600_000] });
  });
  vi.stubGlobal('fetch', ((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === 'redis.example') return redis(input, init);
    if (url.href === 'https://api.resend.com/emails') return sendEmail(input, init);
    // Satori loads its bundled layout engine from an embedded WASM data URL.
    if (url.protocol === 'data:') return nativeFetch(input, init);
    throw new Error('Unexpected outbound request in lead and sharing tests.');
  }) satisfies typeof fetch);
  sendEmail.mockReset().mockImplementation(async () => Response.json({ id: providerId }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

afterAll(() => postgres.close());

describe('private lead capture and report delivery', () => {
  it('saves consent and normalized contact once across concurrent submissions and sends one email', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => submit()));
    expect(sendEmail).not.toHaveBeenCalled();
    for (const response of responses) {
      expect(response.status).toBe(202);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({ data: { status: 'received', reportPath: '/report/' + slug } });
    }
    const [saved] = await db.select().from(leads);
    expect(await db.select().from(leads)).toEqual([saved]);
    expect(saved).toMatchObject({
      email, company: 'External company', role: 'Engineer', spendBand: '50_to_999',
      consentAt: expect.any(Date), emailStatus: 'pending',
    });

    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [url, request] = sendEmail.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(request).toMatchObject({
      method: 'POST', redirect: 'error', cache: 'no-store',
      headers: { Authorization: 'Bearer re_test_key', 'Idempotency-Key': 'report-email/' + saved.id },
      signal: expect.any(AbortSignal),
    });
    const message = JSON.parse(String(request?.body));
    expect(message).toEqual({
      from: 'TrackToken <sender@example.com>', to: [email], subject: 'Your TrackToken report',
      text: expect.stringContaining('https://tracktoken.example/report/' + slug),
    });
    expect(message.text).not.toMatch(/untrusted\.example|request-origin\.example|External company/);
    expect(JSON.stringify(redis.mock.calls)).not.toContain(email);

    const replay = await submit({ ...input, email, company: 'Overwrite attempt' });
    expect(replay.status).toBe(202);
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [settled] = await db.select().from(leads);
    expect(settled).toMatchObject({
      id: saved.id, consentAt: saved.consentAt, company: saved.company,
      emailStatus: 'accepted', emailProviderId: providerId,
    });
  });

  it('stores call and price-alert interest separately without requesting mail', async () => {
    const responses = await Promise.all(['request_call', 'price_alert'].map(intent => submit({ ...input, intent })));
    expect(responses.map(response => response.status)).toEqual([202, 202]);
    expect(jobs).toHaveLength(0);
    expect((await db.select().from(leads)).map(lead => lead.intent).sort()).toEqual(['price_alert', 'request_call']);
  });

  it('accepts the dashboard contact payload and keeps submitted details out of the public report', async () => {
    const { payload } = prepareLeadRequest(slug, 'request_call', {
      email: ' Contact@Example.COM ', company: 'Private Co', role: 'FinOps Lead',
      spendBand: '50_to_999', consent: true,
    });
    if (!payload) throw new Error('Invalid lead fixture.');
    expect((await submit(payload)).status).toBe(202);
    expect((await db.select().from(leads))[0]).toMatchObject({
      email: 'contact@example.com', company: 'Private Co', role: 'FinOps Lead', intent: 'request_call',
    });
    const url = `https://tracktoken.example/api/reports/${slug}`;
    const response = await getSavedReport(new Request(url), { params: Promise.resolve({ slug }) });
    expect(response.status).toBe(200);
    const publicJson = await response.text();
    expect(publicJson).toContain(slug);
    expect(publicJson).not.toMatch(/contact@example\.com|Private Co|FinOps Lead|50_to_999|request_call|consentAt/);
  });

  it.each([
    { ...input, consent: false },
    { ...input, consent: undefined },
    { ...input, email: 'a@example.com\r\nBcc: b@example.com' },
    { ...input, emailStatus: 'accepted' },
  ])('rejects invalid or unconsented inputs before accessing the database', async invalid => {
    await expectError(await submit(invalid), 400, 'INVALID_LEAD');
    expect(getLeadDatabase).not.toHaveBeenCalled();
    expect(jobs).toHaveLength(0);
  });

  it('rejects missing reports and rate-limited requests without storing leads', async () => {
    await expectError(await submit({ ...input, reportSlug: 'M'.repeat(22) }), 404, 'REPORT_NOT_FOUND');
    redis.mockResolvedValueOnce(Response.json({ result: [6, 8_500] }));
    const denied = await submit();
    expect(denied.headers.get('Retry-After')).toBe('9');
    await expectError(denied, 429, 'LEAD_RATE_LIMITED');
    expect(await db.select().from(leads)).toHaveLength(0);
    expect(jobs).toHaveLength(0);
  });

  it.each([
    ['rejection', 403, 'validation_error', 'failed'],
    ['server error', 503, 'service_unavailable', 'unknown'],
    ['idempotency conflict', 409, 'concurrent_idempotent_requests', 'unknown'],
    ['malformed success', 200, 'unexpected', 'unknown'],
    ['unrecognized rate response', 429, 'unexpected', 'unknown'],
  ])('retains the lead on Resend %s and never resends on replay', async (_, httpStatus, name, status) => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sendEmail.mockResolvedValueOnce(Response.json({ name, message: 'Private provider detail for ' + email }, { status: httpStatus }));
    const initial = await submit();
    const acknowledgment = await initial.json();
    await deliverJobs();
    const [lead] = await db.select().from(leads);
    expect(lead).toMatchObject({ emailStatus: status, emailProviderId: null });
    const replay = await submit();
    expect(replay.status).toBe(initial.status);
    expect(await replay.json()).toEqual(acknowledgment);
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual([[{
      operation: 'lead.email', status, requestId: initial.headers.get('X-Request-Id'),
    }]]);
  });

  it.each(['TimeoutError', 'AbortError', 'TypeError'])('keeps a %s outcome unknown and reserves quota without replaying', async name => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new DOMException('Private provider detail', name));
    expect((await submit()).status).toBe(202);
    await deliverJobs();
    expect((await db.select().from(leads))[0].emailStatus).toBe('unknown');
    await submit();
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(redis.mock.calls.filter(([, request]) => JSON.parse(String(request?.body))[3] === 'email:resend:attempts')).toHaveLength(1);
  });

  it.each(['daily_quota_exceeded', 'monthly_quota_exceeded', 'rate_limit_exceeded'])(
    'keeps a documented Resend %s rejection pending and reuses the delivery key', async name => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      sendEmail.mockResolvedValueOnce(Response.json({ name }, { status: 429 }));
      const response = await submit();
      await deliverJobs();
      expect((await db.select().from(leads))[0].emailStatus).toBe('pending');
      const replay = await submit();
      expect(await replay.json()).toEqual(await response.json());
      await deliverJobs();
      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(sendEmail.mock.calls[1][1]?.headers).toEqual(sendEmail.mock.calls[0][1]?.headers);
      expect((await db.select().from(leads))[0].emailProviderId).toBe(providerId);
    },
  );

  it('keeps mail pending while credentials are absent or the recipient limit is reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await submit()).status).toBe(202);
    await deliverJobs();
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    await submit();
    redis.mockResolvedValueOnce(Response.json({ result: [4, 1_500] }));
    await deliverJobs();
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    await submit();
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect((await db.select().from(leads))[0].emailStatus).toBe('accepted');
  });

  it('preserves lead capture and defers delivery when the app quota denies a send or Redis fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await submit()).status).toBe(202);
    redis.mockResolvedValueOnce(Response.json({ result: [1, 3_600_000] }))
      .mockResolvedValueOnce(Response.json({ result: 0 }));
    await deliverJobs();
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    await submit();
    redis.mockResolvedValueOnce(Response.json({ result: [1, 3_600_000] }))
      .mockRejectedValueOnce(new Error('Redis unavailable'));
    await deliverJobs();
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    await submit();
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('preserves delivery IDs stored by earlier versions without sending again', async () => {
    await submit();
    jobs.length = 0;
    await db.update(leads).set({ emailStatus: 'accepted', emailProviderId: '<legacy@example.com>' });
    await submit();
    await deliverJobs();
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailProviderId).toBe('<legacy@example.com>');
  });

  it('sanitizes persistence failures and schedules no email when lead capture fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await postgres.exec('ALTER TABLE leads RENAME TO unavailable_leads');
    try {
      const response = await submit();
      await expectError(response, 503, 'LEAD_UNAVAILABLE');
      expect(log.mock.calls).toEqual([[{
        operation: 'lead', code: 'LEAD_UNAVAILABLE', requestId: response.headers.get('X-Request-Id'),
      }]]);
      expect(jobs).toHaveLength(0);
    } finally {
      await postgres.exec('ALTER TABLE unavailable_leads RENAME TO leads');
    }
  });

  it('keeps the sending claim after an accepted email whose status write failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockImplementationOnce(async () => {
      await postgres.exec('ALTER TABLE leads RENAME TO unavailable_leads');
      return Response.json({ id: providerId });
    });
    await submit();
    try {
      await deliverJobs();
    } finally {
      await postgres.exec('ALTER TABLE unavailable_leads RENAME TO leads');
    }
    expect((await db.select().from(leads))[0].emailStatus).toBe('sending');
    await submit();
    await deliverJobs();
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('captures and delivers with the documented lead role privileges', async () => {
    await postgres.exec(`
      CREATE ROLE tracktoken_leads;
      GRANT USAGE ON SCHEMA public TO tracktoken_leads;
      GRANT SELECT (id, public_slug) ON public.reports TO tracktoken_leads;
      GRANT SELECT, INSERT ON public.leads TO tracktoken_leads;
      GRANT UPDATE (email_status, email_provider_id, updated_at) ON public.leads TO tracktoken_leads;
      SET ROLE tracktoken_leads;
    `);
    try {
      expect((await submit()).status).toBe(202);
      await deliverJobs();
      expect((await db.select().from(leads))[0].emailStatus).toBe('accepted');
      await expect(postgres.query('SELECT result_snapshot FROM reports')).rejects.toThrow(/permission denied/);
    } finally {
      await postgres.exec('RESET ROLE');
    }
  });
});

describe('report sharing', () => {
  it('generates report-specific PNGs without reading private lead data', async () => {
    const response = await image();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const original = Buffer.from(await response.arrayBuffer());
    expect(original.subarray(1, 4).toString()).toBe('PNG');
    expect([original.readUInt32BE(16), original.readUInt32BE(20)]).toEqual([size.width, size.height]);
    const [report] = await db.select({ id: reports.id }).from(reports);
    await db.insert(leads).values({ reportId: report.id, email, company: 'Private company', intent: 'save_report' });
    const withLead = await image();
    expect(Buffer.from(await withLead.arrayBuffer()).equals(original)).toBe(true);
    expect(getLeadDatabase).not.toHaveBeenCalled();

    const anotherWorkload = { ...workload, monthlyRequests: workload.monthlyRequests * 2 };
    const another = optimizeWorkloads([anotherWorkload]);
    if (!another.ok) throw new Error('Could not price a second report.');
    const anotherSlug = 'S'.repeat(22);
    await db.insert(reports).values({
      publicSlug: anotherSlug,
      catalogVersion: getCatalog().version,
      engineVersion: ENGINE_VERSION,
      workloadSnapshot: [anotherWorkload],
      resultSnapshot: another.value.result,
    });
    const different = await image(anotherSlug);
    expect(different.status).toBe(200);
    expect(Buffer.from(await different.arrayBuffer()).equals(original)).toBe(false);
  }, 15_000);

  it('uses the configured origin for report metadata and returns 404 on invalid or unknown image slugs', async () => {
    expect(await generateMetadata({ params: Promise.resolve({ slug }) })).toMatchObject({
      metadataBase: new URL('https://tracktoken.example'),
      alternates: { canonical: '/report/' + slug },
      twitter: { card: 'summary_large_image', images: [{ url: `/report/${slug}/opengraph-image` }] },
      robots: { index: false, follow: false },
    });
    await expectError(await image('invalid'), 404, 'REPORT_NOT_FOUND');
    expect(getDatabase).not.toHaveBeenCalled();
    await expectError(await image('M'.repeat(22)), 404, 'REPORT_NOT_FOUND');
  });
});
