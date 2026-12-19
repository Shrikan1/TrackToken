import Link from 'next/link';

export function Wordmark() {
  return (
    <Link href="/" className="wordmark" aria-label="TrackToken home">
      <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
      TrackToken
    </Link>
  );
}
