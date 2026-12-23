'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { deletePublication, updatePublication } from '@/lib/creators/client';
import { Sparkline } from '@/components/ui/Sparkline';
import type { Publication, ProgramConfig, CreatorTier } from '@/lib/creators/types';
import type { EarningsEstimate } from '@/lib/creators/earnings';

interface Props {
  handle: string | null;
  displayName: string | null;
  pubs: Publication[];
  stats: { totalViews: number; totalReads: number; totalReadSeconds: number; totalLikes: number; followerCount: number };
  earnings: EarningsEstimate;
  tier: CreatorTier;
  config: ProgramConfig;
  dailyReads: { day: string; count: number }[];
}

function fmt(n: number) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return n.toLocaleString();
}

export function DashboardClient({ handle, displayName, pubs, stats, earnings, tier, config, dailyReads }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();

  const published = pubs.filter(p => p.status === 'published');
  const drafts = pubs.filter(p => p.status === 'draft');
  const hoursRead = (stats.totalReadSeconds / 3600).toFixed(1);
  const progressPct = Math.min(100, (earnings.verifiedReadsThisMonth / config.monthly_read_threshold) * 100);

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

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Ambient glow background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-transparent rounded-full blur-3xl" />
        <div className="absolute top-1/2 -right-32 w-[400px] h-[400px] bg-transparent rounded-full blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 w-[500px] h-[300px] bg-transparent rounded-full blur-3xl" />
      </div>

      <div className="relative px-4 md:px-8 py-5 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.25em] text-[var(--primary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Creator Studio {refreshing && <span className="text-[var(--text-muted)] normal-case tracking-normal">· syncing…</span>}
            </div>
            <h1 className="text-2xl md:text-3xl font-display font-bold mt-1">
              {displayName || 'Author'}
            </h1>
            {handle && (
              <Link href={`/author/${handle}`} className="text-sm text-[var(--primary)] hover:opacity-80 transition-colors">
                anyfreebook.com/author/{handle} ↗
              </Link>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className={`px-3 py-1.5 rounded-full text-xs font-bold text-white whitespace-nowrap bg-gradient-to-r ${tier.color}`}>
              {tier.label} Author
            </span>
            <Link
              href="/creators/readers"
              className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-[var(--text)] text-sm font-bold hover:bg-[var(--surface-hover)] transition-all"
            >
              👥 Your readers
            </Link>
            <Link
              href="/classrooms/new"
              className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-[var(--text)] text-sm font-bold hover:bg-[var(--surface-hover)] transition-all"
            >
              🎓 Host a class
            </Link>
            <Link
              href="/creators/new"
              className="group px-5 py-2.5 rounded-xl accent-gradient text-sm font-bold hover:-translate-y-0.5 transition-all"
            >
              + New work
            </Link>
          </div>
        </header>

        {/* Earnings hero */}
        <section className="relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 md:p-8">
          <div className="absolute top-0 right-0 w-64 h-64 bg-transparent rounded-full blur-3xl" aria-hidden />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--primary)] font-semibold">Estimated earnings · this month</div>
              <div className="mt-2 text-5xl md:text-6xl font-bold font-mono text-[var(--text)]">
                ${earnings.estimatedThisMonth.toFixed(2)}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-2">
                Lifetime est. ${earnings.estimatedLifetime.toFixed(2)} · {config.pool_percentage}% creator pool · payouts from ${config.min_payout_usd}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--primary)] font-semibold">Verified reads · month</div>
              <div className="text-3xl font-bold font-mono mt-1">{fmt(earnings.verifiedReadsThisMonth)}</div>
            </div>
          </div>

          {dailyReads.some(d => d.count > 0) && (
            <div className="relative mt-5">
              <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--primary)] font-semibold mb-1.5">Reads — last 30 days</div>
              <Sparkline values={dailyReads.map(d => d.count)} color="#34d399" height={48} />
            </div>
          )}

          {/* Qualification meters — both reads AND followers must clear the bar */}
          <div className="relative mt-6 space-y-4">
            <div>
              <div className="flex justify-between text-[11px] text-[var(--text-muted)] mb-1.5">
                <span className={earnings.readsToThreshold === 0 ? 'text-[var(--success)] font-semibold' : ''}>
                  {earnings.readsToThreshold === 0 ? '✓ Verified reads target met' : `${fmt(earnings.readsToThreshold)} more verified reads needed`}
                </span>
                <span className="font-mono">{fmt(stats.totalReads)} / {fmt(config.monthly_read_threshold)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${earnings.readsToThreshold === 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-300' : 'accent-gradient'}`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[var(--text-muted)] mb-1.5">
                <span className={earnings.followersToThreshold === 0 ? 'text-[var(--success)] font-semibold' : ''}>
                  {earnings.followersToThreshold === 0 ? '✓ Readers target met' : `${fmt(earnings.followersToThreshold)} more readers needed`}
                </span>
                <span className="font-mono">{fmt(stats.followerCount)} / {fmt(config.monthly_follower_threshold)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${earnings.followersToThreshold === 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-300' : 'accent-gradient'}`}
                  style={{ width: `${Math.min(100, (stats.followerCount / config.monthly_follower_threshold) * 100)}%` }}
                />
              </div>
            </div>
            {earnings.qualified && (
              <p className="text-xs text-[var(--success)] font-semibold">✓ Fully qualified for payout this month — min. ${config.min_payout_usd} to cash out</p>
            )}
          </div>
        </section>

        {/* Stats grid */}
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Labels must match the fields behind them: totalViews is publications.
              view_count, totalReads is read_count (verified reads only), and
              followerCount is author_follows — not "readers". */}
          <Stat label="Followers" value={fmt(stats.followerCount)} accent="text-[var(--primary)]" />
          <Stat label="Likes" value={fmt(stats.totalLikes)} accent="text-[var(--text)]" />
          <Stat label="Views" value={fmt(stats.totalViews)} accent="text-[var(--text)]" />
          <Stat label="Verified reads" value={fmt(stats.totalReads)} accent="text-[var(--text)]" />
          <Stat label="Hours read" value={hoursRead} accent="text-[var(--text)]" />
          <Stat label="Published" value={String(published.length)} accent="text-[var(--primary)]" />
        </section>

        {/* Publications */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">Your works</h2>
            {drafts.length > 0 && <span className="text-xs text-[var(--text-muted)]">{drafts.length} draft{drafts.length !== 1 ? 's' : ''}</span>}
          </div>

          {pubs.length === 0 ? (
            <div className="text-center py-8 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface)]">
              <p className="text-5xl mb-3">✨</p>
              <p className="font-semibold text-[var(--text)]">Your studio is ready</p>
              <p className="text-sm text-[var(--text-muted)] mt-1 mb-5">Publish your first work and start building readers and earnings.</p>
              <Link href="/creators/new" className="inline-flex px-6 py-3 rounded-xl accent-gradient text-sm font-bold transition-all">
                Write your first publication
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {[...published, ...drafts].map(p => (
                <div
                  key={p.id}
                  className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] hover:border-[var(--primary)] transition-all p-4 flex flex-wrap items-center gap-4"
                >
                  <div className={`w-1 self-stretch rounded-full ${p.status === 'published' ? 'bg-gradient-to-b from-emerald-400 to-teal-500' : 'bg-[var(--bg-secondary)]'}`} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={p.status === 'published' ? `/read/${p.slug}` : `/creators/publications/${p.id}/edit`}
                        className="font-semibold hover:opacity-80 transition-colors truncate"
                      >
                        {p.title}
                      </Link>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${p.status === 'published' ? 'bg-[var(--bg-secondary)] text-[var(--success)]' : 'bg-[var(--bg-secondary)] text-[var(--success)]'}`}>
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)] mt-1 font-mono">
                      <span>{p.category}</span>
                      <span>👁 {fmt(p.view_count)}</span>
                      <span>📖 {fmt(p.read_count)}</span>
                      <span>❤️ {fmt(p.like_count)}</span>
                      {typeof p.comment_count === 'number' && <span>💬 {fmt(p.comment_count)}</span>}
                    </div>
                  </div>
                  <div className="flex w-full flex-wrap items-center gap-1.5 md:w-auto md:flex-shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                    <Link href={`/creators/readers?work=${p.id}`} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors">
                      Readers
                    </Link>
                    <Link href={`/creators/publications/${p.id}/quiz`} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors">
                      Quiz
                    </Link>
                    <Link href={`/creators/publications/${p.id}/edit`} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors">
                      Edit
                    </Link>
                    <Link href={`/creators/publications/${p.id}/chapters`} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors">
                      Chapters
                    </Link>
                    <button onClick={() => toggleStatus(p)} disabled={busy === p.id} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors disabled:opacity-40">
                      {busy === p.id ? '…' : p.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                    <button onClick={() => remove(p)} disabled={busy === p.id} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-500/15 transition-colors disabled:opacity-40">
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Tier + growth strip */}
        <section className="grid md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full bg-gradient-to-br ${tier.color} shadow-lg`} />
              <div>
                <div className="font-bold">{tier.label} tier</div>
                <div className="text-xs text-[var(--text-muted)]">{tier.perk}</div>
              </div>
            </div>
            <Link href="/creators" className="inline-block mt-3 text-xs font-semibold text-[var(--primary)] hover:opacity-80">
              See all tiers & program terms →
            </Link>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
            <div className="font-bold">Grow faster</div>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              Share your author page after every new work — your readers get your publications in their feed, and every verified read moves you up the payout meter.
            </p>
            {handle && (
              <button
                onClick={() => { navigator.clipboard.writeText(`https://anyfreebook.com/author/${handle}`); }}
                className="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                Copy author link
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-subtle)] hover:-translate-y-0.5 transition-all p-4">
      <div className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-muted)] font-semibold">{label}</div>
      <div className={`text-2xl font-bold font-mono mt-1 ${accent}`}>{value}</div>
    </div>
  );
}
