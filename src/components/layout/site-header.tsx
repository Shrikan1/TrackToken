import Link from 'next/link';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Container } from '@/components/layout/container';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SiteHeader() {
  return (
    <header className="site-header">
      <Container className="header-content">
        <BrandLogo eager />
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
