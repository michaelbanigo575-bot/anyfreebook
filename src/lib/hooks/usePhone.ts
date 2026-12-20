import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 1023px)';

/** True on phones and small tablets (the same width as Tailwind's max-lg). False while rendering on the server. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    cb => { const m = window.matchMedia(QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
