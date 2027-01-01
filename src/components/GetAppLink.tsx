'use client';

import Link from 'next/link';
import { useInstall } from '@/lib/install';

/** Nothing at all inside the installed app. */
export function GetAppLink({ className, children = 'Get the app', onClick }: { className?: string; children?: React.ReactNode; onClick?: () => void }) {
  const { installed } = useInstall();
  if (installed) return null;
  return <Link prefetch={false} href="/app" onClick={onClick} className={className}>{children}</Link>;
}
