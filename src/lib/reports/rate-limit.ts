import 'server-only';

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';
import { ApiError } from '../api/responses';

const REQUESTS_PER_WINDOW = 20;
const WINDOW_MS = 60_000;
const increment = `
local requests = redis.call('INCR', KEYS[1])
if requests == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { requests, redis.call('PTTL', KEYS[1]) }
`;
const RedisResult = z.strictObject({ result: z.tuple([z.number().int().positive(), z.number().int().nonnegative()]) });

function requestIdentity(headers: Headers): string {
  const header = process.env.REPORT_CLIENT_IP_HEADER;
  if (!header) return 'shared';

  const address = headers.get(header);
  const version = address ? isIP(address) : 0;
  if (!address || !version) throw new Error('Trusted client address is unavailable.');
  return version === 6 ? new URL(`http://[${address}]`).hostname : address;
}

export async function enforceReportCreateLimit(headers: Headers): Promise<void> {
  let result: z.infer<typeof RedisResult>['result'];
  try {
    const url = new URL(process.env.UPSTASH_REDIS_REST_URL ?? '');
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    const secret = process.env.REPORT_RATE_LIMIT_SECRET;
    if (url.protocol !== 'https:' || url.username || url.password ||
        !token || !secret || Buffer.byteLength(secret) < 32) {
      throw new Error('Invalid report rate limit configuration.');
    }

    const digest = createHmac('sha256', secret).update(requestIdentity(headers)).digest('hex');
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', increment, '1', `rl:report:${digest}`, String(WINDOW_MS)]),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) throw new Error('Report rate limit store is unavailable.');
    result = RedisResult.parse(await response.json()).result;
  } catch {
    throw new ApiError('RATE_LIMIT_UNAVAILABLE');
  }

  const [requests, remainingMs] = result;
  if (requests > REQUESTS_PER_WINDOW) {
    throw new ApiError('RATE_LIMITED', Math.max(1, Math.ceil(remainingMs / 1_000)));
  }
}
