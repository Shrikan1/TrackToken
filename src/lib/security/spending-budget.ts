import 'server-only';

import { z } from 'zod';
import { ApiError } from '../api/responses';
import { evalRedis } from './redis';

const ledgerKey = 'ai:budget:v1';
const updateLedger = `
local key = KEYS[1]
local action, reservation = ARGV[1], 'pending:' .. ARGV[2]
local amount, limit = tonumber(ARGV[3]), tonumber(ARGV[4])
local state = redis.call('HMGET', key, 'day', 'spent', 'pending', 'blocked')
local previousDay, spent, pending = tonumber(state[1]), tonumber(state[2]), tonumber(state[3])
if not previousDay or not spent or not pending or spent < 0 or pending < 0 then
  return {'unavailable', 0}
end

local now = tonumber(redis.call('TIME')[1])
local day = math.floor(now / 86400)
if day < previousDay then return {'unavailable', 0} end
if day > previousDay then spent = 0 end

local reserved = tonumber(redis.call('HGET', key, reservation))
if action == 'reserve' then
  if state[4] or reserved or not amount or amount <= 0 or not limit or limit < 0 or limit > 5000000000 then
    return {'unavailable', 0}
  end
  if spent + pending + amount > limit then
    local retryAfter = 0
    if pending + amount <= limit then retryAfter = (day + 1) * 86400 - now end
    return {'exhausted', retryAfter}
  end
  redis.call('HSET', key, 'day', day, 'spent', spent, 'pending', pending + amount, reservation, amount)
  return {'ok', 0}
end

if not reserved or reserved <= 0 or pending < reserved then return {'unavailable', 0} end
if action == 'block' then
  redis.call('HSET', key, 'blocked', 1)
  return {'ok', 0}
end
if amount > reserved then
  redis.call('HSET', key, 'blocked', 1)
  return {'unavailable', 0}
end
if action ~= 'settle' or amount < 0 then return {'unavailable', 0} end

-- Mark the reservation consumed in the same write as the accounting update.
redis.call('HSET', key, 'day', day, 'spent', spent + amount, 'pending', pending - reserved, reservation, 0)
redis.call('HDEL', key, reservation)
return {'ok', 0}
`;

const LedgerReply = z.tuple([z.enum(['ok', 'exhausted', 'unavailable']), z.number().int().min(0).max(86_400)]);

function dailyLimit(): number {
  const dollars = process.env.AI_DAILY_BUDGET_USD ?? '5';
  if (!/^(?:[0-4](?:\.\d{1,9})?|5(?:\.0{1,9})?)$/.test(dollars)) throw new ApiError('INTAKE_BUDGET_UNAVAILABLE');
  const [whole, fraction = ''] = dollars.split('.');
  return Number(whole) * 1_000_000_000 + Number(fraction.padEnd(9, '0'));
}

async function updateBudget(
  action: 'reserve' | 'settle' | 'block',
  requestId: string,
  amount: number,
  limit = 0,
): Promise<void> {
  let reply: z.infer<typeof LedgerReply>;
  try {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Invalid budget amount.');
    reply = LedgerReply.parse(await evalRedis(updateLedger, ledgerKey, [action, requestId, String(amount), String(limit)]));
  } catch {
    throw new ApiError('INTAKE_BUDGET_UNAVAILABLE');
  }

  const [status, retryAfter] = reply;
  if (status === 'exhausted') throw new ApiError('INTAKE_BUDGET_EXHAUSTED', retryAfter || undefined);
  if (status !== 'ok') throw new ApiError('INTAKE_BUDGET_UNAVAILABLE');
}

export function reserveIntakeBudget(requestId: string, maximumCost: number): Promise<void> {
  return updateBudget('reserve', requestId, maximumCost, dailyLimit());
}

export function settleIntakeBudget(requestId: string, measuredCost: number): Promise<void> {
  return updateBudget('settle', requestId, measuredCost);
}

export function blockIntakeBudget(requestId: string): Promise<void> {
  return updateBudget('block', requestId, 0);
}
