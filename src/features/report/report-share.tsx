'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

export function ReportShare({ path, origin }: { path: string; origin?: string }) {
  const [status, setStatus] = useState<'copied' | 'manual'>();
  const [link, setLink] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status === 'manual') {
      input.current?.focus();
      input.current?.select();
    }
  }, [status]);

  async function copyLink() {
    const url = new URL(path, origin ?? window.location.origin).href;
    setLink(url);
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      if (status === 'manual') {
        input.current?.focus();
        input.current?.select();
      }
      setStatus('manual');
    }
  }

  return (
    <section className="mt-4" aria-label="Share report">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" variant="outline" onClick={() => { void copyLink(); }}>Copy report link</Button>
        <p className="form-help">Anyone with the link can view this report’s models, usage, and estimates.</p>
      </div>
      {status === 'manual' && (
        <div className="mt-2 max-w-xl">
          <label className="text-sm font-semibold" htmlFor="public-report-link">Public report link</label>
          <input ref={input} id="public-report-link" className="form-control mt-1" type="url" readOnly value={link} />
        </div>
      )}
      <p role="status" className="form-help">
        {status === 'copied' ? 'Report link copied.' : status === 'manual' ? 'Copy the selected link to share the report.' : ''}
      </p>
    </section>
  );
}
