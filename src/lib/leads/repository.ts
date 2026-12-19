import 'server-only';

import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../api/responses';
import type { LeadDatabase } from '../db/client';
import { leads, reports } from '../db/schema';
import type { CreateLeadRequest } from '../validation/contracts';

export type EmailDelivery =
  | { status: 'accepted'; messageId: string }
  | { status: 'pending' | 'failed' | 'unknown' };

export async function saveLead(db: LeadDatabase, request: CreateLeadRequest): Promise<string> {
  const [report] = await db.select({ id: reports.id }).from(reports)
    .where(eq(reports.publicSlug, request.reportSlug)).limit(1);
  if (!report) throw new ApiError('REPORT_NOT_FOUND');

  await db.insert(leads).values({
    reportId: report.id,
    email: request.email,
    intent: request.intent,
    company: request.company,
    role: request.role,
    spendBand: request.spendBand,
  }).onConflictDoNothing({ target: [leads.reportId, leads.email, leads.intent] });
  return report.id;
}

export async function claimReportEmail(db: LeadDatabase, reportId: string, email: string): Promise<string | null> {
  const [lead] = await db.update(leads)
    .set({ emailStatus: 'sending', updatedAt: sql`now()` })
    .where(and(
      eq(leads.reportId, reportId),
      eq(leads.email, email),
      eq(leads.intent, 'save_report'),
      eq(leads.emailStatus, 'pending'),
    ))
    .returning({ id: leads.id });
  return lead?.id ?? null;
}

export async function recordReportEmail(db: LeadDatabase, leadId: string, delivery: EmailDelivery): Promise<void> {
  await db.update(leads).set({
    emailStatus: delivery.status,
    emailProviderId: delivery.status === 'accepted' ? delivery.messageId : null,
    updatedAt: sql`now()`,
  }).where(and(eq(leads.id, leadId), eq(leads.emailStatus, 'sending')));
}
