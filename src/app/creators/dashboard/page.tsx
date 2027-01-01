import { createClient } from '@/lib/supabase/server';
import { getCreatorDashboard, getProgramConfig } from '@/lib/creators/server';
import { estimateEarnings } from '@/lib/creators/earnings';
import { tierForReads } from '@/lib/creators/types';
import { BecomeCreator } from '../BecomeCreator';
import { DashboardClient, type DashClass, type DashComment, type DashPost } from './DashboardClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = { title: 'Creator Dashboard', robots: { index: false } };

export default async function CreatorDashboardPage() {
  const supabase = await createClient();
  const [{ data: { user } }, config] = await Promise.all([supabase.auth.getUser(), getProgramConfig()]);

  if (!user) {
    return <div className="content-wrapper py-5"><BecomeCreator config={config} /></div>;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('is_creator, creator_handle, display_name')
    .eq('id', user.id)
    .single();

  if (!profile?.is_creator) {
    return <div className="content-wrapper py-5"><BecomeCreator config={config} /></div>;
  }

  const [dash, classes, posts] = await Promise.all([
    getCreatorDashboard(user.id),
    supabase.from('classrooms').select('id, title, room_code, status, visibility, scheduled_at, peak_attendance')
      .eq('host_id', user.id).order('scheduled_at', { ascending: false }).limit(50),
    supabase.from('feed_posts').select('id, title, post_type, like_count, comment_count, published_at')
      .eq('author_id', user.id).eq('status', 'published').order('published_at', { ascending: false }).limit(50),
  ]);

  const { data: sw } = await supabase.from('feature_switches').select('is_on').eq('key', 'earnings').maybeSingle();

  // newest comments on this author's works, with who wrote them
  const ids = dash.pubs.map(p => p.id);
  let comments: DashComment[] = [];
  if (ids.length) {
    const { data: rows } = await supabase.from('publication_comments').select('id, body, created_at, publication_id, user_id')
      .in('publication_id', ids).neq('user_id', user.id).order('created_at', { ascending: false }).limit(20);
    if (rows?.length) {
      const { data: people } = await supabase.from('profiles').select('id, display_name').in('id', Array.from(new Set(rows.map(r => r.user_id))));
      comments = rows.map(r => {
        const work = dash.pubs.find(p => p.id === r.publication_id);
        return { id: r.id, body: r.body, at: r.created_at, who: people?.find(p => p.id === r.user_id)?.display_name || 'Reader', work: work?.title ?? '', slug: work?.slug ?? '' };
      });
    }
  }

  return (
    <DashboardClient
      handle={profile.creator_handle}
      displayName={profile.display_name}
      pubs={dash.pubs}
      posts={(posts.data as DashPost[]) ?? []}
      classes={(classes.data as DashClass[]) ?? []}
      comments={comments}
      stats={{ totalViews: dash.totalViews, totalReads: dash.totalReads, totalReadSeconds: dash.totalReadSeconds, totalLikes: dash.totalLikes, followerCount: dash.followerCount }}
      earnings={estimateEarnings(dash.verifiedReadsThisMonth, dash.totalReads, dash.followerCount, config)}
      tier={tierForReads(dash.totalReads)}
      config={config}
      dailyReads={dash.dailyReads}
      money={!!sw?.is_on}
    />
  );
}
