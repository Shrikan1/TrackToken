import 'server-only';

import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { ReportDatabase } from '../db/client';
import { reports } from '../db/schema';
import { PublicReport } from '../validation/contracts';

type NewReport = Omit<PublicReport, 'slug' | 'createdAt'> & { fingerprint: string };

const publicColumns = {
  slug: reports.publicSlug,
  catalogVersion: reports.catalogVersion,
  engineVersion: reports.engineVersion,
  schemaVersion: reports.schemaVersion,
  createdAt: reports.createdAt,
  workloads: reports.workloadSnapshot,
  result: reports.resultSnapshot,
};

export async function insertReport(db: ReportDatabase, snapshot: NewReport) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [inserted] = await db.insert(reports).values({
      publicSlug: randomBytes(16).toString('base64url'),
      fingerprint: snapshot.fingerprint,
      catalogVersion: snapshot.catalogVersion,
      engineVersion: snapshot.engineVersion,
      schemaVersion: snapshot.schemaVersion,
      workloadSnapshot: snapshot.workloads,
      resultSnapshot: snapshot.result,
    }).onConflictDoNothing().returning({ slug: reports.publicSlug });
    if (inserted) return { slug: inserted.slug, created: true };

    // A separate statement sees the committed winner of a concurrent insert.
    const [existing] = await db.select({ slug: reports.publicSlug }).from(reports)
      .where(eq(reports.fingerprint, snapshot.fingerprint)).limit(1);
    if (existing) return { slug: existing.slug, created: false };
    // An unrelated slug collision leaves the fingerprint free for another attempt.
  }

  throw new Error('Report slug allocation exhausted.');
}

export async function findPublicReport(db: ReportDatabase, slug: string): Promise<PublicReport | null> {
  const [row] = await db.select(publicColumns).from(reports)
    .where(eq(reports.publicSlug, slug)).limit(1);
  return row ? PublicReport.parse({ ...row, createdAt: row.createdAt.toISOString() }) : null;
}
