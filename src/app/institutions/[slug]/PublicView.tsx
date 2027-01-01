import Link from 'next/link';
import { Mark } from '@/components/marks/Mark';
import { ShareButton } from '@/components/ShareSheet';
import { CountView } from './CountView';

interface Props {
  institution: { id: string; slug: string; name: string; description: string | null; website: string | null; country: string | null; logo_url: string | null };
  banner: string | null;
  data: { departments: { name: string; courses: number }[]; lecturers: { id: string; name: string | null; handle: string | null }[] };
  notice: string | null;
  partners: { id: string; name: string; slug: string }[];
  classes: { id: string; room_code: string; title: string; scheduled_at: string; status: string }[];
  books: { id: string; slug: string; title: string; category: string | null }[];
  join: React.ReactNode;
}

const head = 'mt-7 mb-1 text-[15px] font-bold text-[var(--text)]';
const row = 'flex min-h-[48px] items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 text-[var(--text)]';

/** The public page of a verified institution. No student names or reading figures, ever. */
export function PublicView({ institution, banner, data, notice, partners, classes, books, join }: Props) {
  const courses = data.departments.reduce((n, d) => n + d.courses, 0);
  return (
    <div className="content-wrapper mx-auto max-w-2xl py-4">
      <CountView institution={institution.id} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {banner && <img src={banner} alt="" className="mb-4 aspect-[3/1] w-full object-cover" />}
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {institution.logo_url && <img src={institution.logo_url} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover" />}
        <h1 className="min-w-0 break-words text-[28px] font-extrabold leading-tight text-[var(--text)]">{institution.name} <Mark kind="institution" size={22} /></h1>
      </div>
      <p className="mt-1 text-sm text-[var(--text-muted)]">Verified institution{institution.country ? ` · ${institution.country}` : ''}</p>
      {institution.description && <p className="mt-3 text-[var(--text-secondary)]">{institution.description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-5 text-sm font-bold text-[var(--primary)]">
        {institution.website && <a href={institution.website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center">Website ↗</a>}
        <ShareButton path={`/institutions/${institution.slug}`} title={`${institution.name} on ANYFREEBOOK`} className="inline-flex min-h-[44px] items-center">Share</ShareButton>
      </div>
      {join}
      {notice && <p className="mt-4 border-l-2 border-[var(--primary)] pl-3 text-[var(--text)]">{notice}</p>}
      <div className="mt-5 grid grid-cols-3 gap-3">
        {[[data.departments.length, 'departments'], [courses, 'courses'], [data.lecturers.length, 'lecturers']].map(([n, label]) => (
          <div key={label}><b className="block text-2xl text-[var(--text)]">{n}</b><span className="text-xs text-[var(--text-muted)]">{label}</span></div>
        ))}
      </div>
      {data.departments.length > 0 && <><h2 className={head}>Departments</h2>{data.departments.map(d => <p key={d.name} className={row}><span className="min-w-0 break-words">{d.name}</span><span className="shrink-0 text-xs text-[var(--text-muted)]">{d.courses} {d.courses === 1 ? 'course' : 'courses'}</span></p>)}</>}
      {data.lecturers.length > 0 && <><h2 className={head}>Lecturers</h2>{data.lecturers.map(l => l.handle
        ? <Link key={l.id} href={`/author/${l.handle}`} className={row}><span className="min-w-0 break-words">{l.name || 'Lecturer'} <Mark kind="lecturer" size={16} /></span><span>›</span></Link>
        : <p key={l.id} className={row}><span className="min-w-0 break-words">{l.name || 'Lecturer'} <Mark kind="lecturer" size={16} /></span></p>)}</>}
      {classes.length > 0 && <><h2 className={head}>Classes</h2>{classes.map(c => <Link key={c.id} href={`/class/${c.room_code}`} className={row}><span className="min-w-0 break-words">{c.title}</span><span className="shrink-0 text-xs text-[var(--text-muted)]">{c.status === 'live' ? 'Live now' : new Date(c.scheduled_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></Link>)}</>}
      {books.length > 0 && <><h2 className={head}>Publications</h2>{books.map(b => <Link key={b.id} href={`/read/${b.slug}`} className={row}><span className="min-w-0 break-words">{b.title}</span><span>›</span></Link>)}</>}
      {partners.length > 0 && <><h2 className={head}>Partners</h2>{partners.map(p => <Link key={p.id} href={`/institutions/${p.slug}`} className={row}>{p.name}<span>›</span></Link>)}</>}
    </div>
  );
}
