import { randomUUID } from 'node:crypto';
import { LuaFactory, type LuaEngine } from 'wasmoon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/intake/route';
import type { ExtractedLine } from '@/lib/ai/prompts';
import { INTAKE_MODEL, MAX_INTAKE_COST } from '@/lib/ai/provider';
import { getCatalog } from '@/lib/catalog';
import { CalculatorCatalog } from '@/features/calculator/catalog';
import { readIntakePreview } from '@/features/calculator/intake-request';
import { validateWorkload } from '@/features/calculator/validate-workload';
import { reserveIntakeBudget, settleIntakeBudget } from '@/lib/security/spending-budget';

vi.mock('server-only', () => ({}));

const dayStart = Date.UTC(2026, 11, 19) / 1_000;
const provider = vi.fn<typeof fetch>();
const redis = vi.fn<typeof fetch>();
let lua: LuaEngine;

const description = 'We use GPT-6.2 Sol to classify support tickets. We send 200k requests per month with 800 input tokens and 150 output tokens. 40% is batch eligible.';
const omitted = { value: null, quote: null };
const emptyLine = {
  providerId: omitted, modelId: omitted, monthlyRequests: omitted, avgInputTokens: omitted, avgOutputTokens: omitted,
  taskType: omitted, qualityRequirement: omitted, repeatedPrefixShare: omitted, batchEligibleShare: omitted,
} satisfies ExtractedLine;
const extracted = {
  ...emptyLine,
  modelId: { value: 'gpt-6.2-sol', quote: 'GPT-6.2 Sol' },
  monthlyRequests: { value: 200_000, quote: '200k requests per month' },
  avgInputTokens: { value: 800, quote: '800 input tokens' },
  avgOutputTokens: { value: 150, quote: '150 output tokens' },
  taskType: { value: 'classification_extraction', quote: 'classify support tickets' },
  batchEligibleShare: { value: 0.4, quote: '40% is batch eligible' },
} satisfies ExtractedLine;

function completion(text = JSON.stringify({ workloads: [extracted] }), overrides: Record<string, unknown> = {}) {
  return Response.json({
    model: INTAKE_MODEL,
    status: 'completed',
    usage: { total_input_tokens: 2_000, total_output_tokens: 400, total_thought_tokens: 100, total_tokens: 2_500 },
    steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }],
    ...overrides,
  });
}

function post(input: unknown = { description }, ip = '203.0.113.1') {
  return POST(new Request('http://localhost/api/intake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-client-ip': ip, 'x-request-id': 'untrusted' },
    body: JSON.stringify(input),
  }));
}

async function expectFallback(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get('X-Request-Id')).toMatch(/^[\da-f-]{36}$/);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ error: { code, message: expect.stringContaining('manually') } });
}

function ledger() {
  return lua.doStringSync("return hashes['ai:budget:v1']") as Record<string, number>;
}

// The HTTP stub runs the actual EVAL source against an in-memory Redis command fixture.
// Each synchronous Lua call sees and changes the same state before the next call runs.
beforeAll(async () => {
  lua = await new LuaFactory().createEngine();
  lua.doStringSync(`
    redis = {call = function(command, key, ...)
      local hash = hashes[key]
      local args = {...}
      if command == 'TIME' then return {tostring(now), '0'} end
      if command == 'INCR' then
        counters[key] = (counters[key] or 0) + 1
        return counters[key]
      end
      if command == 'PEXPIRE' then return 1 end
      if command == 'PTTL' then return 3600000 end
      if command == 'HMGET' then
        local values = {}
        for index, field in ipairs(args) do values[index] = hash and hash[field] or false end
        return values
      end
      if command == 'HGET' then return hash and hash[args[1]] or false end
      if command == 'HSET' then
        for index = 1, #args, 2 do hash[args[index]] = args[index + 1] end
        return 1
      end
      if command == 'HDEL' then hash[args[1]] = nil return 1 end
      error('Unexpected command: ' .. command)
    end}
  `);
});

beforeEach(() => {
  lua.global.set('now', dayStart);
  lua.doStringSync("hashes = {['ai:budget:v1'] = {day = 0, spent = 0, pending = 0}}; counters = {}");
  vi.stubEnv('GEMINI_API_KEY', 'private-test-key');
  vi.stubEnv('AI_INTAKE_MODEL', INTAKE_MODEL);
  vi.stubEnv('AI_DAILY_BUDGET_USD', '5');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'private-redis-token');
  vi.stubEnv('REPORT_RATE_LIMIT_SECRET', 'test-key-with-at-least-32-bytes-long');
  vi.stubEnv('REPORT_CLIENT_IP_HEADER', 'x-test-client-ip');
  provider.mockReset().mockImplementation(async () => completion());
  redis.mockReset().mockImplementation(async (_url, request) => {
    const [command, script, keys, key, ...args] = JSON.parse(String(request?.body)) as string[];
    expect([command, keys]).toEqual(['EVAL', '1']);
    lua.global.set('source', script);
    lua.global.set('KEYS', [key]);
    lua.global.set('ARGV', args);
    return Response.json({ result: lua.doStringSync('return assert(load(source))()') });
  });
  vi.stubGlobal('fetch', (url: string | URL, request: RequestInit) =>
    new URL(url).hostname === 'redis.example' ? redis(url, request) : provider(url, request));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(() => lua?.global.close());

describe('POST /api/intake', () => {
  it('hands the real route response to the calculator without authorizing a report', async () => {
    const response = await post();
    expect(response.status).toBe(200);
    const catalog = CalculatorCatalog.parse(getCatalog());
    const preview = readIntakePreview(await response.json(), catalog);
    if (preview.kind !== 'preview') throw new Error(preview.message);
    const [workload] = preview.preview.workloads;
    expect(workload).toMatchObject({
      monthlyRequests: '200000', batchEligiblePercent: '40', qualityRequirement: '', repeatedPrefixPercent: '',
      origins: { providerId: 'inferred', taskType: 'inferred', qualityRequirement: 'unknown' },
    });
    expect(validateWorkload(workload, catalog)).toMatchObject({ inferencePending: true, line: undefined });
    expect(JSON.stringify(preview)).not.toContain(description);
  });

  it('returns editable grounded values with provenance and accounts for thinking tokens', async () => {
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Request-Id')).toMatch(/^[\da-f-]{36}$/);
    expect(await response.json()).toEqual({ data: {
      catalogVersion: getCatalog().version,
      workloads: [{
        id: expect.stringMatching(/^[\da-f-]{36}$/),
        providerId: { value: 'openai', origin: 'inferred', reason: expect.any(String) },
        taskType: { value: 'classification_extraction', origin: 'inferred', reason: expect.any(String) },
        modelId: { value: 'gpt-6.2-sol', origin: 'explicit' },
        monthlyRequests: { value: 200_000, origin: 'explicit' },
        avgInputTokens: { value: 800, origin: 'explicit' },
        avgOutputTokens: { value: 150, origin: 'explicit' },
        batchEligibleShare: { value: 0.4, origin: 'explicit' },
        qualityRequirement: { value: null, origin: 'unknown' },
        repeatedPrefixShare: { value: null, origin: 'unknown' },
      }],
    } });
    expect(ledger()).toMatchObject({ spent: 1_850_000, pending: 0 });
    const [url, init] = provider.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(init).toMatchObject({ redirect: 'error', headers: { 'x-goog-api-key': 'private-test-key' } });
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: INTAKE_MODEL,
      input: description,
      store: false,
      cache_control: 'off',
      generation_config: { max_output_tokens: 4096, tool_choice: 'none' },
      response_format: { mime_type: 'application/json', schema: { type: 'object' } },
    });
    expect(body).not.toHaveProperty('tools');
    expect(body.system_instruction).not.toContain('UsdPerMillion');
    expect(JSON.stringify(redis.mock.calls)).not.toContain(description);
  });

  it('keeps unprovided, fabricated and unsupported details unknown', async () => {
    const text = 'We use magic-llm and gpt-6.2-sol-beta. We send 50 requests per day with 1800 input tokens. Contact private@example.com.';
    provider.mockResolvedValueOnce(completion(JSON.stringify({ workloads: [{
      ...emptyLine,
      modelId: { value: 'magic-llm', quote: 'magic-llm' },
      monthlyRequests: { value: 1_500, quote: '50 requests per day' },
      avgInputTokens: { value: 999, quote: '999 input tokens' },
    }, {
      ...emptyLine,
      modelId: { value: 'gpt-6.2-sol', quote: 'gpt-6.2-sol' },
      avgInputTokens: { value: 800, quote: '800 input tokens' },
    }] })));
    const response = await post({ description: text });
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.workloads).toHaveLength(2);
    expect(data.workloads[0].id).not.toBe(data.workloads[1].id);
    for (const { id, ...fields } of data.workloads) {
      expect(id).toMatch(/^[\da-f-]{36}$/);
      expect(fields).toEqual(Object.fromEntries(Object.keys(emptyLine).map(field => [field, { value: null, origin: 'unknown' }])));
    }
  });

  it.each([
    '{bad',
    '{"workloads":[{}]}',
    JSON.stringify({ workloads: [{ ...extracted, monthlySavingsUsd: '9999' }] }),
  ])('rejects malformed or extra model fields after settling measured usage', async text => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    provider.mockResolvedValueOnce(completion(text));
    await expectFallback(await post(), 503, 'INTAKE_INVALID_DRAFT');
    expect(ledger()).toMatchObject({ spent: 1_850_000, pending: 0 });
  });

  it('rejects invalid requests and an unverified configured model without reserving spend', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expectFallback(await post({ description: ' ' }), 400, 'INVALID_INTAKE');
    await expectFallback(await post({ description: 'x'.repeat(4001) }), 400, 'INVALID_INTAKE');
    vi.stubEnv('AI_INTAKE_MODEL', 'gemini-flash-lite-latest');
    await expectFallback(await post(), 503, 'INTAKE_UNAVAILABLE');
    expect(provider).not.toHaveBeenCalled();
    expect(ledger()).toMatchObject({ spent: 0, pending: 0 });
  });

  it('rate limits intake independently of the global spending ledger', async () => {
    for (let attempt = 0; attempt < 5; attempt++) expect((await post()).status).toBe(200);
    const denied = await post();
    expect(denied.headers.get('Retry-After')).toBe('3600');
    await expectFallback(denied, 429, 'INTAKE_RATE_LIMITED');
    expect(provider).toHaveBeenCalledTimes(5);
  });

  it('retains ambiguous provider failures and redacts the logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    provider.mockRejectedValueOnce(new Error('private@example.com private-test-key'));
    const response = await post();
    await expectFallback(response, 503, 'INTAKE_UNAVAILABLE');
    expect(provider).toHaveBeenCalledTimes(1);
    expect(ledger()).toMatchObject({ spent: 0, pending: MAX_INTAKE_COST });
    expect(log.mock.calls).toEqual([[{
      operation: 'intake', code: 'INTAKE_UNAVAILABLE', requestId: response.headers.get('X-Request-Id'),
    }]]);
  });

  it('returns a timeout fallback and keeps the entire reservation', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms =>
      ms === 10_000 ? AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')) : timeout(ms));
    provider.mockImplementationOnce(async (_url, request) => {
      request?.signal?.throwIfAborted();
      throw new Error('Expected a deadline');
    });
    await expectFallback(await post(), 504, 'INTAKE_TIMEOUT');
    expect(ledger()).toMatchObject({ spent: 0, pending: MAX_INTAKE_COST });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('keeps inconsistent response usage charged and pauses intake on unpriced usage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    provider.mockResolvedValueOnce(completion(undefined, { usage: { total_tokens: 10 } }));
    await expectFallback(await post(), 503, 'INTAKE_INVALID_DRAFT');
    provider.mockResolvedValueOnce(completion(undefined, { model: 'different-model' }));
    await expectFallback(await post(), 503, 'INTAKE_BUDGET_UNAVAILABLE');
    await expectFallback(await post(), 503, 'INTAKE_BUDGET_UNAVAILABLE');
    expect(ledger()).toMatchObject({ spent: 0, pending: 2 * MAX_INTAKE_COST, blocked: 1 });
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('fails closed when Redis fails, accounting state is absent or the cap exceeds $5', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    redis.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expectFallback(await post(), 503, 'INTAKE_RATE_LIMIT_UNAVAILABLE');
    lua.doStringSync("hashes['ai:budget:v1'] = nil");
    await expectFallback(await post(), 503, 'INTAKE_BUDGET_UNAVAILABLE');
    vi.stubEnv('AI_DAILY_BUDGET_USD', '5.000000001');
    await expectFallback(await post(), 503, 'INTAKE_BUDGET_UNAVAILABLE');
    expect(provider).not.toHaveBeenCalled();
  });

  it('preserves the reservation when the settlement write fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    provider.mockImplementationOnce(async () => {
      redis.mockRejectedValueOnce(new Error('Redis unavailable during settlement'));
      return completion();
    });
    await expectFallback(await post(), 503, 'INTAKE_BUDGET_UNAVAILABLE');
    expect(ledger()).toMatchObject({ spent: 0, pending: MAX_INTAKE_COST });
  });

  it('admits concurrent calls only while their full reservations fit within $5', async () => {
    const release = Promise.withResolvers<void>();
    provider.mockImplementation(async () => { await release.promise; return completion(); });
    expect(MAX_INTAKE_COST).toBe(324_812_800);
    const expectedAdmissions = Math.floor(5_000_000_000 / MAX_INTAKE_COST);
    const requests = Array.from({ length: 24 }, (_, index) => post({ description }, '203.0.113.' + (index + 1)));
    try {
      await vi.waitFor(() => expect(redis).toHaveBeenCalledTimes(requests.length * 2));
      expect(provider).toHaveBeenCalledTimes(expectedAdmissions);
      expect(ledger().pending).toBe(MAX_INTAKE_COST * expectedAdmissions);
    } finally {
      release.resolve();
    }
    const responses = await Promise.all(requests);
    expect(responses.filter(response => response.status === 200)).toHaveLength(expectedAdmissions);
    const denials = responses.filter(response => response.status === 429);
    expect(denials).toHaveLength(requests.length - expectedAdmissions);
    await expectFallback(denials[0], 429, 'INTAKE_BUDGET_EXHAUSTED');
    expect(ledger()).toMatchObject({ spent: 1_850_000 * expectedAdmissions, pending: 0 });
  });
});

describe('UTC spending ledger', () => {
  it('carries unresolved amounts through midnight and settles a reservation once', async () => {
    const resolved = randomUUID();
    const pending = randomUUID();
    await reserveIntakeBudget(resolved, 2_000_000_000);
    await settleIntakeBudget(resolved, 1_000_000_000);
    await reserveIntakeBudget(pending, 3_000_000_000);

    lua.global.set('now', dayStart + 86_400);
    const next = randomUUID();
    await expect(reserveIntakeBudget(next, 3_000_000_000)).rejects.toMatchObject({ code: 'INTAKE_BUDGET_EXHAUSTED' });
    await settleIntakeBudget(pending, 200_000_000);
    await expect(settleIntakeBudget(pending, 200_000_000)).rejects.toMatchObject({ code: 'INTAKE_BUDGET_UNAVAILABLE' });
    await reserveIntakeBudget(next, 3_000_000_000);
    expect(ledger()).toMatchObject({ spent: 200_000_000, pending: 3_000_000_000 });
  });
});
