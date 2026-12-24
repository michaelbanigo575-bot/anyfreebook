export const COVER_HOSTS = ['covers.openlibrary.org', 'www.gutenberg.org', 'gutenberg.org'];

/** https always; covers from the slow libraries are asked for through this site. */
export function coverSrc(url: string): string {
  const secure = url.replace(/^http:\/\//i, 'https://');
  const host = /^https:\/\/([^/?#]+)/.exec(secure)?.[1] ?? '';
  return COVER_HOSTS.includes(host) ? `/api/cover?u=${encodeURIComponent(secure)}` : secure;
}
