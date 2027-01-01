'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Icon, type IconName } from '@/components/icons';
import type { Institution } from '@/lib/institutions/client';
import { Chart, Row, Stats, downloadCsv, hoursText, tone } from './ui';
import { Promotion } from './Partner';
import { Billing } from './Billing';
import './dashboard.css';

interface CourseRow { id: string; code: string; title: string; department_id: string; lecturer_id: string | null; books: number }
interface StudentRow { course_id: string; profile_id: string; full_name: string; matric: string; pct: number; seconds: number; last_day: string | null }
interface Insights { courses: CourseRow[]; students: StudentRow[]; days: { day: string; seconds: number }[] }
interface Held { id: string; title: string; code: string; scheduled_at: string; state: string }

/** Pages this file draws itself; every other page is an existing screen passed in by the dashboard. */
const OWN = ['overview', 'progress', 'warning', 'students', 'courses', 'accreditation'];
const RANGES = [[7, 'This week'], [30, 'This month'], [90, 'This term']] as const;

export function Shell({ institution, canManage, names, body }: {
  institution: Institution; canManage: boolean;
  /** lecturer id to name */
  names: Record<string, string>;
  body: (page: string) => ReactNode;
}) {
  const sections: { id: string; label: string; icon: IconName; pages: [string, string][] }[] = [
    { id: 'home', label: 'Home', icon: 'bulb', pages: [['overview', 'Overview']] },
    { id: 'reading', label: 'Reading', icon: 'book', pages: [['progress', 'Progress'], ['warning', 'Early warning']] },
    { id: 'people', label: 'People', icon: 'users', pages: [['students', 'Students'], ['departments', 'Departments'], ['members', 'Members']] },
    { id: 'teaching', label: 'Teaching', icon: 'folder', pages: [['courses', 'Courses'], ['live', 'Live classes'], ['study-plans', 'Study plans']] },
    { id: 'reports', label: 'Reports', icon: 'layout', pages: [['accreditation', 'Accreditation'], ['reports', 'Class reports']] },
    { id: 'school', label: 'School', icon: 'gear', pages: [...(canManage ? [['billing', 'Billing'], ['promotion', 'Public page'], ['partners', 'Partners']] as [string, string][] : []), ['content', 'Content'], ['community', 'Community']] },
  ];
  const [page, setPage] = useState('overview');
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<Insights | null>(null);
  const [failed, setFailed] = useState(false);
  const [waiting, setWaiting] = useState(0);
  // zeros mean something different while reading tracking is still off
  const [tracking, setTracking] = useState(true);
  useEffect(() => {
    createClient().from('feature_switches').select('is_on').eq('key', 'reading_clock').maybeSingle()
      .then(({ data: d }) => setTracking(!!d?.is_on));
  }, []);
  const [classes, setClasses] = useState<Held[]>([]);
  const [who, setWho] = useState<string | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [only, setOnly] = useState<'all' | 'behind' | 'none' | 'good'>('all');

  const load = useCallback(async () => {
    setFailed(false);
    const { data: d, error } = await createClient().rpc('institution_insights', { p_institution: institution.id, p_days: days });
    if (error) setFailed(true); else setData(d as Insights);
  }, [institution.id, days]);
  useEffect(() => { void load(); }, [load, page]);
  useEffect(() => {
    createClient().rpc('institution_live_classes', { p_institution: institution.id }).then(({ data: d }) => setClasses((d || []) as Held[]));
  }, [institution.id]);
  const courseIds = data?.courses.map(c => c.id).join() || '';
  useEffect(() => {
    if (!courseIds) return;
    createClient().from('course_students').select('profile_id', { count: 'exact', head: true }).eq('status', 'pending').in('course_id', courseIds.split(','))
      .then(({ count }) => setWaiting(count || 0));
  }, [courseIds]);

  const section = sections.find(s => s.pages.some(p => p[0] === page)) || sections[0];
  const open = (p: string) => { setPage(p); setWho(null); setCourse(null); window.scrollTo(0, 0); };
  const list = (filter: typeof only) => { setOnly(filter); setFind(''); open('students'); };

  const courses = data?.courses || [];
  const rows = data?.students || [];
  const codeOf = (id: string) => courses.find(c => c.id === id)?.code || '';
  // one line per person, however many courses they take
  const people = Object.values(rows.reduce<Record<string, StudentRow[]>>((all, r) => { (all[r.profile_id] ||= []).push(r); return all; }, {})).map(mine => ({
    id: mine[0].profile_id, name: mine[0].full_name, matric: mine[0].matric, mine,
    pct: Math.round(mine.reduce((n, r) => n + r.pct, 0) / mine.length),
    seconds: mine.reduce((n, r) => n + r.seconds, 0),
    last: mine.map(r => r.last_day || '').sort().pop() || '',
    // courses with no book yet cannot be "behind"
    measured: mine.some(r => courses.find(c => c.id === r.course_id)?.books),
  }));
  const measured = people.filter(p => p.measured);
  // whole calendar days, both in UTC like the database
  const ago = (day: string) => (day ? Math.round((Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(day)) / 86_400_000) : null);
  const seenText = (day: string) => { const a = ago(day); return a === null ? 'not read yet' : a <= 0 ? 'read today' : a === 1 ? 'read yesterday' : `read ${a} days ago`; };
  const seconds = (data?.days || []).reduce((n, d) => n + d.seconds, 0);
  const average = measured.length ? Math.round(measured.reduce((n, p) => n + p.pct, 0) / measured.length) : 0;
  const behind = measured.filter(p => p.pct > 0 && p.pct < 35).length;
  const none = measured.filter(p => !p.last).length;
  const stopped = measured.filter(p => p.last && (ago(p.last) || 0) >= 10).sort((a, b) => a.last.localeCompare(b.last));
  const coming = classes.filter(c => c.state === 'coming' || c.state === 'live').slice(0, 5);
  const avgOf = (r: StudentRow[]) => (r.length ? Math.round(r.reduce((n, x) => n + x.pct, 0) / r.length) : 0);

  const chart = () => {
    // one point a day for a week, otherwise about six equal blocks
    const size = days === 7 ? 1 : Math.ceil(days / 6);
    const points: { label: string; hours: number }[] = [];
    for (let end = 0; end < days; end += size) {
      let sum = 0; let label = '';
      for (let i = Math.min(end + size, days) - 1; i >= end; i--) {
        const d = new Date(Date.now() - i * 86_400_000);
        sum += data?.days.find(x => x.day === d.toISOString().slice(0, 10))?.seconds || 0;
        if (!label) label = d.toLocaleDateString('en-GB', days === 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' });
      }
      points.unshift({ label, hours: Math.round(sum / 360) / 10 });
    }
    return <><h2>Read hours</h2><Chart points={points} /></>;
  };

  const personRow = (p: (typeof people)[number]) => (
    <Row key={p.id} title={p.name} sub={`${p.mine.map(r => codeOf(r.course_id)).join(', ')} · ${hoursText(p.seconds)} · ${seenText(p.last)}`}
      pct={p.measured ? p.pct : undefined} value={p.measured ? `${p.pct}%` : 'no book'} color={p.measured ? tone(p.pct) : undefined} onClick={() => { setWho(p.id); window.scrollTo(0, 0); }} />
  );
  const courseRow = (c: CourseRow) => {
    const r = rows.filter(x => x.course_id === c.id);
    return <Row key={c.id} title={`${c.code} · ${c.title}`} sub={`${names[c.lecturer_id || ''] || 'No lecturer yet'} · ${r.length} ${r.length === 1 ? 'student' : 'students'}${c.books ? '' : ' · no book yet'}`}
      pct={c.books ? avgOf(r) : undefined} value={c.books ? `${avgOf(r)}%` : '–'} color={c.books ? tone(avgOf(r)) : undefined} onClick={() => { setCourse(c.id); window.scrollTo(0, 0); }} />;
  };

  const ranges = (
    <div className="dash-screen flex gap-5">
      {RANGES.map(([n, label]) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} className={`min-h-[44px] text-sm ${days === n ? 'font-bold text-[#5ef0c1]' : 'text-[var(--text-muted)]'}`}>{label}</button>)}
    </div>
  );
  const empty = (text: string) => <p className="py-6 text-sm text-[var(--text-muted)]">{text}</p>;

  const own = () => {
    if (failed) return <div className="py-6"><p className="text-sm">The reading figures could not load.</p><button type="button" onClick={() => void load()} className="min-h-[44px] font-bold text-[#5ef0c1]">Try again</button></div>;
    if (!data) return empty('Loading…');
    const person = people.find(p => p.id === who);
    if (person) return (
      <>
        <button type="button" onClick={() => setWho(null)} className="min-h-[44px] font-bold text-[#5ef0c1]">‹ Back</button>
        <h1>{person.name}</h1><p className="text-xs text-[var(--text-muted)]">{person.matric} · {seenText(person.last)}</p>
        <Stats items={[{ value: person.measured ? `${person.pct}%` : '–', label: 'of course books read' }, { value: hoursText(person.seconds), label: 'read hours' }, { value: person.mine.length, label: person.mine.length === 1 ? 'course' : 'courses' }]} />
        <h2>By course</h2>
        {person.mine.map(r => <Row key={r.course_id} title={codeOf(r.course_id)} sub={`${hoursText(r.seconds)} · ${seenText(r.last_day || '')}`} pct={r.pct} value={`${r.pct}%`} color={tone(r.pct)} />)}
        <p className="pt-4 text-xs text-[var(--text-muted)]">Only reading of course books is shown, and students are told.</p>
      </>
    );
    const picked = courses.find(c => c.id === course);
    if (picked) {
      const inIt = rows.filter(r => r.course_id === picked.id).sort((a, b) => a.pct - b.pct);
      return (
        <>
          <button type="button" onClick={() => setCourse(null)} className="min-h-[44px] font-bold text-[#5ef0c1]">‹ Back</button>
          <h1>{picked.code} · {picked.title}</h1>
          <p className="text-xs text-[var(--text-muted)]">{names[picked.lecturer_id || ''] || 'No lecturer yet'}</p>
          <Stats items={[{ value: inIt.length, label: 'students' }, { value: `${avgOf(inIt)}%`, label: 'average read' }, { value: hoursText(inIt.reduce((n, r) => n + r.seconds, 0)), label: 'read hours' }]} />
          <Link href={`/institutions/courses/${picked.id}`} className="inline-flex min-h-[44px] items-center font-bold text-[#5ef0c1]">Open the course ›</Link>
          <h2>Students, least read first</h2>
          {inIt.length ? inIt.map(r => <Row key={r.profile_id} title={r.full_name} sub={`${r.matric} · ${seenText(r.last_day || '')}`} pct={r.pct} value={`${r.pct}%`} color={tone(r.pct)} onClick={() => { setWho(r.profile_id); window.scrollTo(0, 0); }} />) : empty('No students yet. Share the class code from the course.')}
        </>
      );
    }
    if (!courses.length) return empty('No courses yet. Add departments and courses under People, then Departments.');
    const totals = (
      <Stats items={[
        { value: people.length, label: 'students', onClick: () => list('all') },
        { value: people.filter(p => p.last && (ago(p.last) || 0) < 7).length, label: 'read in the last 7 days', onClick: () => open('progress') },
        { value: hoursText(seconds), label: 'read hours', onClick: () => open('progress') },
        { value: `${average}%`, label: 'of course books read', onClick: () => open('progress') },
        { value: courses.length, label: 'courses', onClick: () => open('courses') },
        { value: waiting, label: 'waiting to join', onClick: () => open('courses') },
      ]} />
    );
    if (page === 'overview') {
      const weakest = courses.filter(c => c.books && rows.some(r => r.course_id === c.id)).map(c => ({ c, pct: avgOf(rows.filter(r => r.course_id === c.id)) })).sort((a, b) => a.pct - b.pct)[0];
      const noBook = courses.filter(c => !c.books).length;
      return (
        <>
          {ranges}{totals}
          <h2>Needs you</h2>
          {waiting > 0 && <Row title={`${waiting} waiting to join`} sub="Open the course to accept them" value="›" onClick={() => open('courses')} />}
          {none > 0 && <Row title={`${none} ${none === 1 ? 'has' : 'have'} not opened a course book`} value="›" color="#ff7d8a" onClick={() => list('none')} />}
          {behind > 0 && <Row title={`${behind} ${behind === 1 ? 'is' : 'are'} behind`} sub="Read less than 35%" value="›" color="#ffc861" onClick={() => list('behind')} />}
          {noBook > 0 && <Row title={`${noBook} ${noBook === 1 ? 'course has' : 'courses have'} no book yet`} sub="Reading is counted only for course books" value="›" onClick={() => open('courses')} />}
          {weakest && <Row title={`${weakest.c.code} is read the least`} sub={`${weakest.pct}% on average`} value="›" onClick={() => { open('courses'); setCourse(weakest.c.id); }} />}
          {!waiting && !none && !behind && !noBook && empty('Nothing needs you right now.')}
          {chart()}
          {coming.length > 0 && <><h2>Coming up</h2>{coming.map(c => <Row key={c.id} title={`${c.code} · ${c.title}`} sub={new Date(c.scheduled_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} value={c.state === 'live' ? 'Live' : '›'} onClick={() => open('live')} />)}</>}
        </>
      );
    }
    if (page === 'progress') return (
      <>
        {ranges}{chart()}
        <h2>How far students get</h2>
        {([['Opened a book', 1], ['Read a quarter', 25], ['Read 60%', 60], ['Nearly finished', 85]] as const).map(([label, min]) => {
          const n = measured.filter(p => (min === 1 ? p.last : p.pct >= min)).length, pct = measured.length ? Math.round((n / measured.length) * 100) : 0;
          return <Row key={label} title={label} sub={`${n} of ${measured.length}`} pct={pct} value={`${pct}%`} />;
        })}
        <h2>Top readers</h2>
        {people.filter(p => p.seconds > 0).sort((a, b) => b.seconds - a.seconds).slice(0, 5).map(personRow)}
        {!people.some(p => p.seconds > 0) && empty('No reading yet in this period.')}
      </>
    );
    if (page === 'warning') return (
      <>
        <Stats items={[{ value: stopped.length, label: 'stopped for 10 days or more' }, { value: none, label: 'never opened a book' }, { value: behind, label: 'reading, but behind' }]} />
        <h2>Stopped reading</h2>
        {stopped.length ? stopped.slice(0, 100).map(personRow) : empty('Nobody has stopped.')}
      </>
    );
    if (page === 'courses') return <>{courses.map(courseRow)}</>;
    if (page === 'accreditation') {
      const held = classes.filter(c => c.state === 'held').length, missed = classes.filter(c => c.state === 'missed').length;
      return (
        <>
          <p className="text-sm text-[var(--text-muted)]">Reading and teaching over the chosen period. Print it or save it as a PDF for your file.</p>
          {ranges}{totals}
          <h2>Teaching</h2>
          <Row title="Courses with a lecturer" value={`${courses.filter(c => c.lecturer_id).length} of ${courses.length}`} />
          <Row title="Courses with a course book" value={`${courses.filter(c => c.books).length} of ${courses.length}`} />
          <Row title="Live classes held" value={held} />
          <Row title="Live classes missed" value={missed} />
          <h2>Courses</h2>
          {courses.map(courseRow)}
        </>
      );
    }
    const shown = people.filter(p => `${p.name} ${p.matric}`.toLowerCase().includes(find.trim().toLowerCase()))
      .filter(p => only === 'all' || (only === 'behind' ? p.measured && p.pct > 0 && p.pct < 35 : only === 'none' ? p.measured && !p.last : p.measured && p.pct >= 55))
      .sort((a, b) => a.pct - b.pct);
    return (
      <>
        <input value={find} onChange={e => setFind(e.target.value)} placeholder="Search by name or matric" aria-label="Search students" />
        <div className="flex gap-5">
          {([['all', 'All'], ['behind', 'Behind'], ['none', 'Not reading'], ['good', 'On track']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={only === id} onClick={() => setOnly(id)} className={`min-h-[44px] text-sm ${only === id ? 'font-bold text-[#5ef0c1]' : 'text-[var(--text-muted)]'}`}>{label}</button>)}
        </div>
        <p className="text-xs text-[var(--text-muted)]">{shown.length} {shown.length === 1 ? 'student' : 'students'}, least read first{shown.length > 100 ? ', showing 100' : ''}</p>
        {shown.slice(0, 100).map(personRow)}
        {!shown.length && empty(people.length ? 'No students match.' : 'No students yet. Share a class code from a course.')}
      </>
    );
  };

  /** the rows of whatever is on screen, for a spreadsheet file */
  const table = (): (string | number | null)[][] | null => {
    if (!data) return null;
    const head = ['Name', 'Matric', 'Courses', 'Percent read', 'Read hours', 'Last read'];
    const line = (p: (typeof people)[number]) => [p.name, p.matric, p.mine.map(r => codeOf(r.course_id)).join(' '), p.measured ? p.pct : '', Math.round(p.seconds / 360) / 10, p.last];
    const one = people.find(p => p.id === who);
    if (one) return [['Course', 'Percent read', 'Read hours', 'Last read'], ...one.mine.map(r => [codeOf(r.course_id), r.pct, Math.round(r.seconds / 360) / 10, r.last_day || ''])];
    if (course) return [head, ...people.filter(p => p.mine.some(r => r.course_id === course)).map(line)];
    if (page === 'warning') return [head, ...stopped.map(line)];
    if (page === 'courses' || page === 'accreditation') return [['Code', 'Title', 'Lecturer', 'Students', 'Books', 'Percent read'],
      ...courses.map(c => { const r = rows.filter(x => x.course_id === c.id); return [c.code, c.title, names[c.lecturer_id || ''] || '', r.length, c.books, c.books ? avgOf(r) : '']; })];
    return [head, ...people.map(line)];
  };
  const subject = people.find(p => p.id === who)?.name || courses.find(c => c.id === course)?.code || '';
  const tools = () => (
    <div className="dash-tools flex flex-wrap justify-end gap-5 text-sm font-bold text-[var(--primary)]">
      <button type="button" className="min-h-[44px]" onClick={() => window.print()}>Print or save PDF</button>
      {table() && <button type="button" className="min-h-[44px]" onClick={() => downloadCsv(`${institution.slug}-${(subject || page).replace(/\W+/g, '-')}.csv`, table()!)}>Download table</button>}
    </div>
  );

  const title = section.pages.find(p => p[0] === page)?.[1];
  return (
    <div className="dash relative">
      <aside className="dash-side" aria-label="Sections">
        {sections.map(s => <div key={s.id}><p>{s.label}</p>{s.pages.map(([id, label]) => <button key={id} type="button" aria-pressed={page === id} onClick={() => open(id)}>{label}</button>)}</div>)}
      </aside>
      <div className="dash-in">
        <h1 className="break-words">{page === 'overview' ? institution.name : title}</h1>
        <Link href={`/institutions/${institution.slug}`} className="inline-flex min-h-[32px] items-center text-xs text-[var(--text-muted)]">{page === 'overview' ? (institution.verified ? 'Verified institution · view public page ›' : 'View public page ›') : institution.name}</Link>
        {section.pages.length > 1
          ? <div className="dash-tabs">{section.pages.map(([id, label]) => <button key={id} type="button" aria-pressed={page === id} onClick={() => open(id)}>{label}</button>)}</div>
          : <div className="h-3" />}
        <p className="dash-print">{[institution.name, title, subject, RANGES.find(r => r[0] === days)?.[1], new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}</p>
        {!tracking && ['overview', 'progress', 'warning', 'students', 'accreditation'].includes(page) && <p className="text-sm text-[var(--text-muted)]">Reading tracking is not on yet, so read hours and percentages show zero.</p>}
        {OWN.includes(page) && data && tools()}
        {page === 'billing' ? <Billing institution={institution.id} /> : page === 'promotion' ? <Promotion institution={institution} /> : OWN.includes(page) ? own() : <>{page === 'reports' && tools()}{body(page)}</>}
      </div>
      <nav className="dash-dock" aria-label="Sections">
        {sections.map(s => <button key={s.id} type="button" aria-pressed={section.id === s.id} onClick={() => open(s.pages[0][0])}><Icon name={s.icon} size={21} />{s.label}</button>)}
      </nav>
    </div>
  );
}
