import 'server-only';

import { z } from 'zod';
import { evalRedis } from './redis';

const quotaKey = 'email:resend:attempts';
const reserve = `
local key = KEYS[1]
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local dayMs = 86400000
local dayStart = now - now % dayMs

-- Use a rolling 31 days so the limit also covers shorter billing periods.
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - 31 * dayMs)
if redis.call('ZCARD', key) >= 3000 or
    redis.call('ZCOUNT', key, dayStart, '+inf') >= 100 or
    redis.call('ZCOUNT', key, now - 1000, '+inf') >= 10 then
  return 0
end

return redis.call('ZADD', key, 'NX', now, ARGV[1])
`;

export async function reserveEmailQuota(requestId: string): Promise<boolean> {
  const result = z.union([z.literal(0), z.literal(1)]).parse(await evalRedis(reserve, quotaKey, [requestId]));
  return result === 1;
}
