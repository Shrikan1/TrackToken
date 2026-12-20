import Link from 'next/link';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Container } from '@/components/layout/container';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Container className="footer-content">
        <BrandLogo />
        <nav aria-label="Footer navigation" className="site-nav">
          <Link href="/#methodology">Methodology</Link>
          <Link href="/#data">Data and privacy</Link>
        </nav>
      </Container>
    </footer>
  );
}
