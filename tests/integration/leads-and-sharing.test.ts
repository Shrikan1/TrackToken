import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { SendMailOptions } from 'nodemailer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/leads/route';
import ReportImage, { size } from '@/app/report/[slug]/opengraph-image';
import { generateMetadata } from '@/app/report/[slug]/page';
import { getDatabase, getLeadDatabase } from '@/lib/db/client';
import { leads, reports } from '@/lib/db/schema';
import { getCatalog } from '@/lib/catalog';
import { ENGINE_VERSION, optimizeWorkloads } from '@/lib/engine';
import type { WorkloadLine } from '@/lib/validation/contracts';

const { jobs, sendMail, createTransport } = vi.hoisted(() => {
  const jobs: Array<() => Promise<void>> = [];
  const sendMail = vi.fn<(message: SendMailOptions) => Promise<{
    accepted: string[];
    rejected: string[];
    messageId: string;
  }>>();
  return { jobs, sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({ after: (job: () => Promise<void>) => jobs.push(job) }));
vi.mock('nodemailer', () => ({ default: { createTransport } }));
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
  vi.stubEnv('GMAIL_SMTP_USER', 'sender@example.com');
  vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', 'abcd efgh ijkl mnop');
  redis.mockReset().mockImplementation(async () => Response.json({ result: [1, 3_600_000] }));
  vi.stubGlobal('fetch', ((input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === 'redis.example') return redis(input, init);
    // Satori loads its bundled layout engine from an embedded WASM data URL.
    if (url.protocol === 'data:') return nativeFetch(input, init);
    throw new Error('Unexpected outbound request in lead and sharing tests.');
  }) satisfies typeof fetch);
  sendMail.mockReset().mockResolvedValue({ accepted: [email], rejected: [], messageId: '<test@example.com>' });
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
    expect(sendMail).not.toHaveBeenCalled();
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
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: 'smtp.gmail.com', port: 465, secure: true, tls: { rejectUnauthorized: true },
      auth: { user: 'sender@example.com', pass: 'abcdefghijklmnop' },
      disableUrlAccess: true, disableFileAccess: true,
    }));
    const [message] = sendMail.mock.calls[0];
    expect(message).toMatchObject({
      to: { name: '', address: email },
      from: { name: 'TrackToken', address: 'sender@example.com' },
      text: expect.stringContaining('https://tracktoken.example/report/' + slug),
      signal: expect.any(AbortSignal),
    });
    expect(message.text).not.toMatch(/untrusted\.example|request-origin\.example|External company/);
    expect(JSON.stringify(redis.mock.calls)).not.toContain(email);

    const replay = await submit({ ...input, email, company: 'Overwrite attempt' });
    expect(replay.status).toBe(202);
    await deliverJobs();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const [settled] = await db.select().from(leads);
    expect(settled).toMatchObject({
      id: saved.id, consentAt: saved.consentAt, company: saved.company,
      emailStatus: 'accepted', emailProviderId: '<test@example.com>',
    });
  });

  it('stores call and price-alert interest separately without requesting mail', async () => {
    const responses = await Promise.all(['request_call', 'price_alert'].map(intent => submit({ ...input, intent })));
    expect(responses.map(response => response.status)).toEqual([202, 202]);
    expect(jobs).toHaveLength(0);
    expect((await db.select().from(leads)).map(lead => lead.intent).sort()).toEqual(['price_alert', 'request_call']);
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
    ['rejection', { code: 'EENVELOPE', responseCode: 550 }, 'failed'],
    ['timeout', { code: 'EABORT' }, 'unknown'],
    ['lost connection', { code: 'ECONNECTION' }, 'unknown'],
  ])('retains the lead on SMTP %s and never resends on replay', async (_, failure, status) => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    sendMail.mockRejectedValueOnce(Object.assign(new Error('secret SMTP details for ' + email), failure));
    const initial = await submit();
    const acknowledgment = await initial.json();
    await deliverJobs();
    const [lead] = await db.select().from(leads);
    expect(lead).toMatchObject({ emailStatus: status, emailProviderId: null });
    const replay = await submit();
    expect(replay.status).toBe(initial.status);
    expect(await replay.json()).toEqual(acknowledgment);
    await deliverJobs();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual([[{
      operation: 'lead.email', status, requestId: initial.headers.get('X-Request-Id'),
    }]]);
  });

  it('keeps mail pending while credentials are absent or the recipient limit is reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', '');
    expect((await submit()).status).toBe(202);
    await deliverJobs();
    expect(sendMail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', 'abcdefghijklmnop');
    await submit();
    redis.mockResolvedValueOnce(Response.json({ result: [4, 1_500] }));
    await deliverJobs();
    expect(sendMail).not.toHaveBeenCalled();
    expect((await db.select().from(leads))[0].emailStatus).toBe('pending');

    await submit();
    await deliverJobs();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect((await db.select().from(leads))[0].emailStatus).toBe('accepted');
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
    sendMail.mockImplementationOnce(async () => {
      await postgres.exec('ALTER TABLE leads RENAME TO unavailable_leads');
      return { accepted: [email], rejected: [], messageId: '<test@example.com>' };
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
    expect(sendMail).toHaveBeenCalledTimes(1);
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
      twitter: { card: 'summary_large_image' },
      robots: { index: false, follow: false },
    });
    await expectError(await image('invalid'), 404, 'REPORT_NOT_FOUND');
    expect(getDatabase).not.toHaveBeenCalled();
    await expectError(await image('M'.repeat(22)), 404, 'REPORT_NOT_FOUND');
  });
});
