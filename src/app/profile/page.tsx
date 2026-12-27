'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { createClient } from '@/lib/supabase/client';
import { MyProfileImages } from '@/components/profile/MyProfileImages';
import { ActivityTimeline } from '@/components/ActivityTimeline';
import { placeholderGradient } from '@/lib/covers';
import { listMyInstitutions, type Institution, type InstitutionMember } from '@/lib/institutions/client';

type Tab = 'activity' | 'wishlist' | 'favorites' | 'history' | 'stats';

interface StoredInteraction {
  book_id: string;
  book_title: string | null;
  book_author: string | null;
  book_slug: string | null;
  action: string;
  created_at: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A readable date built from UTC parts only. toLocaleDateString() and
 * getFullYear() depend on the viewer's timezone, so the server and the browser
 * can render different strings for the same value — this never does.
 */
function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * A Google sign-in comes back to /profile (the OAuth callback URL is fixed to
 * ?next=/profile), so the login page stashes the intended destination here.
 */
const PENDING_REDIRECT_KEY = 'afb_login_redirect';

export default function ProfilePage() {
  const router = useRouter();
  const { user, profile, loading, signOut } = useAuth();
  const supabase = createClient();
  const [activeTab, setActiveTab] = useState<Tab>('activity');
  const [interactions, setInteractions] = useState<StoredInteraction[]>([]);
  const [copied, setCopied] = useState(false);
  const [goal, setGoal] = useState(3);
  useEffect(() => { const g = Number(localStorage.getItem('afb_week_goal')); if (g >= 1 && g <= 20) setGoal(g); }, []);
  const changeGoal = () => { const next = goal >= 10 ? 1 : goal + 1; setGoal(next); try { localStorage.setItem('afb_week_goal', String(next)); } catch { /* ignore */ } };
  const [institutions, setInstitutions] = useState<(InstitutionMember & { institution: Institution })[]>([]);

  useEffect(() => {
    if (!loading && !user) router.push('/login');
  }, [loading, user, router]);

  useEffect(() => {
    if (user) listMyInstitutions().then(setInstitutions);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('book_interactions')
      .select('book_id, book_title, book_author, book_slug, action, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => setInteractions(data || []));
  }, [user, supabase]);

  useEffect(() => {
    if (!user) return;
    let target: string | null = null;
    try {
      const raw = localStorage.getItem(PENDING_REDIRECT_KEY);
      if (raw) {
        localStorage.removeItem(PENDING_REDIRECT_KEY);
        const saved = JSON.parse(raw);
        // Only a fresh, plain internal path is honoured — never an off-site URL.
        if (saved && typeof saved.path === 'string' && Date.now() - Number(saved.at) < 15 * 60 * 1000) {
          const path = saved.path.trim();
          if (path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\') && !path.includes('://')) {
            target = path;
          }
        }
      }
    } catch {}
    if (target) router.replace(target);
  }, [user, router]);

  if (loading || !user) {
    return (
      <div className="content-wrapper py-10 text-center text-[var(--text-muted)]">
        Loading...
      </div>
    );
  }

  const wishlisted = interactions.filter(i => i.action === 'wishlisted');
  const favorited = interactions.filter(i => i.action === 'favorited');
  const liked = interactions.filter(i => i.action === 'liked');
  // weekly goal: books liked, saved or favourited in the last 7 days, against a goal the reader picks
  const weekAgo = Date.now() - 7 * 864e5;
  const thisWeek = new Set(interactions.filter(i => new Date(i.created_at).getTime() > weekAgo).map(i => i.book_id)).size;

  const tabs: { id: Tab; label: string; icon: string; count: number }[] = [
    { id: 'activity', label: 'Activity', icon: '🕓', count: 0 },
    { id: 'wishlist', label: 'Wishlist', icon: '📚', count: wishlisted.length },
    { id: 'favorites', label: 'Favorites', icon: '⭐', count: favorited.length },
    { id: 'history', label: 'Liked', icon: '❤️', count: liked.length },
    { id: 'stats', label: 'Stats', icon: '📊', count: 0 },
  ];

  const currentBooks = activeTab === 'wishlist' ? wishlisted : activeTab === 'favorites' ? favorited : liked;

  const referralLink = profile?.referral_code
    ? `https://anyfreebook.com/login?ref=${profile.referral_code}`
    : null;

  const copyReferralLink = () => {
    if (!referralLink) return;
    navigator.clipboard.writeText(referralLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayName = profile?.display_name || user.email?.split('@')[0] || 'Reader';

  return (
    <div className="content-wrapper py-5">
      <div className="mb-4 empty:hidden">
        <MyProfileImages userId={user.id} fallback={displayName[0].toUpperCase()} />
      </div>

      {/* Profile header */}
      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-24 h-24 rounded-full p-[3px] accent-gradient">
          <div className="w-full h-full rounded-full overflow-hidden bg-[var(--surface)] flex items-center justify-center text-4xl font-serif-title font-bold text-[var(--text)]">
            {profile?.avatar_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
              : displayName[0].toUpperCase()}
          </div>
        </div>
        <h1 className="mt-3 text-xl font-display font-bold text-[var(--text)]">{displayName}</h1>
        {profile?.creator_handle && <p className="text-sm text-[var(--text-muted)]">@{profile.creator_handle}</p>}
        <dl className="mt-3 flex gap-6">
          {[[liked.length, 'liked'], [wishlisted.length, 'saved'], [favorited.length, 'favourites']].map(([v, l]) => (
            <div key={l as string} className="flex flex-col-reverse items-center">
              <dt className="text-xs text-[var(--text-muted)]">{l}</dt>
              <dd className="text-lg font-bold text-[var(--text)]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex gap-2">
          <a href="/settings" className="min-h-[40px] px-5 inline-flex items-center rounded-full accent-gradient text-sm font-semibold">Settings</a>
          {profile?.creator_handle && <a href={`/author/${profile.creator_handle}`} className="min-h-[40px] px-5 inline-flex items-center whitespace-nowrap rounded-full bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text)]">Public page</a>}
          <button onClick={() => signOut()} className="min-h-[40px] px-4 whitespace-nowrap rounded-full bg-[var(--bg-secondary)] text-sm font-semibold text-[var(--text-secondary)]">Sign out</button>
        </div>
      </div>

      {/* weekly goal */}
      <div className="flat-m mb-4 p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)]">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-bold text-[var(--text)]">This week: {Math.min(thisWeek, goal)} of {goal} books</p>
          <button type="button" onClick={changeGoal} className="text-xs font-semibold text-[var(--primary)]" aria-label={`Weekly goal is ${goal} books. Tap to change`}>Goal: {goal} ✎</button>
        </div>
        <div className="h-2.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
          <div className="h-full rounded-full accent-gradient transition-[width] duration-500" style={{ width: `${Math.min(100, (thisWeek / goal) * 100)}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-[var(--text-muted)]">{thisWeek >= goal ? 'Goal reached — well done! 🎉' : 'Like, save or favourite books you read to count them.'}</p>
      </div>

      {/* Publish & Earn — the creator entry point lives here once signed in */}
      <a
        href={profile?.is_creator ? '/creators/dashboard' : '/creators'}
        className="flat-m block mb-4 p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-4 flex-wrap"
      >
        <div>
          <p className="text-sm font-bold text-[var(--text)]">{profile?.is_creator ? '✍️ Your Creator Studio' : '💸 Publish & Earn'}</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {profile?.is_creator
              ? 'Manage your works, host classes, track reads and earnings'
              : 'Publish your books and notes free — earn from every verified read'}
          </p>
        </div>
        <span className="px-4 py-2 rounded-full accent-gradient text-sm font-semibold flex-shrink-0">
          {profile?.is_creator ? 'Open studio →' : 'Get started →'}
        </span>
      </a>

      {/* My institutions */}
      {institutions.length > 0 ? (
        <div className="mb-4 space-y-2">
          {institutions.map(m => (
            <a
              key={m.institution.id}
              href={['owner', 'admin', 'teacher'].includes(m.role) ? `/institutions/${m.institution.slug}/dashboard` : `/institutions/${m.institution.slug}`}
              className="flat-m block p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-sm font-bold text-[var(--text)]">🏛 {m.institution.name}</p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 capitalize">{m.role} · {m.institution.member_count} members</p>
              </div>
              <span className="text-xs font-semibold text-[var(--primary)] flex-shrink-0">
                {['owner', 'admin', 'teacher'].includes(m.role) ? 'Dashboard →' : 'View →'}
              </span>
            </a>
          ))}
        </div>
      ) : profile?.is_creator && (
        <a href="/institutions/new" className="flat-m block mb-4 p-4 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="text-sm font-bold text-[var(--text)]">🏛 Run a school or library?</p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">Manage classes, assign reading, and publish under your institution — free.</p>
          </div>
          <span className="text-xs font-semibold text-[var(--primary)] flex-shrink-0">Add your institution →</span>
        </a>
      )}

      {/* Referral card */}
      {referralLink && (
        <div className="mb-8 p-4 rounded-2xl bg-gradient-to-r from-[var(--gradient-start)]/10 to-[var(--gradient-end)]/10 border border-[var(--primary)]/20 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">🎁 Invite friends, climb the tiers</p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">Your referral link: <code className="text-[var(--primary)]">{referralLink}</code></p>
          </div>
          <button
            onClick={copyReferralLink}
            className="px-4 py-2 rounded-lg accent-gradient text-sm font-semibold transition-all flex-shrink-0"
          >
            {copied ? '✓ Copied!' : 'Copy Link'}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[var(--border-subtle)] overflow-x-auto no-scrollbar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`relative flex shrink-0 whitespace-nowrap items-center gap-1.5 px-3 sm:px-4 min-h-[44px] text-sm font-semibold transition-colors ${
              activeTab === tab.id ? 'text-[var(--text)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {tab.label}
            {activeTab === tab.id && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-full accent-gradient" />}
            {tab.count > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--bg-secondary)]">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {activeTab === 'activity' ? (
        <ActivityTimeline userId={user.id} />
      ) : activeTab === 'stats' ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Books read', value: String(liked.length), icon: '📖' },
            { label: 'Wishlisted', value: String(wishlisted.length), icon: '📚' },
            { label: 'Favorites', value: String(favorited.length), icon: '⭐' },
            { label: 'Member since', value: formatDate(profile?.created_at), icon: '🗓️' },
          ].map(stat => (
            <div key={stat.label} className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] text-center">
              <span className="text-2xl block mb-1">{stat.icon}</span>
              <p className="text-2xl font-display font-bold gradient-text">{stat.value}</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">{stat.label}</p>
            </div>
          ))}
        </div>
      ) : currentBooks.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
          {currentBooks.map(item => (
            <a key={item.book_id} href={item.book_slug ? `/book/${item.book_slug}` : '#'} className="group block">
              <span className={`relative block aspect-[2/3] overflow-hidden rounded-r-lg rounded-l-sm border-l-[3px] border-[var(--primary)] bg-gradient-to-br ${placeholderGradient(item.book_title || 'Untitled')} shadow-book group-hover:-translate-y-1 transition-transform`}>
                <span className="absolute inset-0 flex items-end p-2 font-serif-title text-xs font-bold text-white line-clamp-5">{item.book_title || 'Untitled'}</span>
              </span>
              <span className="block mt-1.5 text-[11px] text-[var(--text-muted)] line-clamp-1">{item.book_author}</span>
            </a>
          ))}
        </div>
      ) : (
        <div className="text-center py-10">
          <p className="text-5xl mb-4">{tabs.find(t => t.id === activeTab)?.icon}</p>
          <p className="text-lg font-medium text-[var(--text-secondary)]">
            No {activeTab === 'history' ? 'liked books' : activeTab} yet
          </p>
          <p className="text-sm text-[var(--text-muted)] mt-2">
            Start exploring to build your personal library.
          </p>
          <a href="/explore" className="inline-flex mt-4 px-6 py-2.5 rounded-xl accent-gradient text-sm font-semibold shadow-md">
            Browse books
          </a>
        </div>
      )}
    </div>
  );
}
