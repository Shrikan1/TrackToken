import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/reports/route';
import { GET } from '@/app/api/reports/[slug]/route';
import { getCatalog } from '@/lib/catalog';
import { getDatabase } from '@/lib/db/client';
import { reports } from '@/lib/db/schema';
import { ENGINE_VERSION, optimizeWorkloads } from '@/lib/engine';
import { PublicReport, type CreateReportRequest } from '@/lib/validation/contracts';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db/client', () => ({ getDatabase: vi.fn() }));

const postgres = new PGlite();
const db = drizzle(postgres);
const catalogVersion = getCatalog().version;
const payload = {
  catalogVersion,
  publicDisclosureAccepted: true,
  workloads: [{
    id: 'abcdefab-cdef-4abc-8def-abcdefabcdef',
    providerId: 'openai',
    modelId: 'gpt-6.2-sol',
    monthlyRequests: 500_000,
    avgInputTokens: 4_000,
    avgOutputTokens: 800,
    taskType: 'classification_extraction',
    qualityRequirement: 'cheapest_that_works',
    repeatedPrefixShare: 0.5,
    batchEligibleShare: 0.3,
  }],
} satisfies CreateReportRequest;
const optimization = optimizeWorkloads(payload.workloads);
if (!optimization.ok) throw new Error('Invalid integration workload fixture.');
const expectedResult = optimization.value.result;

const endpoint = 'http://localhost/api/reports';
const redis = vi.fn<typeof fetch>();

function post(body: unknown = payload, headers?: Record<string, string>) {
  return POST(new Request(endpoint, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  }));
}

function get(slug: string) {
  return GET(new Request(`${endpoint}/${encodeURIComponent(slug)}`), { params: Promise.resolve({ slug }) });
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('X-Request-Id')).toMatch(/^[\da-f-]{36}$/);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } });
}

beforeAll(async () => {
  for (const filename of ['0001_initial.sql', '0002_report_fingerprint.sql']) {
    const migration = await readFile(new URL(`../../db/migrations/${filename}`, import.meta.url), 'utf-8');
    await postgres.exec(migration);
  }
}, 15_000);

beforeEach(async () => {
  await postgres.exec('TRUNCATE leads, reports');
  vi.mocked(getDatabase).mockReturnValue(db);
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'private-test-token');
  vi.stubEnv('REPORT_RATE_LIMIT_SECRET', 'test-key-with-at-least-32-bytes-long');
  vi.stubEnv('REPORT_CLIENT_IP_HEADER', '');
  redis.mockReset().mockImplementation(async () => Response.json({ result: [1, 60_000] }));
  vi.stubGlobal('fetch', redis);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

afterAll(() => postgres.close());

describe('report routes with PostgreSQL migrations', () => {
  it('returns a random public slug and reads the exact server-computed snapshot', async () => {
    const response = await post(payload, { 'X-Request-Id': 'client-supplied-id' });
    expect(response.status).toBe(201);
    expect(response.headers.get('X-Request-Id')).toMatch(/^[\da-f-]{36}$/);
    const { data: { slug } } = await response.json();
    expect(slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(Buffer.from(slug, 'base64url')).toHaveLength(16);

    const [saved] = await db.select().from(reports);
    expect(saved.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const read = await get(slug);
    expect(read.status).toBe(200);
    expect(read.headers.get('X-Request-Id')).not.toBe(response.headers.get('X-Request-Id'));
    expect(read.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(read.headers.get('Cache-Control')).toBe('no-store');
    expect(await read.json()).toEqual({ data: {
      slug, catalogVersion, engineVersion: ENGINE_VERSION, schemaVersion: 1,
      createdAt: saved.createdAt.toISOString(), workloads: payload.workloads, result: expectedResult,
    } });
  });

  it('converges concurrent and later replays on one immutable row', async () => {
    const reordered = Object.fromEntries(Object.entries(payload.workloads[0]).reverse());
    const requests = Array.from({ length: 8 }, () => post({
      ...payload,
      workloads: [{ ...reordered, id: payload.workloads[0].id.toUpperCase() }],
    }));
    const responses = await Promise.all([post(), ...requests]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 201]);
    const [saved] = await db.select().from(reports);
    for (const response of responses) {
      expect(await response.json()).toEqual({ data: { slug: saved.publicSlug } });
    }
    const replay = await post();
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ data: { slug: saved.publicSlug } });
    expect(await db.select().from(reports)).toEqual([saved]);

    const different = await post({ ...payload, workloads: [{ ...payload.workloads[0], monthlyRequests: 1 }] });
    expect(different.status).toBe(201);
    expect((await different.json()).data.slug).not.toBe(saved.publicSlug);
  });

  it.each([
    ['missing disclosure', { ...payload, publicDisclosureAccepted: false }, 400, 'INVALID_REQUEST'],
    ['client-supplied savings', { ...payload, monthlySavingsUsd: '99999.99' }, 400, 'INVALID_REQUEST'],
    ['client-supplied prices', { ...payload, workloads: [{ ...payload.workloads[0], inputPrice: 0 }] }, 400, 'INVALID_REQUEST'],
    ['private text', { ...payload, workloads: [{ ...payload.workloads[0], email: 'private@example.com' }] }, 400, 'INVALID_REQUEST'],
    ['invalid volume', { ...payload, workloads: [{ ...payload.workloads[0], monthlyRequests: 1_000_000_001 }] }, 400, 'INVALID_REQUEST'],
    ['duplicate UUID', { ...payload, workloads: [...payload.workloads, { ...payload.workloads[0], id: payload.workloads[0].id.toUpperCase() }] }, 400, 'INVALID_REQUEST'],
    ['unknown provider and model pair', { ...payload, workloads: [{ ...payload.workloads[0], providerId: 'google' }] }, 400, 'INVALID_WORKLOAD'],
    ['unsupported context', { ...payload, workloads: [{ ...payload.workloads[0], avgInputTokens: 10_000_000 }] }, 400, 'INVALID_WORKLOAD'],
    ['stale catalog', { ...payload, catalogVersion: 'previous' }, 409, 'STALE_CATALOG'],
  ])('rejects %s before storage', async (_, invalid, status, code) => {
    await expectError(await post(invalid), status, code);
    expect(getDatabase).not.toHaveBeenCalled();
    expect(await db.select().from(reports)).toEqual([]);
  });

  it('bounds streamed bytes and rejects invalid JSON, media types and encodings', async () => {
    const rawPost = (body: BodyInit, headers: HeadersInit, duplex?: 'half') => (
      POST(new Request(endpoint, { method: 'POST', body, headers, ...(duplex && { duplex }) }))
    );
    const jsonHeaders = { 'Content-Type': 'application/json' };
    await expectError(await rawPost('{', jsonHeaders), 400, 'INVALID_REQUEST');
    await expectError(await rawPost(new Uint8Array([0xff]), jsonHeaders), 400, 'INVALID_REQUEST');
    await expectError(await rawPost('{}', {}), 415, 'UNSUPPORTED_MEDIA_TYPE');
    await expectError(await rawPost('{}', { ...jsonHeaders, 'Content-Encoding': 'gzip' }), 415, 'UNSUPPORTED_MEDIA_TYPE');
    await expectError(await rawPost('{}', { ...jsonHeaders, 'Content-Length': '16385' }), 413, 'PAYLOAD_TOO_LARGE');

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(16_384));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    await expectError(await rawPost(stream, jsonHeaders, 'half'), 413, 'PAYLOAD_TOO_LARGE');
    expect(getDatabase).not.toHaveBeenCalled();
  });

  it('returns 404 for malformed or unknown public slugs', async () => {
    await expectError(await get("';--"), 404, 'REPORT_NOT_FOUND');
    expect(getDatabase).not.toHaveBeenCalled();
    await expectError(await get('A'.repeat(22)), 404, 'REPORT_NOT_FOUND');
  });

  it('reads older catalog and engine versions without recalculating or accessing leads', async () => {
    const slug = 'A'.repeat(22);
    const legacyResult = {
      ...expectedResult,
      assumptions: [{ code: 'ARCHIVED', description: 'This is the original estimate.' }],
    };
    const [legacy] = await db.insert(reports).values({
      publicSlug: slug,
      catalogVersion: 'legacy-catalog',
      engineVersion: 'legacy-engine',
      workloadSnapshot: payload.workloads,
      resultSnapshot: legacyResult,
    }).returning({ id: reports.id });
    await postgres.query('INSERT INTO leads (report_id, email, intent) VALUES ($1, $2, $3)',
      [legacy.id, 'private@example.com', 'save_report']);

    const response = await get(slug);
    expect(response.status).toBe(200);
    const json = await response.json();
    const report = PublicReport.parse(json.data);
    expect(report.catalogVersion).toBe('legacy-catalog');
    expect(report.engineVersion).toBe('legacy-engine');
    expect(report.result).toEqual(legacyResult);
    expect(JSON.stringify(json)).not.toContain('private@example.com');
    expect(JSON.stringify(json)).not.toContain(legacy.id);
  });

  it('fails closed when an unexpected private field appears in a stored snapshot', async () => {
    const response = await post();
    const { data: { slug } } = await response.json();
    const unsafe = { ...expectedResult, lines: [{ ...expectedResult.lines[0], rawIntake: 'private@example.com' }] };
    await db.update(reports).set({ resultSnapshot: unsafe }).where(eq(reports.publicSlug, slug));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const read = await get(slug);
    await expectError(read, 503, 'REPORT_UNAVAILABLE');
    expect(log.mock.calls).toEqual([[{
      operation: 'read', code: 'REPORT_UNAVAILABLE', requestId: read.headers.get('X-Request-Id'),
    }]]);
  });

  it('redacts PostgreSQL query failures for both routes and leaves creation retryable', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await postgres.exec('ALTER TABLE reports RENAME TO reports_unavailable');
    try {
      await expectError(await post(), 503, 'REPORT_UNAVAILABLE');
      await expectError(await get('A'.repeat(22)), 503, 'REPORT_UNAVAILABLE');
      expect(log.mock.calls).toEqual([
        [{ operation: 'create', code: 'REPORT_UNAVAILABLE', requestId: expect.any(String) }],
        [{ operation: 'read', code: 'REPORT_UNAVAILABLE', requestId: expect.any(String) }],
      ]);
    } finally {
      await postgres.exec('ALTER TABLE reports_unavailable RENAME TO reports');
    }
    expect(await db.select().from(reports)).toEqual([]);
    expect((await post()).status).toBe(201);
  });

  it('returns retry guidance at the rate limit and hashes the trusted client address', async () => {
    vi.stubEnv('REPORT_CLIENT_IP_HEADER', 'x-trusted-client-ip');
    redis.mockResolvedValueOnce(Response.json({ result: [21, 1_200] }));
    const response = await post(payload, { 'x-trusted-client-ip': '203.0.113.15', 'x-forwarded-for': '198.51.100.1' });
    expect(response.headers.get('Retry-After')).toBe('2');
    await expectError(response, 429, 'RATE_LIMITED');
    const command = JSON.parse(String(redis.mock.calls[0][1]?.body));
    expect(command[3]).toMatch(/^rl:report:[0-9a-f]{64}$/);
    expect(JSON.stringify(command)).not.toContain('203.0.113.15');
    expect(JSON.stringify(command)).not.toContain('198.51.100.1');
    expect(getDatabase).not.toHaveBeenCalled();
  });

  it('fails closed if Redis or the configured client address is unavailable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    redis.mockRejectedValueOnce(new Error('private-test-token'));
    await expectError(await post(), 503, 'RATE_LIMIT_UNAVAILABLE');
    vi.stubEnv('REPORT_CLIENT_IP_HEADER', 'x-trusted-client-ip');
    await expectError(await post(payload, { 'x-forwarded-for': '198.51.100.1' }), 503, 'RATE_LIMIT_UNAVAILABLE');
    expect(redis).toHaveBeenCalledTimes(1);
    expect(getDatabase).not.toHaveBeenCalled();
  });

  it('creates, replays, and reads snapshots with the documented report role privileges', async () => {
    await postgres.exec(`
      CREATE ROLE tracktoken_reports;
      GRANT USAGE ON SCHEMA public TO tracktoken_reports;
      GRANT SELECT, INSERT ON public.reports TO tracktoken_reports;
      SET ROLE tracktoken_reports;
    `);
    try {
      const created = await post();
      expect(created.status).toBe(201);
      const { data: { slug } } = await created.json();
      const replay = await post();
      expect(replay.status).toBe(200);
      expect(await replay.json()).toEqual({ data: { slug } });
      expect((await get(slug)).status).toBe(200);
      await expect(postgres.query('SELECT email FROM leads WHERE false')).rejects.toThrow(/permission denied/);
      await expect(postgres.query('UPDATE reports SET created_at = now() WHERE false')).rejects.toThrow(/permission denied/);
    } finally {
      await postgres.exec('RESET ROLE');
    }
  });
});
