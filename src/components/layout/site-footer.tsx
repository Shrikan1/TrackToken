import Link from 'next/link';
import { Container } from '@/components/layout/container';
import { Wordmark } from '@/components/layout/wordmark';

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Container className="footer-content">
        <Wordmark />
        <nav aria-label="Footer navigation" className="site-nav">
          <Link href="/#methodology">Methodology</Link>
          <Link href="/#data">Data and privacy</Link>
        </nav>
      </Container>
    </footer>
  );
}
