'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { field, gold, link, row, small } from './ui';

interface Material { id: string; title: string }
interface Exam { id: string; title: string; per_student: number; minutes: number; attempts: number; status: 'draft' | 'open' | 'closed' }
interface Question { id: string; question: string; options: string[]; answer: number; topic: string; difficulty: string; source: string | null; status: string }
interface Results {
  students: { name: string; matric: string; percent: number | null; attempts: number }[];
  topics: { topic: string; percent: number; answered: number }[];
  reported: string[];
}

async function pdfText(file: File) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = `/pdf.worker.legacy.min.mjs?v=${pdfjs.version}`;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  let out = '';
  for (let n = 1; n <= doc.numPages && out.length < 400000; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    out += content.items.map(i => ('str' in i ? i.str : '')).join(' ') + '\n';
  }
  void task.destroy();
  return out.trim().slice(0, 400000);
}

/** A phone photo is several megabytes; this is enough to read and quick to send. */
async function smaller(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('Could not use that photo.'))), 'image/jpeg', 0.82));
}

export function TeachExams({ courseId, userId }: { courseId: string; userId: string }) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [newExam, setNewExam] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = createClient();
    const [m, e] = await Promise.all([
      sb.from('course_materials').select('id, title').eq('course_id', courseId).order('created_at'),
      sb.from('mock_exams').select('id, title, per_student, minutes, attempts, status').eq('course_id', courseId).order('created_at', { ascending: false }),
    ]);
    if (m.error || e.error) setMessage('Could not load. Try again.');
    setMaterials(m.data || []);
    setExams((e.data || []) as Exam[]);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  const addFile = async (file: File) => {
    setBusy(true); setMessage(file.type.startsWith('image/') ? 'Reading your photo…' : 'Reading the file…');
    try {
      let text: string;
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        text = await pdfText(file); // read on the phone, nothing is uploaded
        if (text.length < 100) throw new Error('This PDF is pictures of pages. Take photos of them instead.');
      } else {
        const photo = file.type.startsWith('image/');
        const body = photo ? await smaller(file) : file;
        const res = await fetch('/api/institutions/material-text', { method: 'POST', body, headers: photo ? { 'Content-Type': 'image/jpeg' } : {} });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not read that file.');
        text = json.text;
      }
      // several photos, one after another, make one set of notes
      setNotes(n => (file.type.startsWith('image/') && n ? `${n}\n\n${text}` : text));
      setTitle(t => t || (file.type.startsWith('image/') ? 'Notes from photos' : file.name.replace(/\.[^.]+$/, '')));
      setMessage('Check the text, then save it.');
    } catch (e) {
      setMessage(e instanceof Error && e.message ? e.message : 'Could not read that file.');
    }
    setBusy(false);
  };

  const exam = exams?.find(x => x.id === open);
  if (exam) return <ExamEditor exam={exam} back={() => { setOpen(null); void load(); }} reload={load} />;

  return (
    <div>
      {message && <p role="status" className="mb-3 text-sm text-[var(--text)]">{message}</p>}
      <h2 className={`${small} font-semibold`}>Course materials</h2>
      <p className={small}>Questions are written from these. Students do not see them here. The text is sent to our AI provider to write questions, so add only material you may use.</p>
      {materials.map(m => (
        <div key={m.id} className={`${row} flex items-center gap-3`}>
          <span className="min-w-0 flex-1 text-sm text-[var(--text)]">{m.title}</span>
          <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={async () => {
            if (!confirm(`Remove ${m.title}?`)) return;
            await createClient().from('course_materials').delete().eq('id', m.id); void load();
          }}>Remove</button>
        </div>
      ))}
      <form className="mt-2" onSubmit={async e => {
        e.preventDefault();
        if (notes.trim().length < 100) { setMessage('Add at least a few sentences of notes.'); return; }
        setBusy(true);
        const { error } = await createClient().from('course_materials').insert({ course_id: courseId, title: title.trim(), body: notes.trim().slice(0, 400000), created_by: userId });
        setBusy(false);
        if (error) { setMessage('Could not save the material.'); return; }
        setTitle(''); setNotes(''); setMessage('Saved.'); void load();
      }}>
        <input required value={title} onChange={e => setTitle(e.target.value)} maxLength={160} placeholder="Title, e.g. Week 3 notes" aria-label="Material title" className={`${field} w-full`} />
        <textarea required value={notes} onChange={e => setNotes(e.target.value)} rows={4} placeholder="Paste your notes, or choose a file" aria-label="Material text" className={`${field} w-full`} />
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${gold} flex w-full cursor-pointer items-center justify-center`}>
            Photograph my notes
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy}
              onChange={e => { const f = e.target.files?.[0]; if (f) void addFile(f); e.target.value = ''; }} />
          </label>
          <label className={`${link} flex cursor-pointer items-center`}>
            Choose a PDF, Word or PowerPoint
            <input type="file" accept=".pdf,.docx,.pptx,.epub,.txt,.md" className="sr-only" disabled={busy}
              onChange={e => { const f = e.target.files?.[0]; if (f) void addFile(f); e.target.value = ''; }} />
          </label>
          <button type="submit" disabled={busy} className={gold}>Save material</button>
        </div>
      </form>

      <h2 className={`${small} mt-8 font-semibold`}>Exams</h2>
      {exams === null ? <p className={small}>Loading…</p> : exams.map(x => (
        <button key={x.id} type="button" className={`${row} flex w-full items-center gap-3 text-left`} onClick={() => { setOpen(x.id); setMessage(''); }}>
          <span className="flex-1 text-sm text-[var(--text)]">{x.title}<span className={`block ${small}`}>{x.per_student} questions each · {x.minutes} minutes</span></span>
          <span className={small}>{x.status === 'open' ? 'Open' : x.status === 'closed' ? 'Closed' : 'Draft'}</span>
        </button>
      ))}
      <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={async e => {
        e.preventDefault();
        const { data, error } = await createClient().from('mock_exams').insert({ course_id: courseId, title: newExam.trim() }).select('id').single();
        if (error) { setMessage('Could not create the exam.'); return; }
        setNewExam(''); await load(); setOpen(data.id);
      }}>
        <input required minLength={2} maxLength={120} value={newExam} onChange={e => setNewExam(e.target.value)} placeholder="Exam name" aria-label="Exam name" className={`${field} flex-1`} />
        <button type="submit" className={gold}>New exam</button>
      </form>
    </div>
  );
}

function ExamEditor({ exam, back, reload }: { exam: Exam; back: () => void; reload: () => Promise<void> }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(10);
  const [topics, setTopics] = useState('');
  const [own, setOwn] = useState('');
  const [set, setSet] = useState({ per_student: exam.per_student, minutes: exam.minutes, attempts: exam.attempts });

  const load = useCallback(async () => {
    const sb = createClient();
    const [q, r] = await Promise.all([
      sb.from('exam_questions').select('id, question, options, answer, topic, difficulty, source, status').eq('exam_id', exam.id).neq('status', 'removed').order('created_at').limit(500),
      sb.rpc('exam_results', { p_exam: exam.id }),
    ]);
    setQuestions((q.data || []) as Question[]);
    setResults((r.data as Results) || null);
  }, [exam.id]);
  useEffect(() => { void load(); }, [load]);

  const approved = questions?.filter(q => q.status === 'approved').length || 0;
  const drafts = questions?.filter(q => q.status === 'draft') || [];

  const change = async (values: object, ok = '') => {
    const { error } = await createClient().from('mock_exams').update(values).eq('id', exam.id);
    setMessage(error ? (error.message.startsWith('Approve at least') ? `${error.message}.` : 'Could not save.') : ok);
    await reload();
  };
  const mark = async (ids: string[], status: 'approved' | 'removed') => {
    const { error } = await createClient().from('exam_questions').update({ status }).in('id', ids);
    if (error) setMessage('Could not save.');
    await load();
  };

  const write = async () => {
    setBusy(true); setMessage('Writing questions. This can take a minute…');
    const res = await fetch('/api/institutions/exam-questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ examId: exam.id, count, topics }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    setMessage(res.ok ? `${json.added} questions added. Check each, then approve.` : json.error || 'Could not write questions.');
    await load();
  };

  // One block per question: the question line, then options, the right one starting with *
  const addOwn = async () => {
    const rows = own.split(/\n\s*\n/).map(block => {
      const [question, ...lines] = block.split('\n').map(l => l.trim()).filter(Boolean);
      const answer = lines.findIndex(l => l.startsWith('*'));
      return { exam_id: exam.id, question, options: lines.map(l => l.replace(/^\*\s*/, '')), answer, status: 'approved' };
    }).filter(q => q.question && q.question.length >= 5 && q.answer >= 0 && q.options.length >= 2 && q.options.length <= 6);
    if (!rows.length) { setMessage('Write the question, then 2 to 6 options on their own lines, with * before the right one.'); return; }
    const { error } = await createClient().from('exam_questions').insert(rows);
    if (error) { setMessage('Could not save.'); return; }
    setOwn(''); setMessage(`${rows.length} added.`); await load();
  };

  return (
    <div>
      <button type="button" className={link} onClick={back}>‹ All exams</button>
      <h2 className="text-lg font-semibold text-[var(--text)]">{exam.title}</h2>
      <p className={small}>{approved} approved in the pool · {exam.status === 'open' ? 'Open to students' : exam.status === 'closed' ? 'Closed' : 'Draft'}</p>
      {message && <p role="status" className="mt-2 text-sm text-[var(--text)]">{message}</p>}

      <div className="mt-3 flex flex-wrap items-end gap-4">
        {([['per_student', 'Questions per student', 100], ['minutes', 'Minutes', 240], ['attempts', 'Attempts', 10]] as const).map(([key, label, max]) => (
          <label key={key} className={small}>{label}
            <input type="number" min={1} max={max} value={set[key]} onChange={e => setSet({ ...set, [key]: Math.min(max, Math.max(1, Number(e.target.value) || 1)) })} className={`${field} block w-24`} />
          </label>
        ))}
        <button type="button" className={link} onClick={() => void change(set, 'Saved.')}>Save settings</button>
        {exam.status === 'open'
          ? <button type="button" className={link} onClick={() => void change({ status: 'closed' }, 'Closed.')}>Close exam</button>
          : <button type="button" className={gold} onClick={() => void change({ ...set, status: 'open' }, 'Open. Students in the class can start.')}>Open to students</button>}
      </div>
      {approved === set.per_student && <p className={small}>Everyone gets the same questions, in a different order. Approve more for a different draw each.</p>}

      <h3 className={`${small} mt-8 font-semibold`}>Write questions from the materials</h3>
      <div className="flex flex-wrap items-end gap-3">
        <label className={small}>How many<input type="number" min={1} max={15} value={count} onChange={e => setCount(Math.min(15, Math.max(1, Number(e.target.value) || 1)))} className={`${field} block w-20`} /></label>
        <input value={topics} onChange={e => setTopics(e.target.value)} placeholder="Only these topics (optional)" aria-label="Topics" className={`${field} flex-1`} />
        <button type="button" className={gold} disabled={busy} onClick={() => void write()}>{busy ? 'Writing…' : 'Write questions'}</button>
      </div>
      <details className="mt-2">
        <summary className={`${link} flex cursor-pointer items-center`}>Add my own</summary>
        <textarea value={own} onChange={e => setOwn(e.target.value)} rows={6} aria-label="Your questions" placeholder={'What does a queue remove first?\n*The oldest item\nThe newest item\nA random item\n\n(leave a blank line between questions)'} className={`${field} w-full`} />
        <button type="button" className={gold} onClick={() => void addOwn()}>Add</button>
      </details>

      <div className="mt-6 flex items-center justify-between gap-3">
        <h3 className={`${small} font-semibold`}>Questions ({questions?.length || 0})</h3>
        {drafts.length > 1 && <button type="button" className={link} onClick={() => { if (confirm(`Approve all ${drafts.length} unchecked questions?`)) void mark(drafts.map(q => q.id), 'approved'); }}>Approve all {drafts.length}</button>}
      </div>
      {questions === null ? <p className={small}>Loading…</p> : questions.map(q => (
        <div key={q.id} className={row}>
          <p className="text-sm text-[var(--text)]">{q.question}</p>
          <ul className="mt-1">
            {q.options.map((o, i) => <li key={i} className={i === q.answer ? 'text-xs font-semibold text-[var(--text)]' : small}>{i === q.answer ? '✓ ' : '· '}{o}</li>)}
          </ul>
          <p className={`${small} mt-1`}>{[q.topic, q.difficulty, q.source].filter(Boolean).join(' · ')}{results?.reported.includes(q.id) ? ' · A student reported this' : ''}</p>
          <div className="flex gap-4">
            {q.status === 'draft' ? <button type="button" className={link} onClick={() => void mark([q.id], 'approved')}>Approve</button> : <span className={`${small} flex min-h-[44px] items-center`}>Approved</span>}
            <button type="button" className="min-h-[44px] text-sm text-red-600" onClick={() => void mark([q.id], 'removed')}>Remove</button>
          </div>
        </div>
      ))}

      {results && results.topics.length > 0 && (
        <>
          <h3 className={`${small} mt-8 font-semibold`}>Weakest topics</h3>
          {results.topics.map(t => <div key={t.topic} className={`${row} flex justify-between text-sm text-[var(--text)]`}><span>{t.topic}</span><span>{t.percent}% right</span></div>)}
          <h3 className={`${small} mt-8 font-semibold`}>Students (best score)</h3>
          {results.students.map(s => <div key={s.matric + s.name} className={`${row} flex justify-between text-sm text-[var(--text)]`}><span>{s.name} · {s.matric}</span><span>{s.percent === null ? 'Not taken' : `${s.percent}%`}</span></div>)}
        </>
      )}
    </div>
  );
}
