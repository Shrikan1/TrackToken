import 'server-only';

export const REPORT_PREVIEW_ALT = 'TrackToken report showing estimated monthly and annual technical savings';

export function getAppOrigin(): URL | null {
  const value = process.env.APP_URL?.trim();
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol === 'https:' || (url.protocol === 'http:' && local && process.env.NODE_ENV !== 'production')) {
    return url;
  }
  return null;
}

export function reportPath(slug: string): string {
  return `/report/${encodeURIComponent(slug)}`;
}
