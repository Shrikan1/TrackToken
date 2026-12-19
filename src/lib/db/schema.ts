import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// The versioned SQL in db/migrations owns the database schema.
export const reports = pgTable('reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  publicSlug: text('public_slug').notNull().unique(),
  fingerprint: text('fingerprint').unique(),
  catalogVersion: text('catalog_version').notNull(),
  engineVersion: text('engine_version').notNull(),
  schemaVersion: integer('schema_version').notNull().default(1),
  workloadSnapshot: jsonb('workload_snapshot').notNull(),
  resultSnapshot: jsonb('result_snapshot').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  check('reports_public_slug_check', sql`${table.publicSlug} ~ '^[A-Za-z0-9_-]{22}$'`),
  check('reports_fingerprint_check', sql`${table.fingerprint} ~ '^[0-9a-f]{64}$'`),
  check('reports_catalog_version_check', sql`length(${table.catalogVersion}) BETWEEN 1 AND 100`),
  check('reports_engine_version_check', sql`length(${table.engineVersion}) BETWEEN 1 AND 100`),
  check('reports_schema_version_check', sql`${table.schemaVersion} >= 1`),
  check('reports_workload_snapshot_check', sql`jsonb_typeof(${table.workloadSnapshot}) = 'array'`),
  check('reports_result_snapshot_check', sql`jsonb_typeof(${table.resultSnapshot}) = 'object'`),
  check('reports_check', sql`jsonb_array_length(${table.workloadSnapshot}) BETWEEN 1 AND 10`),
  index('reports_created_at_idx').on(table.createdAt),
]);
