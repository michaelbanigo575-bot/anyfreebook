'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { ACCEPT, fileSize } from '@/lib/chat/files';
import {
  GROUP_LABEL, addBook, addFile, addLink, fileUrl, groupOf, listMaterials, materialError, removeMaterial, setShare, watchShare,
  type Material, type MaterialGroup, type Share,
} from '@/lib/class/materials';

type Layout = 'material' | 'split' | 'video';
const ICON: Record<MaterialGroup, IconName> = { pdf: 'file', slides: 'slides', doc: 'file', image: 'image', book: 'book', link: 'link' };
const TINT: Record<MaterialGroup, string> = {
  pdf: 'bg-[#E5484D]/15 text-[#FF6B6E]', slides: 'bg-[#F76B15]/15 text-[#FF9F5A]', doc: 'bg-[#1A6DF5]/15 text-[#6EA0FF]',
  image: 'bg-[#8E4EC6]/15 text-[#B98AE6]', book: 'bg-[#FFE600]/15 text-[#FFE600]', link: 'bg-[#30A46C]/15 text-[#4CC38A]',
};
const chip = 'min-h-[32px] rounded-full px-3 text-xs font-semibold whitespace-nowrap';

/**
 * Lecture materials beside a live class. The host picks what everyone sees and which page;
 * students follow along, or switch "Following teacher" off to browse on their own.
 * `video` is the class's video area: shown small over the material, beside it, or alone.
 */
export function ClassMaterials({ classroomId, isHost, video }: { classroomId: string; isHost: boolean; video: ReactNode }) {
  const [items, setItems] = useState<Material[]>([]);
  const [share, setShareState] = useState<Share>({ materialId: null, page: 1 });
  const [follow, setFollow] = useState(true);
  const [own, setOwn] = useState<Share>({ materialId: null, page: 1 });
  const [layout, setLayout] = useState<Layout>('material');
  const [drawer, setDrawer] = useState(false);
  const [filter, setFilter] = useState<MaterialGroup | 'all'>('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<'' | 'link' | 'book'>('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkText, setLinkText] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try { setItems(await listMaterials(classroomId)); } catch (e) { setError(materialError(e)); }
  }, [classroomId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => watchShare(classroomId, s => { setShareState(s); void load(); }), [classroomId, load]);

  // the host always drives; students follow unless they switched it off
  const shown = isHost || follow ? share : own;
  const current = items.find(m => m.id === shown.materialId) || null;

  const show = async (materialId: string | null, page = 1) => {
    setError('');
    if (isHost) {
      setShareState({ materialId, page });
      try { await setShare(classroomId, materialId, page); } catch (e) { setError(materialError(e)); }
    } else {
      setFollow(false); setOwn({ materialId, page });
    }
    if (materialId) { setDrawer(false); if (layout === 'video') setLayout('material'); }
  };
  const turn = (by: number) => { if (current) void show(current.id, Math.max(1, shown.page + by)); };

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label); setError('');
    try { await job(); await load(); setAdding(''); setLinkText(''); setLinkTitle(''); } catch (e) { setError(materialError(e)); }
    setBusy('');
  };

  const list = useMemo(() => items.filter(m => filter === 'all' || groupOf(m) === filter), [items, filter]);
  const groups = useMemo(() => Array.from(new Set(items.map(groupOf))), [items]);
  const stage = current && layout !== 'video';

  return (
    <div className="relative">
      {/* top strip: what is showing, follow switch, layout, materials */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-2 pb-2">
        {current ? (
          <span className={`${chip} flex items-center gap-1.5 bg-[#161618] max-w-[45%]`}>
            <Icon name={ICON[groupOf(current)]} size={14} /><span className="truncate">{current.title}</span>
          </span>
        ) : <span className="px-1 text-xs text-white/60">{items.length ? 'Nothing shared yet' : isHost ? 'Add materials for your class' : 'No materials yet'}</span>}
        <span className="flex-1" />
        {!isHost && share.materialId && (
          <button type="button" onClick={() => setFollow(f => !f)} aria-pressed={follow}
            className={`${chip} ${follow ? 'accent-gradient' : 'bg-[#2C2C2E] text-white'}`}>
            {follow ? 'Following teacher' : 'Back to teacher'}
          </button>
        )}
        {current && (
          <div role="radiogroup" aria-label="Layout" className="flex rounded-full bg-[#161618] p-0.5">
            {(['material', 'split', 'video'] as Layout[]).map(l => (
              <button key={l} type="button" role="radio" aria-checked={layout === l} onClick={() => setLayout(l)}
                className={`min-h-[28px] rounded-full px-2.5 text-[11px] font-semibold capitalize ${layout === l ? 'bg-white text-black' : 'text-white/70'}`}>{l}</button>
            ))}
          </div>
        )}
        <button type="button" onClick={() => setDrawer(true)} aria-label="Class materials" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#2C2C2E]">
          <Icon name="folder" size={17} />
        </button>
      </div>

      {/* stage + video: phones stack, sideways phones and tablets sit side by side */}
      <div className={stage && layout === 'split' ? 'grid gap-2 px-2 landscape:grid-cols-2 md:grid-cols-2' : 'px-2'}>
        {stage && (
          <div className="relative overflow-hidden rounded-xl bg-[#F4F4F5] text-black" style={{ height: layout === 'split' ? '46vh' : '62vh' }}>
            <Viewer m={current!} page={shown.page} />
            {(isHost || !follow) && groupOf(current!) === 'pdf' && (
              <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/80 p-1 text-white">
                <button type="button" onClick={() => turn(-1)} aria-label="Previous page" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"><Icon name="chevronLeft" size={16} /></button>
                <span className="min-w-[3.5rem] text-center text-xs">p. {shown.page}</span>
                <button type="button" onClick={() => turn(1)} aria-label="Next page" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"><Icon name="chevronRight" size={16} /></button>
              </div>
            )}
            {!isHost && follow && <span className="absolute bottom-2 left-2 rounded-lg bg-black/80 px-2 py-1 text-[11px] text-white">p. {shown.page} · Following teacher</span>}
            {layout === 'material' && (
              <div className="absolute right-2 top-2 w-28 overflow-hidden rounded-xl ring-2 ring-[var(--primary)] bg-black sm:w-40 [&_*]:!min-w-0">{video}</div>
            )}
          </div>
        )}
        {(!stage || layout !== 'material') && <div>{video}</div>}
      </div>

      {error && <p role="alert" className="px-3 pt-2 text-sm text-[#FF6B6E]">{error}</p>}

      {drawer && (
        <div className="fixed inset-0 z-[96] flex items-end bg-black/60 md:items-center md:justify-center" role="dialog" aria-modal="true" aria-label="Class materials">
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setDrawer(false)} />
          <div className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-2xl bg-[#161618] p-4 text-white md:max-w-md md:rounded-2xl">
            <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-[#3A3A3C] md:hidden" />
            <div className="mb-3 flex items-center gap-2">
              <h3 className="flex-1 text-base font-bold">Class materials</h3>
              <span className="text-xs text-white/60">{items.length} item{items.length === 1 ? '' : 's'}</span>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"><Icon name="close" size={18} /></button>
            </div>

            {groups.length > 1 && (
              <div className="mb-2 flex gap-1.5 overflow-x-auto">
                {(['all', ...groups] as const).map(g => (
                  <button key={g} type="button" onClick={() => setFilter(g)} className={`${chip} ${filter === g ? 'accent-gradient' : 'bg-[#2C2C2E]'}`}>{g === 'all' ? 'All' : GROUP_LABEL[g]}</button>
                ))}
              </div>
            )}

            <ul className="space-y-1">
              {list.map(m => {
                const g = groupOf(m); const live = share.materialId === m.id;
                return (
                  <li key={m.id} className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-white/5">
                    <button type="button" onClick={() => void show(m.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className={`flex h-10 w-8 flex-shrink-0 items-center justify-center rounded-md ${TINT[g]}`}><Icon name={ICON[g]} size={16} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{m.title}</span>
                        <span className="block text-xs text-white/55">{live ? 'Sharing now' : `${GROUP_LABEL[g]}${m.size ? ` · ${fileSize(m.size)}` : ''}`}</span>
                      </span>
                      {live && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-[#E5484D]" aria-hidden />}
                    </button>
                    {isHost && live && <button type="button" onClick={() => void show(null)} className="min-h-[36px] rounded-lg bg-white/10 px-2 text-xs">Stop</button>}
                    {isHost && <button type="button" onClick={() => void run('Removing…', () => removeMaterial(m.id))} aria-label={`Remove ${m.title}`} className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 hover:bg-white/10"><Icon name="close" size={15} /></button>}
                  </li>
                );
              })}
            </ul>
            {items.length === 0 && <p className="py-4 text-center text-sm text-white/60">{isHost ? 'Add PDFs, slides, books or links. Students see them during and after class.' : 'The teacher has not added materials yet.'}</p>}

            {isHost && (
              <div className="mt-3 border-t border-white/10 pt-3">
                <input ref={picker} type="file" accept={ACCEPT} className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(`Uploading ${f.name}…`, () => addFile(classroomId, f)); }} />
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" disabled={!!busy} onClick={() => picker.current?.click()} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm"><Icon name="file" size={15} />File</button>
                  <button type="button" disabled={!!busy} onClick={() => setAdding(adding === 'book' ? '' : 'book')} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm"><Icon name="book" size={15} />Book</button>
                  <button type="button" disabled={!!busy} onClick={() => setAdding(adding === 'link' ? '' : 'link')} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm"><Icon name="link" size={15} />Link</button>
                </div>
                {adding && (
                  <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); void run('Adding…', () => adding === 'link' ? addLink(classroomId, linkTitle, linkText.trim()) : addBook(classroomId, linkText)); }}>
                    {adding === 'link' && <input value={linkTitle} onChange={e => setLinkTitle(e.target.value)} placeholder="Title (optional)" maxLength={150} className="w-full min-h-[44px] rounded-xl bg-black px-3 text-[16px]" />}
                    <input value={linkText} onChange={e => setLinkText(e.target.value)} required placeholder={adding === 'link' ? 'https://…' : 'Paste the book’s page link'} className="w-full min-h-[44px] rounded-xl bg-black px-3 text-[16px]" />
                    <button type="submit" disabled={!!busy} className="w-full min-h-[44px] rounded-xl accent-gradient font-semibold">Add {adding}</button>
                  </form>
                )}
                {busy && <p role="status" className="mt-2 text-xs text-white/70">{busy}</p>}
                <p className="mt-2 text-[11px] text-white/50">PDF, Word, PowerPoint or images, up to 100 MB. Up to 50 items per class.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Shows one material. PDFs open at the shared page; Word and PowerPoint files open in a new tab. */
function Viewer({ m, page }: { m: Material; page: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setUrl(null); setFailed(false);
    if (m.kind === 'file' && m.path) fileUrl(m.path).then(setUrl, () => setFailed(true));
  }, [m.id, m.kind, m.path]);
  const g = groupOf(m);

  if (failed) return <Centre>This file could not be opened.</Centre>;
  if (g === 'book') return m.bookSlug ? <iframe title={m.title} src={`/read/${m.bookSlug}`} className="h-full w-full border-0 bg-white" /> : <Centre>This book is no longer available.</Centre>;
  if (g === 'link') return <Centre><Icon name="link" size={28} /><p className="font-semibold">{m.title}</p><a href={m.url!} target="_blank" rel="noopener noreferrer" className="rounded-full bg-black px-4 py-2 text-sm text-white">Open link</a></Centre>;
  if (!url) return <Centre>Loading…</Centre>;
  if (g === 'pdf') return <iframe key={page} title={m.title} src={`${url}#page=${page}&view=FitH`} className="h-full w-full border-0 bg-white" />;
  if (g === 'image') return <img src={url} alt={m.title} className="h-full w-full object-contain" />; // eslint-disable-line @next/next/no-img-element
  return <Centre><Icon name={ICON[g]} size={28} /><p className="font-semibold">{m.title}</p><a href={url} target="_blank" rel="noopener noreferrer" className="rounded-full bg-black px-4 py-2 text-sm text-white">Open {GROUP_LABEL[g].toLowerCase()}</a></Centre>;
}

function Centre({ children }: { children: ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm">{children}</div>;
}
