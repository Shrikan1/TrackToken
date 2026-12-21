import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Container } from '@/components/layout/container';
import { ReportDashboard } from '@/features/report/report-dashboard';
import { ApiError } from '@/lib/api/responses';
import { getCatalog } from '@/lib/catalog';
import { getAppOrigin, reportPath, REPORT_PREVIEW_ALT } from '@/lib/reports/links';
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
    referrer: 'no-referrer',
    alternates: { canonical: url },
    openGraph: { title, description, type: 'website', url },
    twitter: {
      title, description, card: 'summary_large_image',
      images: [{ url: `${url}/opengraph-image`, alt: REPORT_PREVIEW_ALT }],
    },
  };
}

async function ReportDetails({ params }: ReportPageProps) {
  const { slug } = await params;
  const report = await getPublicReport(slug).catch(error => {
    if (error instanceof ApiError && error.code === 'REPORT_NOT_FOUND') notFound();
    console.error({ operation: 'report.page', code: 'REPORT_UNAVAILABLE' });
    return null;
  });
  if (!report) return (
    <ReportFrame>
      <p className="mt-4" role="alert">The report is temporarily unavailable. Try this link again in a moment.</p>
      <a className="text-link mt-2" href={reportPath(slug)}>Retry report</a>
    </ReportFrame>
  );
  return (
    <ReportFrame><ReportDashboard report={report} currentCatalog={getCatalog()} /></ReportFrame>
  );
}

function ReportFrame({ children }: { children: React.ReactNode }) {
  return (
    <main id="main-content" tabIndex={-1}>
      <Container className="landing-section">
        <h1 className="page-title max-w-none">Cost optimization report</h1>
        {children}
      </Container>
    </main>
  );
}

export default function ReportPage(props: ReportPageProps) {
  return (
    <Suspense fallback={<ReportFrame><p className="mt-4" role="status">Loading report…</p></ReportFrame>}>
      <ReportDetails {...props} />
    </Suspense>
  );
}
