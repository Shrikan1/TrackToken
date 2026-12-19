import { randomUUID } from 'node:crypto';
import { LuaFactory, type LuaEngine } from 'wasmoon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { reserveEmailQuota } from '@/lib/security/email-quota';

vi.mock('server-only', () => ({}));

const dayMs = 86_400_000;
const midnight = Date.UTC(2026, 11, 19);
const noon = midnight + dayMs / 2;
let lua: LuaEngine;

function reserveAttempts(count: number) {
  return Promise.all(Array.from({ length: count }, () => reserveEmailQuota(randomUUID())));
}

beforeAll(async () => {
  lua = await new LuaFactory().createEngine();
  // Execute the production Lua script against the Redis commands used by the quota.
  lua.doStringSync(`
    local function bound(value)
      if value == '-inf' then return -math.huge end
      if value == '+inf' then return math.huge end
      return tonumber(value)
    end

    redis = {call = function(command, key, minimum, maximum, member)
      if command == 'TIME' then
        return {tostring(math.floor(now / 1000)), tostring(now % 1000 * 1000)}
      end
      assert(key == 'email:resend:attempts', 'Unexpected quota key')
      if command == 'ZADD' then
        assert(minimum == 'NX', 'Expected NX when reserving a quota slot')
        if attempts[member] then return 0 end
        attempts[member] = maximum
        return 1
      end
      local count = 0
      for id, score in pairs(attempts) do
        if command == 'ZCARD' or (score >= bound(minimum) and score <= bound(maximum)) then
          count = count + 1
          if command == 'ZREMRANGEBYSCORE' then attempts[id] = nil end
        end
      end
      return count
    end}
  `);
});

beforeEach(() => {
  lua.global.set('now', noon);
  lua.doStringSync('attempts = {}');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token');
  vi.stubGlobal('fetch', (async (_url, request) => {
    const [command, script, keyCount, key, ...args] = JSON.parse(String(request?.body)) as string[];
    expect([command, keyCount]).toEqual(['EVAL', '1']);
    lua.global.set('script', script);
    lua.global.set('KEYS', [key]);
    lua.global.set('ARGV', args);
    return Response.json({ result: lua.doStringSync('return assert(load(script))()') });
  }) satisfies typeof fetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(() => lua?.global.close());

describe('shared Resend quota', () => {
  it('atomically allows only ten attempts within a rolling second', async () => {
    const attempts = await reserveAttempts(20);
    expect(attempts.filter(Boolean)).toHaveLength(10);
    lua.global.set('now', noon + 1_001);
    expect(await reserveEmailQuota(randomUUID())).toBe(true);
  });

  it('allows only one concurrent attempt at 99 daily reservations and opens the next UTC day', async () => {
    lua.doStringSync('for i = 1, 99 do attempts["today-" .. i] = now - 10000 end');
    expect((await reserveAttempts(15)).filter(Boolean)).toHaveLength(1);
    expect(await reserveEmailQuota(randomUUID())).toBe(false);
    lua.global.set('now', midnight + dayMs);
    expect(await reserveEmailQuota(randomUUID())).toBe(true);
  });

  it('enforces the 3,000-attempt cap until prior reservations age out of the 31-day window', async () => {
    lua.global.set('dayMs', dayMs);
    lua.doStringSync(`
      for day = 1, 30 do
        local count = day == 1 and 99 or 100
        for i = 1, count do attempts[day .. ':' .. i] = now - day * dayMs end
      end
    `);
    expect((await reserveAttempts(15)).filter(Boolean)).toHaveLength(1);
    expect(await reserveEmailQuota(randomUUID())).toBe(false);
    lua.global.set('now', noon + dayMs + 1);
    expect(await reserveEmailQuota(randomUUID())).toBe(true);
  });
});
