import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { LuaFactory } from 'wasmoon';

const database = new PGlite();
const ready = (async () => {
  for (const migration of ['0001_initial.sql', '0002_report_fingerprint.sql']) {
    await database.exec(await readFile(new URL(`../../db/migrations/${migration}`, import.meta.url), 'utf8'));
  }
})();

export async function queryDatabase(query, params) {
  await ready;
  const result = await database.query(query, params, { rowMode: 'array' });
  const rows = result.rows.map(row => row.map((value, index) => {
    const type = result.fields[index].dataTypeID;
    if (value === null) return null;
    if (type === 114 || type === 3802) return JSON.stringify(value);
    return value instanceof Date ? value.toISOString() : String(value);
  }));
  return Response.json({ fields: result.fields, rows });
}

const redis = new LuaFactory().createEngine().then(lua => {
  lua.doStringSync(`
    hashes = {['ai:budget:v1'] = {day = 0, spent = 0, pending = 0}}
    counters = {}
    attempts = {}
    redis = {call = function(command, key, ...)
      local args = {...}
      local hash = hashes[key]
      if command == 'TIME' then return {tostring(now), '0'} end
      if command == 'INCR' then
        counters[key] = (counters[key] or 0) + 1
        return counters[key]
      end
      if command == 'PEXPIRE' then return 1 end
      if command == 'PTTL' then return 60000 end
      if command == 'HMGET' then
        local values = {}
        for index, field in ipairs(args) do values[index] = hash and hash[field] or false end
        return values
      end
      if command == 'HGET' then return hash and hash[args[1]] or false end
      if command == 'HSET' then
        hash = hash or {}
        hashes[key] = hash
        for index = 1, #args, 2 do hash[args[index]] = args[index + 1] end
        return 1
      end
      if command == 'HDEL' then hash[args[1]] = nil return 1 end
      if command == 'ZREMRANGEBYSCORE' then return 0 end
      if command == 'ZCARD' or command == 'ZCOUNT' then
        local total = 0
        for _ in pairs(attempts) do total = total + 1 end
        return total
      end
      if command == 'ZADD' then
        if attempts[args[3]] then return 0 end
        attempts[args[3]] = true
        return 1
      end
      error('Unexpected fixture Redis operation')
    end}
  `);
  return lua;
});

export async function redisResponse(body) {
  const [command, script, keys, key, ...args] = JSON.parse(body);
  if (command !== 'EVAL' || keys !== '1') return new Response(null, { status: 400 });
  const lua = await redis;
  lua.global.set('now', Math.floor(Date.now() / 1000));
  lua.global.set('source', script);
  lua.global.set('KEYS', [key]);
  lua.global.set('ARGV', args);
  return Response.json({ result: lua.doStringSync('return assert(load(source))()') });
}

export function intakeResponse() {
  const missing = { value: null, quote: null };
  const workload = {
    providerId: missing,
    modelId: { value: 'gpt-6.2-sol', quote: 'GPT-6.2 Sol' },
    monthlyRequests: { value: 200000, quote: '200,000 requests per month' },
    avgInputTokens: { value: 800, quote: '800 input tokens' },
    avgOutputTokens: { value: 150, quote: '150 output tokens' },
    taskType: { value: 'classification_extraction', quote: 'classify tickets' },
    qualityRequirement: missing,
    repeatedPrefixShare: missing,
    batchEligibleShare: { value: 0.4, quote: '40% is batch eligible' },
  };
  return Response.json({
    model: 'gemini-3.5-flash-lite', status: 'completed',
    usage: { total_input_tokens: 2000, total_output_tokens: 400, total_thought_tokens: 100, total_tokens: 2500 },
    steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ workloads: [workload] }) }] }],
  });
}
