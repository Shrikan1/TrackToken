import 'server-only';

import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';
import { ApiError } from '../api/responses';
import { evalRedis } from './redis';

const limits = {
  report: { requests: 20, windowMs: 60_000, exceeded: 'RATE_LIMITED', unavailable: 'RATE_LIMIT_UNAVAILABLE' },
  intake: { requests: 5, windowMs: 3_600_000, exceeded: 'INTAKE_RATE_LIMITED', unavailable: 'INTAKE_RATE_LIMIT_UNAVAILABLE' },
  lead: { requests: 5, windowMs: 3_600_000, exceeded: 'LEAD_RATE_LIMITED', unavailable: 'LEAD_RATE_LIMIT_UNAVAILABLE' },
  'lead-email': { requests: 3, windowMs: 3_600_000, exceeded: 'LEAD_EMAIL_RATE_LIMITED', unavailable: 'LEAD_RATE_LIMIT_UNAVAILABLE' },
} as const;
const increment = `
local requests = redis.call('INCR', KEYS[1])
if requests == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { requests, redis.call('PTTL', KEYS[1]) }
`;
const Counter = z.tuple([z.number().int().positive(), z.number().int().nonnegative()]);

function requestIdentity(headers: Headers): string {
  const header = process.env.REPORT_CLIENT_IP_HEADER;
  if (!header) return 'shared';

  const address = headers.get(header);
  const version = address ? isIP(address) : 0;
  if (!address || !version) throw new Error('Trusted client address is unavailable.');
  return version === 6 ? new URL(`http://[${address}]`).hostname : address;
}

async function enforceCounter(scope: keyof typeof limits, identity: () => string): Promise<void> {
  const limit = limits[scope];
  let result: z.infer<typeof Counter>;
  try {
    const secret = process.env.REPORT_RATE_LIMIT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
      throw new Error('Invalid report rate limit configuration.');
    }

    const digest = createHmac('sha256', secret).update(identity()).digest('hex');
    result = Counter.parse(await evalRedis(increment, `rl:${scope}:${digest}`, [String(limit.windowMs)]));
  } catch {
    throw new ApiError(limit.unavailable);
  }

  const [requests, remainingMs] = result;
  if (requests > limit.requests) {
    throw new ApiError(limit.exceeded, Math.max(1, Math.ceil(remainingMs / 1_000)));
  }
}

export function enforceRateLimit(scope: 'report' | 'intake' | 'lead', headers: Headers): Promise<void> {
  return enforceCounter(scope, () => requestIdentity(headers));
}

export function enforceReportEmailLimit(email: string): Promise<void> {
  return enforceCounter('lead-email', () => email);
}
