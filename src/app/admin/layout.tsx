import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { requireAdminIdentity, adminCodeVerified, adminCodeConfigured } from '@/lib/admin/guard';
import { createClient } from '@/lib/supabase/server';
import { getOpenReports } from '@/lib/admin/metrics';
import { AdminShell } from './AdminShell';
import { CodeGate } from './CodeGate';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Admin — ANYFREEBOOK',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminIdentity();
  if (!admin) {
    // The sign-in page sends signed-in people straight back, so only send visitors there.
    // Anyone signed in without admin access goes home, or the two pages would loop.
    const { data: { user } } = await (await createClient()).auth.getUser();
    redirect(user ? '/' : '/login?redirect=/admin');
  }

  // second lock: the access code
  if (!(await adminCodeVerified(admin.id))) return <CodeGate configured={adminCodeConfigured()} />;

  const reports = await getOpenReports();

  return <AdminShell email={admin.email} openReports={reports.count}>{children}</AdminShell>;
}
