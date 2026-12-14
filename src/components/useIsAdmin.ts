'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';

/** True only for the signed-in admin. The server decides, so the admin email is not sent to browsers. */
export function useIsAdmin(): boolean {
  const id = useAuth().user?.id;
  const [adminId, setAdminId] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    fetch('/api/admin/me')
      .then(r => r.json() as Promise<{ admin?: boolean }>)
      .then(d => { if (live && d.admin) setAdminId(id); })
      .catch(() => {});
    return () => { live = false; };
  }, [id]);
  return !!id && adminId === id;
}
