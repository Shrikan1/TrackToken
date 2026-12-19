import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { LeadIntent, SpendBand } from '../validation/contracts';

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

const emailStatuses = ['pending', 'sending', 'accepted', 'failed', 'unknown'] as const;

export const leads = pgTable('leads', {
  id: uuid('id').defaultRandom().primaryKey(),
  reportId: uuid('report_id').notNull().references(() => reports.id, { onDelete: 'restrict' }),
  email: text('email').notNull(),
  company: text('company'),
  role: text('role'),
  spendBand: text('spend_band').$type<z.infer<typeof SpendBand>>(),
  intent: text('intent').$type<z.infer<typeof LeadIntent>>().notNull(),
  consentAt: timestamp('consent_at', { withTimezone: true }).notNull().defaultNow(),
  emailStatus: text('email_status', { enum: emailStatuses }).notNull().default('pending'),
  emailProviderId: text('email_provider_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  unique('leads_report_id_email_intent_key').on(table.reportId, table.email, table.intent),
  index('leads_created_at_idx').on(table.createdAt),
  index('leads_email_pending_idx').on(table.updatedAt)
    .where(sql`${table.emailStatus} IN ('pending','sending','failed','unknown')`),
]);
