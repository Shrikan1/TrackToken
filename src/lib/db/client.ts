import 'server-only';

import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

export type ReportDatabase = Pick<PgDatabase<PgQueryResultHKT>, 'insert' | 'select'>;
export type LeadDatabase = Pick<PgDatabase<PgQueryResultHKT>, 'insert' | 'select' | 'update'>;

function connect(connectionString: string | undefined) {
  if (!connectionString) throw new Error('Missing database configuration.');
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname || !url.username || !url.password || url.pathname.length < 2 ||
      !['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') ?? '')) {
    throw new Error('Invalid database configuration.');
  }

  const client = neon(connectionString, {
    fetchOptions: { signal: AbortSignal.timeout(5_000), cache: 'no-store', redirect: 'error' },
  });
  return drizzle(client);
}

export function getDatabase(): ReportDatabase {
  return connect(process.env.DATABASE_URL);
}

export function getLeadDatabase(): LeadDatabase {
  return connect(process.env.LEADS_DATABASE_URL);
}
