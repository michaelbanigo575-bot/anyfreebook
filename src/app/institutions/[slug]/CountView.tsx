'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { storageGet, storageSet } from '@/lib/safeStorage';

/** One visit per browser session. */
export function CountView({ institution }: { institution: string }) {
  useEffect(() => {
    const key = `afb-inst-seen-${institution}`;
    if (storageGet(key, 'session')) return;
    storageSet(key, '1', 'session');
    void createClient().rpc('count_institution_view', { p_institution: institution }).then(() => {});
  }, [institution]);
  return null;
}
