import Image from 'next/image';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getUnifiedFeed, getFollowedAuthorIds } from '@/lib/creators/feedServer';
import { AutoLoadMore } from '@/components/AutoLoadMore';
import { ShareButton } from '@/components/ShareSheet';
import { Icon } from '@/components/icons';
import { SponsorStrip } from '@/components/Sponsors';
import { placeholderGradient } from '@/lib/covers';
import { FeedPubActions, FeedPostActions } from '@/components/FeedPubActions';
import { FeedSnap } from '@/components/FeedSnap';
import { FollowButton } from '@/components/FollowButton';
import { LearnActions } from '@/components/learn/LearnActions';
import { TutorialVideo } from '@/components/learn/TutorialVideo';
import { Time } from '@/components/Time';
import { Briefs } from '@/components/Briefs';
import { PartnerSchools } from '@/components/PartnerSchools';
import { ReportMenu } from '@/components/ReportMenu';
import { getHiddenForMe } from '@/lib/moderation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  alternates: { canonical: '/feed' },
  robots: { index: false, follow: true },
  title: 'Feed — Live Classes, New Books & Updates from ANYFREEBOOK Authors',
  description: 'Live classrooms, newly published books and materials, articles and video updates from ANYFREEBOOK creators — the pulse of the platform.',
};


// Learn tab: the subjects a tutorial or lecture video can be filed under
const SUBJECTS = ['Education', 'Mathematics', 'Science', 'Languages', 'Business', 'Technology', 'Health', 'Skills'];

const PUB_TYPE_LABEL: Record<string, string> = {
  lecture_note: '📚 Lecture note', article: '📰 Article', journal: '🔬 Journal',
  licensed: '📜 Licensed work', authored: '✍️ New book', poetry: '🪶 Poetry',
  story: '📖 Story', guide: '🧭 Guide',
};

type Tab = 'foryou' | 'following' | 'community' | 'live' | 'learn';

const SIDE_LINKS = [
  { href: '/feed', label: 'Home' }, { href: '/explore', label: 'Explore' }, { href: '/audiobooks', label: 'Audiobooks' },
  { href: '/library', label: 'My library' }, { href: '/classrooms', label: 'Live classes' }, { href: '/messages', label: 'Messages' },
  { href: '/creators', label: 'Publish' }, { href: '/a', label: 'My A (soon)' }, { href: '/settings', label: 'Settings' },
];

export default async function FeedPage(props: { searchParams?: Promise<{ limit?: string; tab?: string; subject?: string; by?: string }> }) {
  const searchParams = await props.searchParams;
  // Pagination: ?limit grows by 30 as the reader nears the end (capped at 300)
  const limit = Math.min(300, Math.max(30, parseInt(searchParams?.limit || '30', 10) || 30));
  const tab: Tab = searchParams?.tab === 'following' ? 'following' : searchParams?.tab === 'live' ? 'live' : searchParams?.tab === 'community' ? 'community' : searchParams?.tab === 'learn' ? 'learn' : 'foryou';
  const subject = SUBJECTS.includes(searchParams?.subject || '') ? searchParams!.subject! : '';
  const [feed, followed] = await Promise.all([
    getUnifiedFeed(tab === 'following' ? 300 : limit),
    tab === 'following' ? getFollowedAuthorIds() : Promise.resolve(null),
  ]);
  // Leave out what this person has blocked or reported
  const hidden = await getHiddenForMe();
  const live = feed.live.filter(c => !hidden.blocked.has(c.host_id) && !hidden.reported.has(`class:${c.id}`));
  const soon = feed.soon.filter(c => !hidden.blocked.has(c.host_id) && !hidden.reported.has(`class:${c.id}`));
  const visible = feed.items.filter(i => i.kind === 'publication'
    ? !hidden.blocked.has(i.publication.author_id) && !hidden.reported.has(`publication:${i.publication.id}`)
    : !hidden.blocked.has(i.post.author_id) && !hidden.reported.has(`post:${i.post.id}`));
  const all = tab === 'live' ? []
    : tab === 'following'
      ? visible.filter(i => followed?.includes(i.kind === 'publication' ? i.publication.author_id : i.post.author_id))
      : tab === 'community' ? visible.filter(i => i.kind === 'post')
      : tab === 'learn' ? visible.filter(i => i.kind === 'post' && i.post.post_type === 'video' && (!subject || i.post.category === subject))
      : visible;
  const authorOf = (i: (typeof all)[number]) => i.kind === 'publication' ? { id: i.publication.author_id, a: i.publication.author } : { id: i.post.author_id, a: i.post.author };
  const faces = tab === 'following' ? Array.from(new Map(all.map(authorOf).filter(x => x.id && x.a).map(x => [x.id as string, x.a!.display_name || 'Author'])).entries()) : [];
  const by = faces.some(([id]) => id === searchParams?.by) ? searchParams!.by! : '';
  const items = by ? all.filter(i => authorOf(i).id === by) : all;
  const mayHaveMore = (tab === 'foryou' || tab === 'learn') && limit < 300 && feed.items.length >= limit;

  // Authors seen in the feed, for the desktop column
  const authors = Array.from(new Map(
    feed.items.map(i => (i.kind === 'publication' ? i.publication.author : i.post.author))
      .filter(x => !!x?.creator_handle)
      .map(x => [x!.creator_handle!, x!.display_name || x!.creator_handle!]),
  )).slice(0, 4);

  return (
    <div className="content-wrapper py-4 md:py-5">
      <div className="mx-auto max-w-2xl lg:max-w-6xl lg:grid lg:grid-cols-[190px_minmax(0,1fr)] xl:grid-cols-[190px_minmax(0,1fr)_280px] lg:gap-6">
        {/* Desktop navigation */}
        <nav aria-label="Shortcuts" className="hidden lg:block">
          <ul className="sticky top-32 space-y-1">
            {SIDE_LINKS.map(l => (
              <li key={l.href}><Link href={l.href} className="flex items-center min-h-[44px] px-3 rounded-xl text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]">{l.label}</Link></li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <h1 className="sr-only">Community</h1>
          {(tab === 'foryou' || tab === 'following') && <Briefs />}
          {tab === 'foryou' && <PartnerSchools />}
          {faces.length > 0 && (
            <nav aria-label="Authors you follow" className="scrollbar-none mb-2 flex gap-3 overflow-x-auto py-1">
              {[['', 'All'] as [string, string], ...faces].map(([id, name]) => (
                <Link key={id || 'all'} href={id ? `/feed?tab=following&by=${id}` : '/feed?tab=following'} aria-current={by === id ? 'true' : undefined}
                  className={`flex w-11 flex-shrink-0 flex-col items-center gap-1 text-[10px] ${by === id ? 'font-bold text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-secondary)] text-xs font-bold text-[var(--text)] ring-[#b8933f] ${by === id ? 'ring-2' : 'ring-1'}`}>{id ? name.slice(0, 1).toUpperCase() : '★'}</span>
                  <span className="w-full truncate text-center">{name.split(' ')[0]}</span>
                </Link>
              ))}
            </nav>
          )}

      {tab === 'learn' && (
        <div className="mb-4">
          <div className="flex items-center justify-between gap-3">
            <p className="hidden sm:block text-sm text-[var(--text-muted)]">Tutorials and lecture videos from our authors.</p>
          </div>
          <div className="scrollbar-none mt-2 flex gap-4 overflow-x-auto pb-1" role="group" aria-label="Subject">
            {['', ...SUBJECTS].map(s => (
              <Link key={s || 'all'} href={s ? `/feed?tab=learn&subject=${s}` : '/feed?tab=learn'} aria-current={subject === s ? 'true' : undefined}
                className={`flex-shrink-0 inline-flex items-center min-h-[36px] border-b-2 px-1 text-[13px] ${subject === s ? 'border-[#b8933f] font-bold text-[var(--text)]' : 'border-transparent font-medium text-[var(--text-muted)]'}`}>{s || 'All'}</Link>
            ))}
          </div>
        </div>
      )}

      {/* 🔴 Live public classrooms — pinned, TikTok-Live style */}
      {tab !== 'following' && tab !== 'learn' && live.length > 0 && (
        <div className="space-y-3 mb-4">
          {live.map(c => (
            <Link key={c.id} href={`/class/${c.room_code}`} className="block rounded-2xl overflow-hidden border-2 border-red-500/50 bg-gradient-to-r from-red-500/10 to-transparent hover:shadow-lg transition-all">
              <div className="p-4 flex items-center gap-3">
                <span className="relative flex-shrink-0 w-12 h-12 rounded-full bg-gradient-to-br from-red-500 to-rose-600 flex items-center justify-center text-2xl">
                  🎓
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-red-500 border-2 border-[var(--surface)] animate-pulse" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[9px] font-bold uppercase">Live</span>
                    <span className="text-[11px] text-[var(--text-muted)]">👥 {c.peak_attendance} watching</span>
                  </div>
                  <h2 className="font-bold text-[var(--text)] truncate mt-0.5">{c.title}</h2>
                  <p className="text-[11px] text-[var(--text-muted)]">{c.host?.display_name || 'Author'} is teaching live{c.publication ? ` · 📖 ${c.publication.title}` : ''}</p>
                </div>
                <span className="flex-shrink-0 px-4 py-2 rounded-xl bg-red-500 text-white text-xs font-bold">Join →</span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Upcoming classes strip */}
      {tab !== 'following' && tab !== 'learn' && soon.length > 0 && (
        <div className="mb-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">🗓 Classes starting soon</h2>
            <Link href="/classrooms" className="text-[11px] text-[var(--primary)] hover:underline">All classes →</Link>
          </div>
          <div className="space-y-2">
            {soon.map(c => (
              <Link key={c.id} href={`/class/${c.room_code}`} className="flex items-center justify-between gap-3 text-sm hover:text-[var(--primary)] transition-colors">
                <span className="truncate text-[var(--text)]">{c.title}</span>
                <span className="flex-shrink-0 text-xs font-semibold text-[var(--primary)]"><Time iso={c.scheduled_at} mode="when" /></span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {tab === 'live' ? (
        live.length === 0 && soon.length === 0 && <p className="py-8 text-center text-[var(--text-muted)]">No classes are live or starting soon. <Link href="/classrooms" className="text-[var(--primary)] font-semibold">See all classes</Link></p>
      ) : items.length === 0 ? (
        <div className="text-center py-8">
          <p className="text-lg font-medium text-[var(--text-secondary)]">
            {tab === 'learn' ? 'No tutorials here yet' : tab !== 'following' ? 'Nothing in the feed yet' : followed === null ? 'Sign in to see the authors you follow' : 'Nothing from authors you follow yet'}
          </p>
          {tab === 'following' && <Link href={followed === null ? '/login?redirect=/feed' : '/feed'} className="inline-flex items-center min-h-[44px] mt-5 px-6 rounded-xl accent-gradient text-sm font-semibold">
            {followed === null ? 'Sign in' : 'Find authors in For you'}
          </Link>}
        </div>
      ) : (
        <FeedSnap>
          {items.map(item => {
            if (item.kind === 'publication') {
              const pub = item.publication;
              return (
                <article key={`pub-${pub.id}`} className="feed-card flex flex-col overflow-hidden">
                  <div className="px-1 pt-2 flex items-center gap-2.5">
                    <div className="accent-gradient w-8 h-8 rounded-full p-[1.5px] flex-shrink-0"><div className="w-full h-full rounded-full bg-[var(--surface)] flex items-center justify-center text-[var(--text)] font-bold">
                      {(pub.author?.display_name || 'A').slice(0, 1).toUpperCase()}
                    </div></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        {pub.author?.creator_handle ? (
                          <Link href={`/author/${pub.author.creator_handle}`} className="truncate text-[13px] font-semibold text-[var(--text)] hover:text-[var(--primary)]">{pub.author.display_name || 'Author'}</Link>
                        ) : (
                          <span className="truncate text-[13px] font-semibold text-[var(--text)]">{pub.author?.display_name || 'Author'}</span>
                        )}
                        {pub.author_id && <FollowButton authorId={pub.author_id} initialFollowers={0} plain />}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">{(PUB_TYPE_LABEL[pub.publication_type || ''] || 'Publication').replace(/^[^A-Za-z]+/, '')} · <Time iso={pub.published_at} mode="post" /></div>
                    </div>
                    {pub.author_id && <ReportMenu kind="publication" id={pub.id} ownerId={pub.author_id} ownerName={pub.author?.display_name || 'this author'} />}
                  </div>
                  <Link href={`/read/${pub.slug}`} className="flex-1 min-h-0 flex flex-col items-center text-center lg:flex-none lg:flex-row lg:items-start lg:text-left gap-2 lg:gap-4 px-1 py-2">
                    <span className={`relative flex-1 min-h-0 aspect-[2/3] lg:flex-none lg:aspect-auto lg:w-24 lg:h-36 overflow-hidden rounded-r-lg rounded-l-sm bg-gradient-to-br ${placeholderGradient(pub.title)} shadow-book`}>
                      {pub.cover_url
                        ? <Image src={pub.cover_url} alt="" fill sizes="96px" className="object-cover object-top" />
                        : <span className="absolute inset-0 flex items-end p-2 font-serif-title text-xs font-bold line-clamp-4">{pub.title}</span>}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-serif-title text-base font-bold leading-snug text-[var(--text)] line-clamp-2 lg:line-clamp-3">{pub.title}</span>
                      {pub.description && <span className="block mt-0.5 text-[13px] text-[var(--text-muted)] line-clamp-1 lg:mt-1.5 lg:line-clamp-3">{pub.description}</span>}
                    </span>
                  </Link>
                  <div className="px-1 flex justify-center">
                    <Link href={`/read/${pub.slug}`} className="accent-gradient flex w-full max-w-[220px] items-center justify-center min-h-[40px] rounded-full text-sm font-semibold">Read free</Link>
                  </div>
                  <FeedPubActions
                    publicationId={pub.id}
                    slug={pub.slug}
                    title={pub.title}
                    initialLikes={pub.like_count}
                    commentCount={pub.comment_count}
                    viewCount={pub.view_count}
                  />
                </article>
              );
            }

            const post = item.post;
            if (tab === 'learn' && post.video_url) {
              const yt = post.video_url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/)?.[1];
              const poster = post.cover_url || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null);
              const mine = post.video_url.includes('/tutorial-videos/');
              return (
                <article key={`post-${post.id}`} className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-black lg:mx-auto lg:aspect-[9/14] lg:max-w-sm max-lg:aspect-auto">
                  <TutorialVideo src={post.video_url} poster={poster} title={post.title} linkOut={!mine} />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 pb-5 pt-24 pr-16">
                    <p className="text-base font-bold text-white">{post.author?.creator_handle ? `@${post.author.creator_handle}` : post.author?.display_name || 'Author'}</p>
                    <h2 className="mt-1 line-clamp-2 text-base font-semibold leading-snug text-white">{post.title}</h2>
                    {post.body && <p className="mt-1 line-clamp-2 text-xs text-white/80">{post.body}</p>}
                    <span className="mt-2 inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur">{post.category}</span>
                  </div>
                  <div className="absolute bottom-6 right-1 z-10 flex flex-col items-center gap-1 text-[11px] font-semibold text-white">
                    {post.author?.creator_handle
                      ? <Link href={`/author/${post.author.creator_handle}`} aria-label={`${post.author.display_name || 'Author'}'s page`} className="accent-gradient mb-1 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white text-base font-bold">{(post.author.display_name || 'A').slice(0, 1).toUpperCase()}</Link>
                      : <span className="accent-gradient mb-1 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white text-base font-bold">{(post.author?.display_name || 'A').slice(0, 1).toUpperCase()}</span>}
                    <LearnActions postId={post.id} likes={post.like_count} comments={post.comment_count} />
                    <ShareButton path="/feed?tab=learn" title={post.title} className="flex min-h-[44px] min-w-[44px] items-center justify-center"><Icon name="share" size={26} /></ShareButton>
                    <ReportMenu kind="post" id={post.id} ownerId={post.author_id} ownerName={post.author?.display_name || 'this author'} />
                  </div>
                </article>
              );
            }
            return (
              <article key={`post-${post.id}`} className="feed-card flex flex-col overflow-hidden">
                <div className="px-1 py-2 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full accent-gradient flex items-center justify-center font-bold text-sm flex-shrink-0">
                    {(post.author?.display_name ||'A').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      {post.author?.creator_handle ? (
                        <Link href={`/author/${post.author.creator_handle}`} className="truncate text-[13px] font-semibold text-[var(--text)] hover:text-[var(--primary)]">
                          {post.author.display_name || 'Author'}
                        </Link>
                      ) : (
                        <span className="truncate text-[13px] font-semibold text-[var(--text)]">{post.author?.display_name || 'Author'}</span>
                      )}
                      {post.author_id && <FollowButton authorId={post.author_id} initialFollowers={0} plain />}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]"><Time iso={post.published_at} mode="post" /> · {post.category}</div>
                  </div>
                  <ReportMenu kind="post" id={post.id} ownerId={post.author_id} ownerName={post.author?.display_name || 'this author'} />
                </div>

                <h2 className="px-1 text-[15px] font-bold text-[var(--text)] leading-snug">{post.title}</h2>

                {post.body && (
                  <p className="px-1 mt-1 text-[13px] text-[var(--text-secondary)] leading-relaxed line-clamp-2 lg:line-clamp-4 lg:flex-none">{post.body}</p>
                )}

                {post.cover_url && !post.video_url && (
                  <Image src={post.cover_url} alt={post.title} width={672} height={320} className="w-full mt-2 flex-1 min-h-0 rounded-xl lg:flex-none lg:max-h-80 object-cover" />
                )}

                {post.video_url && (() => {
                  const yt = post.video_url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/)?.[1];
                  const poster = post.cover_url || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null);
                  return (
                    <div className="relative mt-2 w-full overflow-hidden rounded-xl bg-black max-lg:min-h-[180px] max-lg:flex-1 lg:aspect-video">
                      <TutorialVideo src={post.video_url} poster={poster} title={post.title} linkOut={!post.video_url.includes('/tutorial-videos/')} />
                    </div>
                  );
                })()}

                {post.file_url && (
                  <div className="px-1 mt-2">
                    <a href={post.file_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--primary-light)] text-[var(--primary)] text-xs font-semibold hover:opacity-90">
                      📎 Open attached file
                    </a>
                  </div>
                )}

                <FeedPostActions postId={post.id} title={post.title} initialLikes={post.like_count} commentCount={post.comment_count} viewCount={post.view_count} />
              </article>
            );
          })}
          {mayHaveMore && <AutoLoadMore href={`/feed?limit=${limit + 30}`} />}
          {!mayHaveMore && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">
              <p className="text-base font-semibold text-[var(--text)]">{tab === 'learn' ? 'That is every tutorial for now' : 'You are all caught up'}</p>
              <p className="max-w-xs text-sm text-[var(--text-muted)]">{tab === 'learn' ? 'New tutorials will appear here.' : 'New posts from authors will appear here.'}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {tab !== 'learn' && <Link href="/feed?tab=learn" className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] px-5 text-sm font-semibold text-[var(--text-secondary)]">See tutorials</Link>}
              </div>
            </div>
          )}
        </FeedSnap>
      )}
        </div>

        {/* Desktop side column */}
        <aside className="hidden xl:block">
          <div className="sticky top-32 space-y-4">
            <section className="premium-card rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
              <h2 className="text-sm font-bold text-[var(--text)] mb-2">Live classes</h2>
              {[...live, ...soon].slice(0, 3).map(c => (
                <Link key={c.id} href={`/class/${c.room_code}`} className="block py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--primary)] line-clamp-1">{c.title}</Link>
              ))}
              {live.length + soon.length === 0 && <Link href="/classrooms" className="text-sm text-[var(--primary)] font-semibold">Browse classes</Link>}
            </section>
            {authors.length > 0 && (
              <section className="premium-card rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4">
                <h2 className="text-sm font-bold text-[var(--text)] mb-2">Authors to explore</h2>
                {authors.map(([handle, name]) => (
                  <Link key={handle} href={`/author/${handle}`} className="flex items-center gap-2.5 min-h-[44px] text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--primary)]">
                    <span className="w-8 h-8 rounded-full bg-[#050F26] text-white text-xs flex items-center justify-center">{name.slice(0, 1).toUpperCase()}</span>
                    <span className="truncate">{name}</span>
                  </Link>
                ))}
              </section>
            )}
            <SponsorStrip offset={4} />
          </div>
        </aside>
      </div>
    </div>
  );
}
