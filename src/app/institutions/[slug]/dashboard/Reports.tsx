'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import type { Institution } from '@/lib/institutions/client';

interface Course { id: string; department: string; code: string; title: string; lecturer: string; students: number; materials: number; material_titles: string[]; exams: number; waiting: number; notices: number; assignments: number; average: number | null }
interface Student { course_id: string; code: string; name: string; matric: string; average: number | null; exams_missed: number; work_missed: number }
interface Report {
  courses: Course[]; students: Student[];
  topics: { code: string; topic: string; percent: number; answered: number }[];
  staff: { department: string; name: string; role: string }[];
}

const link = 'min-h-[44px] text-sm font-semibold text-[#8a6d2f] dark:text-[#cbb27c]';
const row = 'border-b border-[var(--border-subtle)] py-3';
const small = 'text-xs text-[var(--text-muted)]';
const head = `${small} mt-8 font-semibold`;

const reasons = (s: Student) => [
  s.average !== null && s.average < 50 ? `mock average ${s.average}%` : '',
  s.exams_missed ? `missed ${s.exams_missed} mock exam${s.exams_missed > 1 ? 's' : ''}` : '',
  s.work_missed ? `${s.work_missed} assignment${s.work_missed > 1 ? 's' : ''} not handed in` : '',
].filter(Boolean).join(' · ');

/** A spreadsheet file; cells that a spreadsheet would run as a formula are made plain text. */
function download(name: string, rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    const s = String(v ?? '');
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Reports({ institution }: { institution: Institution }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [ids, setIds] = useState<Record<string, string>>({});

  useEffect(() => {
    createClient().rpc('institution_report', { p_institution: institution.id }).then(({ data, error }) => {
      if (error) setError(error.message === 'Nothing to report' ? 'No courses for you to report on yet.' : 'Could not load the report.');
      else {
        setReport(data as Report);
        // who is behind each name, so it can be tapped to send a message
        const courses = (data as Report).courses.map(c => c.id);
        if (courses.length) createClient().from('course_students').select('course_id, matric, profile_id').in('course_id', courses).limit(2000)
          .then(r => setIds(Object.fromEntries((r.data || []).map(x => [x.course_id + x.matric, x.profile_id]))));
      }
    });
  }, [institution.id]);

  if (error) return <p className="text-sm text-[var(--text)]" role="status">{error}</p>;
  if (!report) return <p className={small}>Loading…</p>;
  const atRisk = report.students.filter(s => reasons(s));

  const pack = () => download(`${institution.slug}-records-${new Date().toISOString().slice(0, 10)}.csv`, [
    [institution.name], ['Records prepared', new Date().toLocaleDateString()], ['Official school results are not held in ANYFREEBOOK'], [],
    ['STAFF'], ['Department', 'Name', 'Role'], ...report.staff.map(s => [s.department, s.name, s.role]), [],
    ['COURSES'], ['Department', 'Code', 'Title', 'Lecturer', 'Students', 'Materials', 'Mock exams', 'Assignments', 'Notices'],
    ...report.courses.map(c => [c.department, c.code, c.title, c.lecturer, c.students, c.materials, c.exams, c.assignments, c.notices]), [],
    ['COURSE MATERIALS'], ['Code', 'Title'], ...report.courses.flatMap(c => c.material_titles.map(t => [c.code, t])),
  ]);

  return (
    <div>
      <p className="text-6xl font-extrabold leading-none tracking-tighter text-[#8a6d2f] dark:text-[#cbb27c]">{atRisk.length}</p>
      <h2 className="mb-2 text-base font-bold text-[var(--text)]">Students who need help</h2>
      {atRisk.length === 0 && <p className={`${row} ${small}`}>No warnings. A student appears here after a low mock average, a missed exam or a missed assignment.</p>}
      {(all ? atRisk : atRisk.slice(0, 15)).map(s => (
        <div key={s.course_id + s.matric} className={row}>
          <p className="text-[15px] font-bold text-[var(--text)]">{s.name}<span className={`ml-2 font-normal ${small}`}>{s.matric}</span></p>
          <p className={small}>{s.code}: {reasons(s)}</p>
          {ids[s.course_id + s.matric] && <Link className={`${link} inline-flex items-center`} href={`/messages?to=${ids[s.course_id + s.matric]}`}>Message</Link>}
        </div>
      ))}
      {atRisk.length > 15 && <button type="button" className={link} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${atRisk.length}`}</button>}
      {atRisk.length > 0 && <button type="button" className={`${link} block`} onClick={() => download('students-to-follow-up.csv', [['Course', 'Name', 'Matric', 'Why'], ...atRisk.map(s => [s.code, s.name, s.matric, reasons(s)])])}>Download this list</button>}

      <h2 className={head}>Courses and lecturer activity</h2>
      {report.courses.map(c => (
        <div key={c.id} className={row}>
          <div className="flex justify-between gap-3 text-sm text-[var(--text)]"><Link className="flex min-h-[44px] min-w-0 items-center font-bold" href={`/institutions/courses/${c.id}`}>{c.code} · {c.title} ›</Link><span>{c.average === null ? '' : `${c.average}%`}</span></div>
          <p className={small}>{[c.lecturer || 'No lecturer', count(c.students, 'student'), count(c.materials, 'material'), count(c.exams, 'mock exam'), count(c.assignments, 'assignment'), c.waiting ? `${c.waiting} questions waiting` : ''].filter(Boolean).join(' · ')}</p>
        </div>
      ))}

      {report.topics.length > 0 && (
        <>
          <h2 className={head}>Weakest topics</h2>
          {report.topics.slice(0, 10).map(t => <div key={t.code + t.topic} className={`${row} flex justify-between gap-3 text-sm text-[var(--text)]`}><span>{t.code} · {t.topic}</span><span>{t.percent}% right</span></div>)}
        </>
      )}

      <h2 className={head}>Accreditation pack</h2>
      <p className={small}>Staff, courses and materials in one spreadsheet file. It covers only what you manage here. Check what your visiting panel asks for.</p>
      <button type="button" className={link} onClick={pack}>Download the records</button>
    </div>
  );
}
