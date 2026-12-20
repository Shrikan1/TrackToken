import Link from 'next/link';
import { Container } from '@/components/layout/container';

export default function ReportNotFound() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Container className="landing-section">
        <h1 className="page-title max-w-none">Report unavailable</h1>
        <p className="hero-lead">Check that you have the complete report link, or create a new report in the calculator.</p>
        <Link className="text-link mt-3" href="/calculator">Open workload calculator</Link>
      </Container>
    </main>
  );
}
