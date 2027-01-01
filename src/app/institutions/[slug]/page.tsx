import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getInstitutionBySlug, getInstitutionPublications, getInstitutionClassrooms, getMyRole } from '@/lib/institutions/server';
import { getBanner } from '@/lib/creators/server';
import { InstitutionJoin } from './JoinAndMembers';
import { PublicView } from './PublicView';
import { cardClass } from '@/lib/ui';

const TYPE_LABEL: Record<string, string> = {
  school: '🏫 School', university: '🎓 University', library: '📚 Library', ngo: '🤝 NGO', other: '🏢 Organization',
};

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const institution = await getInstitutionBySlug(params.slug);
  if (!institution) return {};
  return {
    title: `${institution.name} — ANYFREEBOOK`,
    description: institution.description || `${institution.name} on ANYFREEBOOK — free books, classes, and reading programs.`,
  };
}

export default async function InstitutionProfilePage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const institution = await getInstitutionBySlug(params.slug);
  if (!institution) notFound();

  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  const [publications, classrooms, myRole, banner] = await Promise.all([
    getInstitutionPublications(institution.id),
    getInstitutionClassrooms(institution.id),
    getMyRole(institution.id, user?.id),
    getBanner('institutions', institution.id),
  ]);

  // only running partnerships are visible to the public
  const { data: links } = await sb.from('institution_partnerships')
    .select('id, from_id, ends_at, from:institutions!institution_partnerships_from_id_fkey(name, slug), to:institutions!institution_partnerships_to_id_fkey(name, slug)')
    .eq('status', 'active').or(`from_id.eq.${institution.id},to_id.eq.${institution.id}`).limit(50);
  const partners = ((links || []) as unknown as { id: string; from_id: string; ends_at: string; from: { name: string; slug: string }; to: { name: string; slug: string } }[])
    .filter(l => new Date(l.ends_at) > new Date())
    .map(l => ({ id: l.id, ...(l.from_id === institution.id ? l.to : l.from) }));

  const published = publications.filter(p => p.status === 'published');
  const upcomingClasses = classrooms.filter(c => c.status !== 'ended');

  // the new public page, for verified institutions only, behind its switch
  const { data: sw } = await sb.from('feature_switches').select('is_on').eq('key', 'public_pages').maybeSingle();
  if (sw?.is_on && institution.verified) {
    const [{ data: pub }, { data: notice }] = await Promise.all([
      sb.rpc('institution_public', { p_institution: institution.id }),
      sb.from('institution_notices').select('body').eq('institution_id', institution.id).eq('status', 'approved').maybeSingle(),
    ]);
    if (pub) return (
      <PublicView institution={institution} banner={banner} data={pub as Parameters<typeof PublicView>[0]['data']} notice={notice?.body || null}
        partners={partners} classes={upcomingClasses} books={published}
        join={<InstitutionJoin hideMembers institutionId={institution.id} slug={institution.slug} initialRole={myRole} />} />
    );
  }

  return (
    <div className="content-wrapper py-5 max-w-4xl mx-auto">
      {banner && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={banner} alt="" className="w-full aspect-[3/1] object-cover rounded-2xl mb-4 border border-[var(--border-subtle)]" />
      )}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div className="flex min-w-0 items-center gap-4">
          <div className="w-16 h-16 rounded-2xl accent-gradient flex items-center justify-center text-2xl flex-shrink-0 overflow-hidden">
            {institution.logo_url ? <img src={institution.logo_url} alt="" className="w-full h-full object-cover" /> : TYPE_LABEL[institution.type]?.slice(0, 2)}
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-[var(--text)] break-words">
              {institution.name}{institution.verified && <span className="ml-1.5 text-[var(--primary)]">✓</span>}
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-0.5">
              {TYPE_LABEL[institution.type] || institution.type} · {institution.member_count} member{institution.member_count === 1 ? '' : 's'}
              {institution.country ? ` · ${institution.country}` : ''}
            </p>
          </div>
        </div>
      </div>

      <InstitutionJoin
        hideMembers
        institutionId={institution.id}
        slug={institution.slug}
        initialRole={myRole}
      />

      {institution.description && <p className="text-[var(--text-secondary)] mb-8 max-w-2xl">{institution.description}</p>}
      {institution.website && (
        <a href={institution.website} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--primary)] hover:underline mb-8 inline-block">
          {institution.website.replace(/^https?:\/\//,'')} ↗
        </a>
      )}

      {partners.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-widest text-[var(--text-muted)]">Partners</h2>
          {partners.map(p => <Link key={p.id} href={`/institutions/${p.slug}`} className="flex min-h-[44px] items-center border-b border-[var(--border-subtle)] text-sm text-[var(--text)]">{p.name}</Link>)}
        </section>
      )}

      {upcomingClasses.length > 0 && (
        <section className="mb-5">
          <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--text-muted)] mb-3">Classes</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {upcomingClasses.map(c => (
              <Link key={c.id} href={`/class/${c.room_code}`} className={c.status === 'live' ? `${cardClass({ hover: false })} border-red-500/40 hover:shadow-[var(--shadow-md)]` : cardClass({ padding: 'p-4' })}>
                <h3 className="font-bold text-[var(--text)] line-clamp-2">{c.title}</h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  {c.status === 'live' ? '🔴 Live now' : new Date(c.scheduled_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--text-muted)] mb-3">Publications</h2>
        {published.length === 0 ? (
          <div className={`${cardClass({ hover: false, padding: 'p-10' })} text-center`}>
            <p className="text-4xl mb-3">📖</p>
            <p className="font-semibold text-[var(--text)]">Nothing published yet</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-3 gap-3">
            {published.map(p => (
              <Link key={p.id} href={`/read/${p.slug}`} className={cardClass({ padding: 'p-4' })}>
                <h3 className="text-sm font-bold text-[var(--text)] line-clamp-2">{p.title}</h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-1.5">{p.category} · 👁 {p.view_count} · ❤ {p.like_count}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
