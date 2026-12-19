import Link from 'next/link';
import { Container } from '@/components/layout/container';
import { Wordmark } from '@/components/layout/wordmark';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SiteHeader() {
  return (
    <header className="site-header">
      <Container className="header-content">
        <Wordmark />
        <nav aria-label="Main navigation" className="site-nav">
          <Link href="/#how-it-works">How it works</Link>
          <Link href="/#faq">FAQ</Link>
        </nav>
        <Link href="/calculator" className={cn(buttonVariants({ size: 'sm' }), 'header-cta')}>
          Analyze my workload
        </Link>
      </Container>
    </header>
  );
}
