import { createServiceClient } from '@/lib/supabase/server';

export interface Referral { id: string; referrer_id: string; referred_email: string | null; status: string; created_at: string }

/** Latest referrals and the people who brought in the most signups. */
export async function getReferrals(): Promise<{ recent: Referral[]; leaders: { id: string; name: string; count: number }[]; error?: string }> {
  try {
    const sb = createServiceClient();
    const [recent, converted] = await Promise.all([
      sb.from('referrals').select('id, referrer_id, referred_email, status, created_at').order('created_at', { ascending: false }).limit(15),
      sb.from('referrals').select('referrer_id').in('status', ['signed_up', 'rewarded']).limit(1000),
    ]);
    const failed = recent.error || converted.error;
    if (failed) return { recent: [], leaders: [], error: failed.message };

    const counts = new Map<string, number>();
    for (const r of (converted.data || []) as { referrer_id: string }[]) counts.set(r.referrer_id, (counts.get(r.referrer_id) || 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const emails = new Map<string, string>();
    if (top.length) {
      const { data } = await sb.from('profiles').select('id, email').in('id', top.map(([id]) => id));
      for (const p of (data || []) as { id: string; email: string | null }[]) if (p.email) emails.set(p.id, p.email);
    }
    return {
      recent: (recent.data || []) as Referral[],
      leaders: top.map(([id, count]) => ({ id, count, name: emails.get(id) || `${id.slice(0, 8)}…` })),
    };
  } catch (err) {
    return { recent: [], leaders: [], error: err instanceof Error ? err.message : 'query failed' };
  }
}
