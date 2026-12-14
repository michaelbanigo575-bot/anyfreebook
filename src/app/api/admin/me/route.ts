import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/guard';

/** Tells the menus whether to show the admin button. The admin pages check again themselves. */
export async function GET() {
  return NextResponse.json({ admin: !!(await requireAdmin()) }, { headers: { 'Cache-Control': 'no-store' } });
}
