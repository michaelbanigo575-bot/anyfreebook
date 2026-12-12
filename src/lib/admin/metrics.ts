import { createServiceClient } from '@/lib/supabase/server';
import { CHAT_ENABLED } from '@/lib/chat/types';

/** The API returns at most 1,000 rows a call, so longer lists are read in pages. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown }>, max = 20000): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const batch = ((await page(from, from + 999)).data || []) as T[];
    rows.push(...batch);
    if (batch.length < 1000) break;
  }
  return rows;
}

export interface UserMetrics {
  totalUsers: number;
  newToday: number;
  newThisWeek: number;
  premiumUsers: number;
  totalInteractions: number;
  interactionsByType: Record<string, number>;
  activeStudyPlans: number;
  totalCollections: number;
  publicCollections: number;
  totalReferrals: number;
  connected: boolean;
  hint?: string;
  signupSeries: { day: string; count: number }[];
}

export interface RecentSignup {
  email: string | null;
  display_name: string | null;
  created_at: string;
}

export async function getUserMetrics(): Promise<UserMetrics> {
  try {
    const sb = createServiceClient();
    const now = Date.now();
    const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    const sixtyDaysAgo = `${lastDays(60)[0]}T00:00:00Z`;

    const [profilesTotal, profilesToday, profilesWeek, premium, interactions, studyPlans, collections, publicCol, referrals, actionRows, signupRows] = await Promise.all([
      sb.from('profiles').select('id', { count: 'exact', head: true }),
      sb.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', dayAgo),
      sb.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
      sb.from('profiles').select('id', { count: 'exact', head: true }).eq('is_premium', true),
      sb.from('book_interactions').select('id', { count: 'exact', head: true }),
      sb.from('study_plans').select('id', { count: 'exact', head: true }).eq('enabled', true),
      sb.from('collections').select('id', { count: 'exact', head: true }),
      sb.from('collections').select('id', { count: 'exact', head: true }).eq('is_public', true),
      sb.from('referrals').select('id', { count: 'exact', head: true }).in('status', ['signed_up', 'rewarded']),
      allRows<{ action: string }>((a, b) => sb.from('book_interactions').select('action').order('id').range(a, b)),
      allRows<{ created_at: string }>((a, b) => sb.from('profiles').select('created_at').gte('created_at', sixtyDaysAgo).order('id').range(a, b)),
    ]);

    const interactionsByType: Record<string, number> = {};
    for (const row of actionRows) {
      const a = row.action;
      interactionsByType[a] = (interactionsByType[a] ?? 0) + 1;
    }

    // Daily signup counts
    const buckets: Record<string, number> = Object.fromEntries(lastDays(60).map(day => [day, 0]));
    for (const row of signupRows) {
      const day = row.created_at.slice(0, 10);
      if (day in buckets) buckets[day]++;
    }
    const signupSeries = Object.entries(buckets).map(([day, count]) => ({ day, count }));

    return {
      totalUsers: profilesTotal.count || 0,
      newToday: profilesToday.count || 0,
      newThisWeek: profilesWeek.count || 0,
      premiumUsers: premium.count || 0,
      totalInteractions: interactions.count || 0,
      interactionsByType,
      activeStudyPlans: studyPlans.count || 0,
      totalCollections: collections.count || 0,
      publicCollections: publicCol.count || 0,
      totalReferrals: referrals.count || 0,
      connected: true,
      signupSeries,
    };
  } catch (err) {
    return {
      totalUsers: 0, newToday: 0, newThisWeek: 0, premiumUsers: 0, totalInteractions: 0,
      interactionsByType: {}, activeStudyPlans: 0, totalCollections: 0, publicCollections: 0,
      totalReferrals: 0, connected: false, signupSeries: [],
      hint: err instanceof Error ? err.message : 'Supabase service query failed',
    };
  }
}

export const READ_SOURCES = ['publication', 'feed_post', 'book_search'] as const;
export type ReadSource = (typeof READ_SOURCES)[number];
export type ReadDay = { day: string; count: number } & Record<ReadSource, number>;

const READ_CAP = 20000;

export interface ViewMetrics {
  /** The last 60 days, oldest first, so a period can be compared with the one before it. */
  days: ReadDay[];
  /** True when there were more reads than were loaded: the oldest days are then short. */
  partial: boolean;
  connected: boolean;
}

export async function getViewMetrics(): Promise<ViewMetrics> {
  try {
    const sb = createServiceClient();
    const keys = lastDays(60);
    let failed = false;
    // newest first: if the cap is ever reached, recent days stay complete
    const rows = await allRows<{ day: string; source: ReadSource }>(async (a, b) => {
      const res = await sb.from('view_events').select('day, source').gte('day', keys[0]).order('id', { ascending: false }).range(a, b);
      if (res.error) failed = true;
      return res;
    }, READ_CAP);

    const days = new Map<string, ReadDay>(keys.map(day => [day, { day, count: 0, publication: 0, feed_post: 0, book_search: 0 }]));
    for (const row of rows) {
      const d = days.get(row.day);
      if (!d) continue;
      d.count++;
      if (READ_SOURCES.includes(row.source)) d[row.source]++;
    }
    return { days: [...days.values()], partial: rows.length >= READ_CAP, connected: !failed };
  } catch {
    return { days: [], partial: false, connected: false };
  }
}

/** Date keys (UTC) for the last n days, oldest first, today included. */
function lastDays(n: number): string[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => new Date(now - (n - 1 - i) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
}

export async function getRecentSignups(limit = 15): Promise<RecentSignup[]> {
  try {
    const sb = createServiceClient();
    const { data } = await sb
      .from('profiles')
      .select('email, display_name, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    return (data as RecentSignup[]) || [];
  } catch {
    return [];
  }
}

/** Chat reports nobody has dealt with yet. */
export async function getOpenReports(): Promise<{ count: number; oldest: string | null }> {
  if (!CHAT_ENABLED) return { count: 0, oldest: null };
  try {
    const { data, count } = await createServiceClient()
      .from('chat_reports').select('created_at', { count: 'exact' }).eq('status', 'open')
      .order('created_at', { ascending: true }).limit(1);
    return { count: count || 0, oldest: (data?.[0] as { created_at: string } | undefined)?.created_at || null };
  } catch {
    return { count: 0, oldest: null };
  }
}

/** Ad views and clicks for the last 7 days. */
export async function getAdWeek(): Promise<{ views: number; clicks: number } | null> {
  try {
    const { data, error } = await createServiceClient().rpc('sponsor_totals');
    if (error) return null;
    return ((data || []) as { views_7d: number; clicks_7d: number }[]).reduce(
      (a, t) => ({ views: a.views + Number(t.views_7d), clicks: a.clicks + Number(t.clicks_7d) }), { views: 0, clicks: 0 });
  } catch {
    return null;
  }
}
