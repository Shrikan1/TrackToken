import type { Metadata } from 'next';
import { Container } from '@/components/layout/container';
import { CalculatorCatalog } from '@/features/calculator/catalog';
import { ManualCalculator } from '@/features/calculator/manual-calculator';
import { getCatalog } from '@/lib/catalog';

export const metadata: Metadata = { title: 'Workload calculator | TrackToken' };

export default function CalculatorPage() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Container className="landing-section">
        <h1 className="page-title max-w-none">Workload calculator</h1>
        <p className="hero-lead">
          Enter the model and monthly usage for each workload. Review your inputs to generate an estimate using published list prices.
        </p>
        <ManualCalculator initialCatalog={CalculatorCatalog.parse(getCatalog())} />
      </Container>
    </main>
  );
}
