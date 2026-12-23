'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';

// asked once per visit: the header, menus and pages all want the same answer
const asked = new Map<string, Promise<boolean>>();
function askAdmin(id: string): Promise<boolean> {
  let answer = asked.get(id);
  if (!answer) {
    answer = fetch('/api/admin/me').then(r => r.json() as Promise<{ admin?: boolean }>).then(d => !!d.admin)
      .catch(() => { asked.delete(id); return false; });
    asked.set(id, answer);
  }
  return answer;
}

/** True only for the signed-in admin. The server decides, so the admin email is not sent to browsers. */
export function useIsAdmin(): boolean {
  const id = useAuth().user?.id;
  const [adminId, setAdminId] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void askAdmin(id).then(admin => { if (live && admin) setAdminId(id); });
    return () => { live = false; };
  }, [id]);
  return !!id && adminId === id;
}
