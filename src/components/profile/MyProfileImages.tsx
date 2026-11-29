'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { supabaseImageStore } from '@/lib/profileImages';
import { ProfileImages } from './ProfileImages';

/**
 * The editor for your own profile, or an institution you run. It stays hidden until the
 * database has the banner column, so nothing breaks before that script is run.
 */
export function MyProfileImages({ userId, institutionId = null, fallback }: { userId: string; institutionId?: string | null; fallback: string }) {
  const [current, setCurrent] = useState<{ avatar: string | null; banner: string | null } | null>(null);
  const store = useMemo(() => supabaseImageStore(userId, institutionId), [userId, institutionId]);

  useEffect(() => {
    let stale = false;
    setCurrent(null);
    const avatarColumn = institutionId ? 'logo_url' : 'avatar_url';
    createClient().from(institutionId ? 'institutions' : 'profiles').select(`${avatarColumn}, banner_url`).eq('id', institutionId || userId).maybeSingle()
      .then(({ data }) => {
        const row = data as Record<string, string | null> | null;
        if (!stale && row) setCurrent({ avatar: row[avatarColumn], banner: row.banner_url });
      });
    return () => { stale = true; };
  }, [userId, institutionId]);

  return current ? <ProfileImages store={store} initial={current} fallback={fallback} label={institutionId ? 'logo' : 'photo'} /> : null;
}
