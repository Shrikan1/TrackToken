import Link from 'next/link';
import { Container } from '@/components/layout/container';
import { buttonVariants } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { ExampleReport } from '@/features/landing/example-report';
import { landingQuestions, workloadSteps } from '@/features/landing/landing-content';
import { getCatalog } from '@/lib/catalog';
import { providerNames } from '@/lib/catalog/provider-names';

export default function HomePage() {
  const providers = new Set(getCatalog().models.map(model => model.providerId));

  return (
    <main id="main-content" tabIndex={-1}>
      <section className="landing-hero" aria-labelledby="hero-title">
        <Container className="hero-content">
          <div>
            <h1 id="hero-title" className="hero-title">Spend less on your LLM APIs.</h1>
            <p className="hero-lead">
              Compare models, uncover caching and batch savings, and get a clear optimization plan for your AI workloads. No account required.
            </p>
            <div className="hero-actions">
              <Link href="/calculator" className={buttonVariants({ size: 'lg' })}>
                Analyze my workload <span aria-hidden="true">→</span>
              </Link>
              <a href="#how-it-works" className="text-link">How it works</a>
            </div>
            <p className="mt-4 text-sm text-secondary-foreground">Free to use. See your results before sharing your email.</p>
          </div>
          <ExampleReport />
        </Container>
      </section>

      <section className="provider-strip" aria-labelledby="providers-title">
        <Container className="provider-content">
          <h2 id="providers-title" className="text-sm font-medium text-secondary-foreground">Pricing catalog</h2>
          <ul>
            {Object.entries(providerNames).filter(([id]) => providers.has(id)).map(([id, name]) => <li key={id}>{name}</li>)}
          </ul>
        </Container>
      </section>

      <section id="how-it-works" className="landing-section" aria-labelledby="process-title">
        <Container>
          <h2 id="process-title" className="section-title">How it works</h2>
          <ol className="process-list">
            {workloadSteps.map(step => (
              <li key={step.title}>
                <h3 className="mb-2 font-semibold">{step.title}</h3>
                <p className="max-w-[38ch] leading-relaxed text-secondary-foreground">{step.description}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section id="methodology" className="landing-section methodology" aria-labelledby="methodology-title">
        <Container className="methodology-grid">
          <div>
            <h2 id="methodology-title" className="section-title">How estimates are calculated</h2>
            <p className="mt-3 max-w-[52ch] leading-relaxed text-secondary-foreground">
              TrackToken applies published token prices to the usage you confirm. It compares compatible pricing changes and shows the assumptions that drive each estimate.
            </p>
          </div>
          <div id="data">
            <h2 className="section-title">What a shared link shows</h2>
            <p className="mt-3 max-w-[52ch] leading-relaxed text-secondary-foreground">
              Anyone with a report link can see its models, volumes, and estimated costs. Review those details before sharing.
            </p>
          </div>
        </Container>
      </section>

      <section id="faq" className="landing-section" aria-labelledby="faq-title">
        <Container className="faq-grid">
          <h2 id="faq-title" className="section-title">Frequently asked questions</h2>
          <div>
            {landingQuestions.map(({ question, answer }) => (
              <Disclosure key={question} title={question}><p>{answer}</p></Disclosure>
            ))}
          </div>
        </Container>
      </section>
    </main>
  );
}
