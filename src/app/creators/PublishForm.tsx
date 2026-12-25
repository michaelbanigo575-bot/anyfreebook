'use client';

import { createBrief } from '@/lib/briefs';
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { CoverStudio, type CoverChoice } from '@/components/publish/CoverStudio';
import { LiveCover } from '@/components/publish/LiveCover';
import { coverFile, fitFile, launchCard, setFor, type CoverPick } from '@/lib/covers-lib/library';
import { createPublication, updatePublication, uploadPublicationFile, uploadCoverImage } from '@/lib/creators/client';
import { listMyInstitutions, type Institution, type InstitutionMember } from '@/lib/institutions/client';
import { PUBLICATION_TYPES, type PubDetails, type Publication, type PublicationType, type OriginalityStatus } from '@/lib/creators/types';
import { primaryButtonClass } from '@/lib/ui';

const CATEGORIES = ['General', 'Technology', 'Business', 'Sciences', 'Medicine', 'Arts & Humanities', 'Education', 'Self-Help', 'Fiction', 'Poetry', 'Biography'];
const LANGUAGES = ['English', 'French', 'Portuguese', 'Arabic', 'Kiswahili', 'Yorùbá', 'Igbo', 'Hausa', 'Amharic', 'isiZulu', 'Afrikaans'];
const LEVELS = ['Everyone', 'Primary', 'Secondary', 'Undergraduate', 'Professional'];
const STEPS = ['Book', 'Cover', 'Details', 'Publish'] as const;
const DRAFT = 'afb-new-book';
const field = 'w-full px-4 py-2.5 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text)] text-sm outline-none focus:border-[var(--primary)]';
const secondary = 'min-h-[44px] rounded-xl border border-[var(--border)] px-4 text-sm font-semibold disabled:opacity-60';

interface OriginalityMatch { source: string; title: string; author?: string; url: string }

export function PublishForm({ existing }: { existing?: Publication }) {
  const router = useRouter();
  const { profile } = useAuth();
  const author = profile?.display_name || '';
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(existing?.title || '');
  const [subtitle, setSubtitle] = useState(existing?.subtitle || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [category, setCategory] = useState(existing?.category || 'General');
  const [publicationType, setPublicationType] = useState<PublicationType>(existing?.publication_type || 'authored_work');
  const [contentType, setContentType] = useState<Publication['content_type']>(existing?.content_type || 'book');
  const [body, setBody] = useState(existing?.body || '');
  const [externalUrl, setExternalUrl] = useState(existing?.external_url || '');
  const [hook, setHook] = useState(existing?.details?.hook || '');
  const [tags, setTags] = useState((existing?.details?.tags || []).join(', '));
  const [language, setLanguage] = useState(existing?.details?.language || '');
  const [level, setLevel] = useState(existing?.details?.level || '');
  const [series, setSeries] = useState(existing?.details?.series || '');
  const [note, setNote] = useState(existing?.details?.note || '');
  const [cover, setCover] = useState<CoverChoice>(
    existing?.details?.cover ? { kind: 'design', pick: existing.details.cover }
      : existing?.cover_url ? { kind: 'keep', url: existing.cover_url } : { kind: 'auto' });
  const [writing, setWriting] = useState(!!existing?.body);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [asBrief, setAsBrief] = useState(true);
  const [done, setDone] = useState<{ slug: string; card: File | null } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [places, setPlaces] = useState<(InstitutionMember & { institution: Institution })[]>([]);
  const [institutionId, setInstitutionId] = useState(existing?.institution_id || '');
  useEffect(() => {
    listMyInstitutions().then(m => setPlaces(m.filter(x => ['owner', 'admin', 'teacher'].includes(x.role)))).catch(() => {});
  }, []);

  const [matches, setMatches] = useState<OriginalityMatch[]>([]);
  const [severity, setSeverity] = useState<'none' | 'title' | 'text'>('none');
  const [status, setStatus] = useState<OriginalityStatus>(existing?.originality_status || 'unchecked');
  const [confirmed, setConfirmed] = useState(false);
  const checked = useRef('');

  // a new book is kept on this device as it is written, so a reload does not lose it
  const [restored, setRestored] = useState(!!existing);
  useEffect(() => {
    if (existing) return;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) || 'null');
      if (d) {
        setTitle(d.title || ''); setBody(d.body || ''); setDescription(d.description || ''); setHook(d.hook || ''); setTags(d.tags || '');
        setExternalUrl(d.externalUrl || ''); setCategory(d.category || 'General'); setWriting(!!d.body);
      }
    } catch { /* storage blocked */ }
    setRestored(true);
  }, [existing]);
  useEffect(() => {
    if (existing || !restored || done) return;
    const t = setTimeout(() => {
      try { localStorage.setItem(DRAFT, JSON.stringify({ title, body, description, hook, tags, externalUrl, category })); } catch { /* full */ }
    }, 600);
    return () => clearTimeout(t);
  }, [existing, restored, done, title, body, description, hook, tags, externalUrl, category]);

  const suggested = setFor(category, publicationType);
  const tagList = Array.from(new Set(tags.split(',').map(t => t.trim().replace(/^#/, '').toLowerCase().slice(0, 30)).filter(Boolean))).slice(0, 8);
  const hasContent = !!(body.trim() || externalUrl.trim());

  const takeFile = async (f: File | undefined) => {
    if (!f) return;
    setError(''); setBusy('Uploading your book…');
    const { error: e, url } = await uploadPublicationFile(f);
    setBusy('');
    if (e || !url) { setError(e || 'Upload failed.'); return; }
    setExternalUrl(url);
    if (!title.trim()) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/^\w/, c => c.toUpperCase()));
    setStep(1);
  };

  const go = (n: number) => {
    setError('');
    if (n > 0 && !hasContent) { setError('Upload your book or write it first.'); setStep(0); return; }
    if (n > 1 && !title.trim()) { setError('Give your book a title.'); setStep(1); return; }
    setStep(n);
  };

  /** Checks once for each version of the title and text. Returns false when publishing must wait. */
  const originalityOk = async (): Promise<boolean> => {
    let now = status, sev = severity;
    const key = `${title}\n${body}`;
    const unchanged = existing && title === existing.title && body === (existing.body || '') && status !== 'unchecked';
    if (!unchanged && checked.current !== key) {
      setBusy('Checking it is original…');
      try {
        const res = await fetch('/api/ai/originality', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body }) });
        const data = await res.json();
        if (!res.ok || !data.status) throw new Error('check');
        now = data.status; sev = data.severity || 'none';
        setStatus(now); setSeverity(sev); setMatches(data.matches || []); checked.current = key;
        if (now === 'flagged') setConfirmed(false);
        if (now === 'flagged') return false;
      } catch { setError('Could not run the originality check. Try again, or save a draft.'); return false; }
    }
    if (sev === 'text' && publicationType !== 'licensed_publication') {
      setError('Exact passages were found in a published book. If you hold the rights, choose "Licensed publication" under More options and confirm.');
      return false;
    }
    if ((now === 'flagged' || publicationType === 'licensed_publication') && !confirmed) {
      setError('Tick the box to confirm you have the rights to publish this.');
      return false;
    }
    return true;
  };

  const submit = async (publish: boolean) => {
    setError('');
    if (!title.trim()) { go(1); setError('Give your book a title.'); return; }
    if (!hasContent) { go(0); return; }
    if (publish && !(await originalityOk())) { setBusy(''); return; }
    setBusy(publish ? 'Publishing…' : 'Saving…');

    // the cover becomes an ordinary picture, so it shows everywhere a cover does
    let coverUrl = cover.kind === 'keep' ? cover.url : '';
    let picture: File | null = null;
    const design: CoverPick | null = cover.kind === 'design' ? cover.pick : cover.kind === 'auto' ? { k: suggested, i: 0 } : null;
    if (cover.kind !== 'keep') {
      try {
        picture = cover.kind === 'own' ? await fitFile(cover.src, cover.zoom, cover.x, cover.y) : await coverFile(design!, title, author);
      } catch { setBusy(''); setError('Could not make the cover. Try another design.'); return; }
      const up = await uploadCoverImage(picture);
      if (up.error || !up.url) { setBusy(''); setError(up.error || 'Could not save the cover.'); return; }
      coverUrl = up.url;
    }

    const details: PubDetails = {
      ...(hook.trim() ? { hook: hook.trim().slice(0, 140) } : {}),
      ...(tagList.length ? { tags: tagList } : {}),
      ...(language ? { language } : {}),
      ...(level ? { level } : {}),
      ...(series.trim() ? { series: series.trim().slice(0, 80) } : {}),
      ...(note.trim() ? { note: note.trim().slice(0, 600) } : {}),
      ...(design && design.k === 0 ? { cover: design } : {}),
    };
    const originality: OriginalityStatus = confirmed && status === 'flagged' ? 'author_confirmed_licensed' : status;
    const shared = { title, subtitle, description, category, body, publish, institution_id: institutionId || null };

    let slug = existing?.slug || '';
    if (existing) {
      const { error: e } = await updatePublication(existing.id, {
        ...shared, content_type: contentType, publication_type: publicationType, originality_status: originality,
        cover_url: coverUrl, external_url: externalUrl, slug,
        ...(existing.details !== undefined || Object.keys(details).length ? { details } : {}),
      });
      if (e) { setBusy(''); setError(e); return; }
    } else {
      const made = await createPublication({
        title, subtitle, description, category, body, publish, institutionId: institutionId || null,
        contentType, publicationType, originalityStatus: originality, coverUrl, externalUrl, details,
      });
      if (made.error) { setBusy(''); setError(made.error); return; }
      slug = made.slug || '';
      try { localStorage.removeItem(DRAFT); } catch { /* blocked */ }
    }
    if (!publish) { router.push('/creators/dashboard#content'); router.refresh(); return; }
    // the cover goes into the author's ring; a failure here never undoes the publish
    if (asBrief && existing?.status !== 'published') await createBrief({ body: title, mediaUrl: coverUrl || null, targetUrl: `/read/${slug}` });
    const card = picture ? await launchCard(picture, title, `https://anyfreebook.com/read/${slug}`).catch(() => null) : null;
    setBusy('');
    setDone({ slug, card });
  };

  if (done) {
    const link = `https://anyfreebook.com/read/${done.slug}`;
    const share = async () => {
      try {
        if (done.card && navigator.canShare?.({ files: [done.card] })) await navigator.share({ files: [done.card], text: `Read "${title}" free: ${link}` });
        else if (done.card) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(done.card); a.download = done.card.name; a.click();
        } else await navigator.clipboard.writeText(link);
      } catch { /* share sheet closed */ }
    };
    return (
      <div className="mx-auto max-w-sm space-y-3 text-center">
        <p className="text-lg font-bold">✓ Published</p>
        <button onClick={share} className={`w-full ${primaryButtonClass()}`}>{done.card ? '📣 Share my launch card' : 'Copy the link'}</button>
        <Link href={`/read/${done.slug}`} className={`${secondary} flex items-center justify-center`}>See my book</Link>
        <Link href="/creators/dashboard#content" className={`${secondary} flex items-center justify-center`}>Go to my dashboard</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="flex gap-1">
        {STEPS.map((s, n) => (
          <button key={s} type="button" onClick={() => go(n)} aria-current={step === n}
            className={`min-h-[44px] flex-1 border-b-4 text-xs font-semibold ${step === n ? 'border-[var(--primary)] text-[var(--text)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'}`}>{s}</button>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-3">
          <input ref={fileRef} type="file" className="hidden" accept=".pdf,.epub,.doc,.docx,.ppt,.pptx,.mp3,.m4a" onChange={e => takeFile(e.target.files?.[0])} />
          <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()} className={`${secondary} w-full py-3 text-left`}>
            📎 Upload PDF, Word, PowerPoint, EPUB or audio
            <span className="block text-xs font-normal text-[var(--text-muted)]">Up to 50 MB. The title is filled in from the file name.</span>
          </button>
          {externalUrl && <p className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate text-emerald-500">✓ {externalUrl.split('/').pop()}</span>
            <button type="button" onClick={() => setExternalUrl('')} className="text-red-500">Remove</button></p>}
          <button type="button" onClick={() => setWriting(true)} className={`${secondary} w-full py-3 text-left`}>
            ✍️ Write it here<span className="block text-xs font-normal text-[var(--text-muted)]">{existing ? 'Edit your text' : 'Kept on this device as you type'}</span>
          </button>
          {writing && <textarea value={body} onChange={e => setBody(e.target.value)} rows={14} aria-label="Your text" placeholder="# for headings, ** for bold, - for lists" className={`${field} font-mono`} />}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" aria-label="Title" className={`${field} font-bold`} />
          <CoverStudio choice={cover} onChange={setCover} title={title} author={author} suggested={suggested} />
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <label className="block text-xs text-[var(--text-muted)]">Hook line (one line that pulls readers in)
            <input value={hook} maxLength={140} onChange={e => setHook(e.target.value)} className={field} /></label>
          <label className="block text-xs text-[var(--text-muted)]">Description
            <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="What will readers learn or enjoy?" className={field} /></label>
          <label className="block text-xs text-[var(--text-muted)]">Category
            <select value={category} onChange={e => setCategory(e.target.value)} className={field}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="block text-xs text-[var(--text-muted)]">Tags, separated by commas
            <input value={tags} onChange={e => setTags(e.target.value)} placeholder="biology, exam prep" className={field} /></label>
          <button type="button" onClick={() => setMore(m => !m)} aria-expanded={more} className={`${secondary} w-full`}>More options {more ? '▴' : '▾'}</button>
          {more && (
            <div className="space-y-3">
              <label className="block text-xs text-[var(--text-muted)]">Subtitle<input value={subtitle} onChange={e => setSubtitle(e.target.value)} className={field} /></label>
              <label className="block text-xs text-[var(--text-muted)]">Kind of work
                <select value={publicationType} onChange={e => { const t = e.target.value as PublicationType; setPublicationType(t); setConfirmed(false); setContentType(t === 'poetry' || t === 'story' || t === 'guide' ? t : t === 'article' ? 'article' : 'book'); }} className={field}>
                  {PUBLICATION_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select></label>
              <label className="block text-xs text-[var(--text-muted)]">Language
                <select value={language} onChange={e => setLanguage(e.target.value)} className={field}><option value="">Not set</option>{LANGUAGES.map(l => <option key={l}>{l}</option>)}</select></label>
              <label className="block text-xs text-[var(--text-muted)]">Reading level
                <select value={level} onChange={e => setLevel(e.target.value)} className={field}><option value="">Not set</option>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label>
              <label className="block text-xs text-[var(--text-muted)]">Series and volume<input value={series} maxLength={80} onChange={e => setSeries(e.target.value)} placeholder="Biology 101, Vol. 1" className={field} /></label>
              <label className="block text-xs text-[var(--text-muted)]">Dedication or author&apos;s note<textarea value={note} maxLength={600} rows={2} onChange={e => setNote(e.target.value)} className={field} /></label>
              {places.length > 0 && (
                <label className="block text-xs text-[var(--text-muted)]">Post as
                  <select value={institutionId} onChange={e => setInstitutionId(e.target.value)} className={field}>
                    <option value="">Myself</option>{places.map(m => <option key={m.institution.id} value={m.institution.id}>{m.institution.name}</option>)}
                  </select></label>
              )}
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <p className="text-xs text-[var(--text-muted)]">How readers will see it</p>
          <div className="flex gap-3">
            <div className="w-28 flex-shrink-0">
              {cover.kind === 'keep' || cover.kind === 'own'
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={cover.kind === 'keep' ? cover.url : cover.src} alt="" className="aspect-[2/3] w-full rounded-lg object-cover" />
                : <LiveCover pick={cover.kind === 'design' ? cover.pick : { k: suggested, i: 0 }} title={title} author={author} />}
            </div>
            <div className="min-w-0">
              <p className="font-bold break-words">{title}</p>
              <p className="text-xs text-[var(--text-muted)]">by {author || 'you'} · {category}</p>
              {hook && <p className="mt-1 text-sm">{hook}</p>}
              <p className="mt-1 text-xs text-[var(--primary)]">{tagList.map(t => `#${t}`).join(' ')}</p>
            </div>
          </div>
          {description && <p className="text-sm text-[var(--text-secondary)]">{description}</p>}
          {status === 'flagged' && (
            <div className="rounded-xl border border-amber-500/50 p-3 text-xs">
              <p className="font-semibold text-amber-500">{severity === 'text' ? 'Exact passages were found in a published book:' : 'A work with a similar title already exists:'}</p>
              {matches.map((m, n) => <a key={n} href={m.url} target="_blank" rel="noopener noreferrer" className="block text-[var(--primary)]">{m.title}{m.author ? ` by ${m.author}` : ''} ({m.source})</a>)}
            </div>
          )}
          {(status === 'flagged' || publicationType === 'licensed_publication') && (
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-0.5" />
              <span>I confirm I own the rights to publish this work, or I am licensed to publish it.</span>
            </label>
          )}
        </div>
      )}

      {error && <p role="alert" className="rounded-lg bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}
      {busy && <p role="status" className="text-sm text-[var(--text-muted)]">{busy}</p>}

      {step < 3 ? (
        <button type="button" disabled={!!busy} onClick={() => go(step + 1)} className={`w-full ${primaryButtonClass()} disabled:opacity-60`}>{step === 2 ? 'Preview' : 'Next'}</button>
      ) : (<>
        {existing?.status !== 'published' && (
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-[var(--text)]"><input type="checkbox" checked={asBrief} onChange={e => setAsBrief(e.target.checked)} /> Share the cover as a Brief</label>
        )}
        <button type="button" disabled={!!busy} onClick={() => submit(true)} className={`w-full ${primaryButtonClass()} disabled:opacity-60`}>{existing?.status === 'published' ? 'Update' : 'Publish'}</button>
      </>)}
      {existing?.status !== 'published' && hasContent && <button type="button" disabled={!!busy} onClick={() => submit(false)} className={`${secondary} w-full`}>Save draft</button>}
    </div>
  );
}
