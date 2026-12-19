import type { Metadata } from 'next';
import Link from 'next/link';
import { Container } from '@/components/layout/container';

export const metadata: Metadata = { title: 'Workload calculator | TrackToken' };

export default function CalculatorPage() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Container className="landing-section">
        <h1 className="page-title">Workload calculator</h1>
        <p className="hero-lead">
          Workload entry is coming in the next release. Have your current model, monthly requests, and average input and output tokens ready.
        </p>
        <Link href="/#example-report" className="text-link mt-4">View the example cost report</Link>
      </Container>
    </main>
  );
}
