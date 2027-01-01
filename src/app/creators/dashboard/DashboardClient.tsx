'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { deletePublication, updatePublication } from '@/lib/creators/client';
import { Sparkline } from '@/components/ui/Sparkline';
import { listMyInstitutions, type Institution, type InstitutionMember } from '@/lib/institutions/client';
import { dayLabel, duration } from '@/lib/creators/readers';
import type { Publication, ProgramConfig, CreatorTier } from '@/lib/creators/types';
import type { EarningsEstimate } from '@/lib/creators/earnings';
import { Money } from './Money';

export interface DashClass { id: string; title: string; room_code: string; status: string; visibility: string; scheduled_at: string; peak_attendance: number }
export interface DashPost { id: string; title: string; post_type: string; like_count: number; comment_count: number; published_at: string }
export interface DashComment { id: string; body: string; at: string; who: string; work: string; slug: string }

interface Props {
  posts: DashPost[];
  classes: DashClass[];
  comments: DashComment[];
  handle: string | null;
  displayName: string | null;
  pubs: Publication[];
  stats: { totalViews: number; totalReads: number; totalReadSeconds: number; totalLikes: number; followerCount: number };
  earnings: EarningsEstimate;
  /** real balances, behind the earnings switch */
  money?: boolean;
  tier: CreatorTier;
  config: ProgramConfig;
  dailyReads: { day: string; count: number }[];
}

function fmt(n: number) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return n.toLocaleString();
}

const TABS = ['Home', 'Content', 'Classes', 'Audience', 'Earnings'] as const;
type Tab = (typeof TABS)[number];
const card = 'rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4';
const small = 'inline-flex min-h-[40px] items-center rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-40';

export function DashboardClient({ handle, displayName, posts, classes, comments, pubs, stats, earnings, tier, config, dailyReads, money }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();

  const [tab, setTab] = useState<Tab>('Home');
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState('');
  const [places, setPlaces] = useState<(InstitutionMember & { institution: Institution })[]>([]);

  // the tab is kept in the address, so Back and reload return to it
  useEffect(() => {
    const t = TABS.find(t => `#${t.toLowerCase()}` === window.location.hash);
    if (t) setTab(t);
    listMyInstitutions().then(setPlaces).catch(() => {});
  }, []);
  const open = (t: Tab) => { setTab(t); window.history.replaceState(null, '', `#${t.toLowerCase()}`); };

  const published = pubs.filter(p => p.status === 'published');
  const drafts = pubs.filter(p => p.status === 'draft');
  const upcoming = classes.filter(c => c.status !== 'ended').sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
  const past = classes.filter(c => c.status === 'ended');

  const toggleStatus = async (p: Publication) => {
    setBusy(p.id);
    await updatePublication(p.id, { publish: p.status !== 'published', slug: p.slug });
    setBusy(null);
    startRefresh(() => router.refresh());
  };
  const remove = async (p: Publication) => {
    if (!confirm(`Delete "${p.title}"? This can't be undone.`)) return;
    setBusy(p.id);
    await deletePublication(p.id);
    setBusy(null);
    startRefresh(() => router.refresh());
  };

  const share = (link: string, key: string) => {
    navigator.clipboard.writeText(link).then(() => setCopied(key)).catch(() => {});
  };
  const create = [
    ['Post', '/creators/post'], ['Host a class', '/classrooms/new'],
    ['Start a study group', '/messages/groups'], ['Set up an institution', '/institutions/new'],
  ];
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const meter = (label: string, have: number, need: number) => (
    <div>
      <div className="flex justify-between gap-2 text-xs mb-1"><span>{label}</span><span className="font-mono">{fmt(have)} / {fmt(need)}</span></div>
      <div className="h-2 rounded-full bg-[var(--bg-secondary)]"><div className="h-full rounded-full accent-gradient" style={{ width: `${Math.min(100, (have / need) * 100)}%` }} /></div>
    </div>
  );
  const classRow = (c: DashClass) => (
    <div key={c.id} className={`${card} flex flex-wrap items-center justify-between gap-2`}>
      <div className="min-w-0">
        <div className="font-semibold truncate">{c.status === 'live' && <span className="text-rose-400">● Live · </span>}{c.title}</div>
        <div className="text-xs text-[var(--text-muted)]">{when(c.scheduled_at)} · {c.visibility}{c.status === 'ended' && c.peak_attendance ? ` · ${c.peak_attendance} watched at peak` : ''}</div>
      </div>
      <div className="flex gap-1.5">
        <Link href={`/class/${c.room_code}`} className={small}>{c.status === 'ended' ? 'Replay & history' : 'Open'}</Link>
        {c.status !== 'ended' && c.visibility === 'public' && (
          <button onClick={() => share(`https://anyfreebook.com/class/${c.room_code}`, c.id)} className={small}>{copied === c.id ? 'Copied' : 'Copy link'}</button>
        )}
      </div>
    </div>
  );
  const empty = (text: string) => <p className="text-sm text-[var(--text-muted)]">{text}</p>;

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 text-[var(--text)]">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-[var(--text-muted)]">Creator studio{refreshing ? ' · syncing…' : ''}</div>
          <h1 className="text-xl font-display font-bold truncate">{displayName || 'Author'}</h1>
          <div className="flex gap-3 text-xs text-[var(--primary)]">
            {handle && <Link href={`/author/${handle}`}>Public page</Link>}
            <Link href="/profile">Edit profile</Link>
            <Link href="/institutions">Institutions</Link>
          </div>
        </div>
        <button onClick={() => setCreating(c => !c)} aria-expanded={creating} className="min-h-[44px] rounded-xl accent-gradient px-4 text-sm font-bold whitespace-nowrap">+ Create</button>
      </header>
      {creating && (
        <div className={`${card} mt-2 grid gap-1 sm:grid-cols-2`}>
          {create.map(([label, href]) => <Link key={href} href={href} className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold hover:bg-[var(--surface-hover)]">{label}</Link>)}
        </div>
      )}

      <div className="mt-4 flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)]">
        {TABS.map(t => (
          <button key={t} onClick={() => open(t)} aria-pressed={tab === t}
            className={`min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-semibold ${tab === t ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--text-muted)]'}`}>{t}</button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {tab === 'Home' && (
          <>
            {upcoming[0] && classRow(upcoming[0])}
            {comments.length > 0 && <button onClick={() => open('Audience')} className={`${card} w-full text-left text-sm font-semibold`}>💬 {comments.length} recent comment{comments.length === 1 ? '' : 's'} on your work</button>}
            {drafts.length > 0 && <button onClick={() => open('Content')} className={`${card} w-full text-left text-sm font-semibold`}>📝 {drafts.length} draft{drafts.length === 1 ? '' : 's'} waiting to be published</button>}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[['Followers', fmt(stats.followerCount)], ['Views', fmt(stats.totalViews)], ['Verified reads', fmt(stats.totalReads)], ['Likes', fmt(stats.totalLikes)]].map(([k, v]) => (
                <div key={k} className={card}><div className="text-2xl font-bold font-mono">{v}</div><div className="text-xs text-[var(--text-muted)]">{k}</div></div>
              ))}
            </div>
            {dailyReads.some(d => d.count > 0) && (
              <div className={card}><div className="text-xs text-[var(--text-muted)] mb-1">Reads, last 30 days</div><Sparkline values={dailyReads.map(d => d.count)} color="#34d399" height={48} /></div>
            )}
            {published.length === 0 ? (
              <Link href="/creators/new" className={`${card} block text-sm font-semibold`}>✨ Publish your first work</Link>
            ) : handle && (
              <div className={card}>
                <div className="font-semibold text-sm">Share your author page</div>
                <button onClick={() => share(`https://anyfreebook.com/author/${handle}`, 'me')} className={`${small} mt-2`}>{copied === 'me' ? 'Copied' : 'Copy link'}</button>
              </div>
            )}
          </>
        )}

        {tab === 'Content' && (
          <>
            <h2 className="font-bold">Works ({pubs.length})</h2>
            {pubs.length === 0 && empty('Nothing written yet. Tap Create to start.')}
            {[...published, ...drafts].map(p => (
              <div key={p.id} className={card}>
                <Link href={p.status === 'published' ? `/read/${p.slug}` : `/creators/publications/${p.id}/edit`} className="font-semibold">{p.title}</Link>
                <div className="text-xs text-[var(--text-muted)] mt-1">
                  {p.status} · {p.category} · 👁 {fmt(p.view_count)} · 📖 {fmt(p.read_count)} · ❤️ {fmt(p.like_count)}
                  {typeof p.comment_count === 'number' ? ` · 💬 ${fmt(p.comment_count)}` : ''}{p.originality_status && p.originality_status !== 'unchecked' ? ` · originality: ${p.originality_status.replace(/_/g, ' ')}` : ''}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <Link href={`/creators/readers?work=${p.id}`} className={small}>Readers</Link>
                  <Link href={`/creators/publications/${p.id}/quiz`} className={small}>Quiz</Link>
                  <Link href={`/creators/publications/${p.id}/edit`} className={small}>Edit</Link>
                  <Link href={`/creators/publications/${p.id}/chapters`} className={small}>Chapters</Link>
                  {p.status === 'published' && <button onClick={() => share(`https://anyfreebook.com/read/${p.slug}`, p.id)} className={small}>{copied === p.id ? 'Copied' : 'Share'}</button>}
                  <button onClick={() => toggleStatus(p)} disabled={busy === p.id} className={small}>{busy === p.id ? '…' : p.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button onClick={() => remove(p)} disabled={busy === p.id} className={`${small} text-rose-300`}>Delete</button>
                </div>
              </div>
            ))}
            <h2 className="font-bold pt-2">Posts ({posts.length})</h2>
            {posts.length === 0 && empty('No articles, videos or files posted yet.')}
            {posts.map(p => (
              <Link key={p.id} href="/feed" className={`${card} block`}>
                <div className="font-semibold">{p.post_type === 'video' ? '🎬' : p.post_type === 'file' ? '📎' : '📝'} {p.title}</div>
                <div className="text-xs text-[var(--text-muted)] mt-1">{dayLabel(p.published_at)} · ❤️ {fmt(p.like_count)} · 💬 {fmt(p.comment_count)}</div>
              </Link>
            ))}
          </>
        )}

        {tab === 'Classes' && (
          <>
            <Link href="/classrooms/new" className="flex min-h-[44px] items-center justify-center rounded-xl accent-gradient text-sm font-bold">Host or schedule a class</Link>
            <h2 className="font-bold pt-2">Live and coming up</h2>
            {upcoming.length === 0 && empty('No class scheduled.')}
            {upcoming.map(classRow)}
            <h2 className="font-bold pt-2">Past classes</h2>
            {past.length === 0 && empty('None yet.')}
            {past.map(classRow)}
          </>
        )}

        {tab === 'Audience' && (
          <>
            <Link href="/creators/readers" className={`${card} block`}>
              <div className="font-semibold">👥 Your readers</div>
              <div className="text-xs text-[var(--text-muted)]">Reading time, progress, quiz scores, messages and set reading</div>
            </Link>
            <div className="grid grid-cols-2 gap-2">
              <Link href="/messages" className={`${card} text-sm font-semibold`}>✉️ Messages</Link>
              <Link href="/messages/groups" className={`${card} text-sm font-semibold`}>🎓 Study groups</Link>
            </div>
            <div className="text-xs text-[var(--text-muted)]">{fmt(stats.followerCount)} followers · {duration(stats.totalReadSeconds)} of verified reading in total</div>
            <h2 className="font-bold pt-2">Recent comments</h2>
            {comments.length === 0 && empty('No comments yet.')}
            {comments.map(c => (
              <Link key={c.id} href={`/read/${c.slug}`} className={`${card} block`}>
                <div className="text-xs text-[var(--text-muted)]">{c.who} on {c.work} · {dayLabel(c.at)}</div>
                <div className="text-sm break-words">{c.body}</div>
              </Link>
            ))}
          </>
        )}

        {tab === 'Earnings' && money && <Money />}

        {tab === 'Earnings' && !money && (
          <>
            <div className={card}>
              <div className="text-xs text-[var(--text-muted)]">Estimated earnings this month</div>
              <div className="text-4xl font-bold font-mono">${earnings.estimatedThisMonth.toFixed(2)}</div>
              <div className="text-xs text-[var(--text-muted)] mt-1">Lifetime estimate ${earnings.estimatedLifetime.toFixed(2)} · {config.pool_percentage}% creator pool · payouts from ${config.min_payout_usd}</div>
            </div>
            <div className={`${card} space-y-3`}>
              <div className="font-semibold text-sm">{earnings.qualified ? '✓ Qualified for payout this month' : 'To qualify'}</div>
              {meter('Verified reads this month', earnings.verifiedReadsThisMonth, config.monthly_read_threshold)}
              {meter('Followers', stats.followerCount, config.monthly_follower_threshold)}
            </div>
            <div className={card}>
              <div className="font-semibold">{tier.label} author</div>
              <div className="text-xs text-[var(--text-muted)]">{tier.perk}</div>
              <Link href="/creators" className="inline-block mt-2 text-xs font-semibold text-[var(--primary)]">All tiers and programme terms →</Link>
            </div>
          </>
        )}

        {(tab === 'Home' || tab === 'Classes') && places.length > 0 && (
          <div className={card}>
            <div className="font-semibold text-sm mb-1">Your institutions</div>
            {places.map(m => (
              <Link key={m.institution.id} href={`/institutions/${m.institution.slug}${m.role === 'student' ? '' : '/dashboard'}`} className="flex min-h-[40px] items-center justify-between text-sm">
                <span>{m.institution.name}</span><span className="text-xs text-[var(--text-muted)]">{m.role}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
