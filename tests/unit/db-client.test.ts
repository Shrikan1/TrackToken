import { afterEach, expect, it, vi } from 'vitest';
import { getDatabase, getLeadDatabase } from '@/lib/db/client';
import { reports } from '@/lib/db/schema';

vi.mock('server-only', () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ['DATABASE_URL', getDatabase],
  ['LEADS_DATABASE_URL', getLeadDatabase],
] as const)('sends %s queries without redirecting the connection credentials', async (setting, getConnection) => {
  vi.stubEnv(setting, 'postgresql://test_role:test_password@db.example.neon.tech/test?sslmode=require');
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    rows: [],
    fields: [{ name: 'public_slug', dataTypeID: 25 }],
    rowCount: 0,
    command: 'SELECT',
  }));
  vi.stubGlobal('fetch', send);

  await expect(getConnection().select({ slug: reports.publicSlug }).from(reports)).resolves.toEqual([]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][1]).toMatchObject({ redirect: 'error', cache: 'no-store' });
});
