import Image from 'next/image';
import Link from 'next/link';

export function BrandLogo({ eager = false }: { eager?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="TrackToken home"
      className="inline-flex min-h-11 w-fit items-center gap-2 text-base leading-none font-bold tracking-tight sm:gap-2.5 sm:text-lg"
    >
      <Image
        src="/tracktoken-logo.png"
        alt="TrackToken logo"
        width={866}
        height={782}
        sizes="(min-width: 640px) 40px, 32px"
        loading={eager ? 'eager' : 'lazy'}
        className="h-auto w-8 shrink-0 sm:w-10"
      />
      <span>TrackToken</span>
    </Link>
  );
}
