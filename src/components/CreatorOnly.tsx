'use client';

import type { ReactNode } from 'react';
import { useAuth } from '@/components/AuthProvider';

/** Shows its children only to approved creators. The database enforces the same rule. */
export function CreatorOnly({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  return profile?.is_creator ? <>{children}</> : null;
}
