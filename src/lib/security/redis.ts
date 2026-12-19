import 'server-only';

import { z } from 'zod';

const RedisResponse = z.strictObject({ result: z.json() });

export async function evalRedis(script: string, key: string, args: readonly string[]): Promise<unknown> {
  const url = new URL(process.env.UPSTASH_REDIS_REST_URL ?? '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url.protocol !== 'https:' || url.username || url.password || !token) {
    throw new Error('Invalid Redis configuration.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(['EVAL', script, '1', key, ...args]),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(2_000),
  });
  if (!response.ok) throw new Error('Redis request failed.');
  return RedisResponse.parse(await response.json()).result;
}
