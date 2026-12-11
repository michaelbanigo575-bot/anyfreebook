'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { sectionOf, type Section } from '@/lib/sections';
import { storageGet, storageSet } from '@/lib/safeStorage';

const KEY = 'afb-section';

/**
 * The section to show navigation for. A section's own pages decide it; shared pages keep the one
 * the reader came from. First-time visitors are in Discover.
 */
export function useSection(): Section {
  const own = sectionOf(usePathname() || '/');
  const [last, setLast] = useState<Section>('discover');
  useEffect(() => {
    if (own) { storageSet(KEY, own); setLast(own); }
    else if (storageGet(KEY) === 'community') setLast('community');
  }, [own]);
  return own || last;
}
