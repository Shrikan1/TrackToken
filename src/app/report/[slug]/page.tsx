import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Container } from '@/components/layout/container';
import { ApiError } from '@/lib/api/responses';
import { formatReportUsd } from '@/lib/reports/format';
import { getAppOrigin, reportPath } from '@/lib/reports/links';
import { getPublicReport } from '@/lib/reports/service';

type ReportPageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  const { slug } = await params;
  const title = 'TrackToken Cost Optimization Report';
  const description = 'Estimated LLM costs and potential technical savings from a saved TrackToken report.';
  const url = reportPath(slug);
  return {
    metadataBase: getAppOrigin(),
    title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: url },
    openGraph: { title, description, type: 'website', url },
    twitter: { title, description, card: 'summary_large_image' },
  };
}

async function ReportDetails({ params }: ReportPageProps) {
  const { slug } = await params;
  const report = await getPublicReport(slug).catch(error => {
    if (error instanceof ApiError && error.code === 'REPORT_NOT_FOUND') notFound();
    console.error({ operation: 'report.page', code: 'REPORT_UNAVAILABLE' });
    return null;
  });
  if (!report) return <p>The report is temporarily unavailable. Try this link again later.</p>;

  const { currentMonthlyUsd, optimizedMonthlyUsd, monthlySavingsUsd, annualSavingsUsd } = report.result;
  return (
    <>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2">
        <dt>Current monthly cost</dt><dd>{formatReportUsd(currentMonthlyUsd)}</dd>
        <dt>Optimized monthly cost</dt><dd>{formatReportUsd(optimizedMonthlyUsd)}</dd>
        <dt>Estimated monthly savings</dt><dd>{formatReportUsd(monthlySavingsUsd)}</dd>
        <dt>Estimated annual savings</dt><dd>{formatReportUsd(annualSavingsUsd)}</dd>
      </dl>
      <a className="text-link mt-4" href={`/api/reports/${encodeURIComponent(report.slug)}`}>View the saved report data</a>
    </>
  );
}

export default function ReportPage(props: ReportPageProps) {
  return (
    <main id="main-content" tabIndex={-1}>
      <Container className="landing-section">
        <h1 className="page-title">TrackToken Cost Optimization Report</h1>
        <Suspense fallback={<p className="mt-4">Loading report…</p>}>
          <ReportDetails {...props} />
        </Suspense>
      </Container>
    </main>
  );
}
