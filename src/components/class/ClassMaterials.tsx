'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { DocumentReader } from '@/components/DocumentReader';
import { fileSize } from '@/lib/chat/files';
import dynamic from 'next/dynamic';
import { BOARD_URL } from './boardUrl';
import {
  GROUP_LABEL, addBook, addFile, addLink, groupOf, listMaterials, materialError, removeMaterial,
  type Material, type MaterialGroup,
} from '@/lib/class/materials';

type Layout = 'material' | 'split' | 'video';
// the whiteboard is downloaded only when it is opened
const Whiteboard = dynamic(() => import('./Whiteboard').then(m => m.Whiteboard), { ssr: false, loading: () => <p className="p-8 text-center text-sm text-white/60">Opening the whiteboard…</p> });

export interface Shared { url: string; title: string | null }
export interface HostBook { id: string; title: string }

const ICON: Record<MaterialGroup, IconName> = { pdf: 'file', slides: 'slides', sheet: 'file', doc: 'file', image: 'image', book: 'book', link: 'link' };
const TINT: Record<MaterialGroup, string> = {
  pdf: 'bg-[#E5484D]/15 text-[#FF6B6E]', sheet: 'bg-[#12A594]/15 text-[#3DD6C3]', slides: 'bg-[#F76B15]/15 text-[#FF9F5A]', doc: 'bg-[#1A6DF5]/15 text-[#6EA0FF]',
  image: 'bg-[#8E4EC6]/15 text-[#B98AE6]', book: 'bg-[#FFE600]/15 text-[#FFE600]', link: 'bg-[#30A46C]/15 text-[#4CC38A]',
};
const chip = 'min-h-[32px] rounded-full px-3 text-xs font-semibold whitespace-nowrap';

/**
 * The class's shelf of materials beside the live class. The host taps an item to show it to everyone:
 * it is shared through classrooms.material_url, and the reader keeps students on the host's page.
 * Students follow along, or switch "Following teacher" off to open other items themselves.
 * `video` is the class's video area: shown small over the material, beside it, or alone.
 */
export function ClassMaterials({ classroomId, isHost, shared, onShare, books = [], video, live = true, openSignal = 0, phone = false, miniVideo, onReading, onBoard, boardExtra }: {
  classroomId: string; isHost: boolean;
  shared: Shared | null; onShare: (item: Shared | null) => Promise<void>;
  books?: HostBook[]; video: ReactNode;
  /** false outside the live class: nothing is shown to the class, people just browse the shelf. */
  live?: boolean;
  /** Goes up each time the "Present" or "Materials" button elsewhere is tapped. */
  openSignal?: number;
  /** Phone live class: the material fills the screen and the lecture becomes a small tile you can drag. */
  phone?: boolean;
  /** The picture inside that tile. */
  miniVideo?: ReactNode;
  onReading?: (reading: boolean) => void;
  onBoard?: (open: boolean) => void;
  boardExtra?: ReactNode;
}) {
  const [items, setItems] = useState<Material[]>([]);
  const [follow, setFollow] = useState(true);
  const [own, setOwn] = useState<Shared | null>(null);
  const [layout, setLayout] = useState<Layout>('material');
  const [drawer, setDrawer] = useState(false);
  const [filter, setFilter] = useState<MaterialGroup | 'all'>('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<'' | 'link' | 'book'>('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkText, setLinkText] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState(false);

  const load = useCallback(async () => {
    try { setItems(await listMaterials(classroomId)); } catch (e) { setError(materialError(e)); }
  }, [classroomId]);
  useEffect(() => { void load(); }, [load, shared?.url]);
  // on a phone the shelf button opens a small list over the page; elsewhere it opens the full drawer
  useEffect(() => { if (!openSignal) return; if (phone) setPop(p => !p); else setDrawer(true); }, [openSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // in class the host drives and students follow, unless they switched it off
  const following = live && (isHost || follow);
  const current = following ? shared : own;

  const pick = async (m: Pick<Material, 'url' | 'title'> | null) => {
    setError('');
    const item = m ? { url: m.url, title: m.title } : null;
    if (item?.url === BOARD_URL && !(live && isHost)) return;   // the whiteboard belongs to the teacher
    if (live && isHost) {
      setBusy(m ? 'Showing…' : 'Stopping…');
      try { await onShare(item); } catch (e) { setError(materialError(e)); }
      setBusy('');
    } else {
      setFollow(false); setOwn(item);
    }
    if (m) { setDrawer(false); setPop(false); if (layout === 'video') setLayout('material'); }
  };

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label); setError('');
    try { await job(); await load(); setAdding(''); setLinkText(''); setLinkTitle(''); } catch (e) { setError(materialError(e)); }
    setBusy('');
  };

  const list = useMemo(() => items.filter(m => filter === 'all' || groupOf(m) === filter), [items, filter]);
  const groups = useMemo(() => Array.from(new Set(items.map(groupOf))), [items]);
  const stage = current && layout !== 'video';
  const isBoard = current?.url === BOARD_URL;
  const currentGroup = current ? groupOf({ kind: items.find(m => m.url === current.url)?.kind ?? 'file', url: current.url }) : null;

  const drawerNode = drawer && (
        <div className="fixed inset-0 z-[96] flex items-end bg-black/60 md:items-center md:justify-center" role="dialog" aria-modal="true" aria-label="Class materials">
          <button type="button" aria-label="Close" className="absolute inset-0" onClick={() => setDrawer(false)} />
          <div className="relative max-h-[80vh] w-full overflow-y-auto rounded-t-2xl bg-[#161618] p-4 text-white md:max-w-md md:rounded-2xl">
            <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-[#3A3A3C] md:hidden" />
            <div className="mb-3 flex items-center gap-2">
              <h3 className="flex-1 text-base font-bold">{live && isHost ? 'Show your class' : 'Class materials'}</h3>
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

            {live && isHost && (
              <button type="button" onClick={() => void pick({ url: BOARD_URL, title: 'Whiteboard' })}
                className="mb-2 flex w-full items-center gap-3 rounded-xl bg-white/5 px-2 py-2.5 text-left hover:bg-white/10">
                <span className="accent-gradient flex h-10 w-8 flex-shrink-0 items-center justify-center rounded-md"><Icon name="layout" size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Whiteboard</span>
                  <span className="block text-xs text-white/55">{shared?.url === BOARD_URL ? 'Sharing now' : 'Draw live for the class · tap to show'}</span>
                </span>
              </button>
            )}
            <ul className="space-y-1">
              {list.map(m => {
                const g = groupOf(m); const showing = live && shared?.url === m.url;
                return (
                  <li key={m.id} className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-white/5">
                    <button type="button" onClick={() => void pick(m)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className={`flex h-10 w-8 flex-shrink-0 items-center justify-center rounded-md ${TINT[g]}`}><Icon name={ICON[g]} size={16} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{m.title}</span>
                        <span className="block text-xs text-white/55">{showing ? 'Sharing now' : `${GROUP_LABEL[g]}${m.size ? ` · ${fileSize(m.size)}` : ''}${live && isHost ? ' · tap to show' : ''}`}</span>
                      </span>
                      {showing && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-[#E5484D]" aria-hidden />}
                    </button>
                    {isHost && <button type="button" onClick={() => void run('Removing…', () => removeMaterial(m.id))} aria-label={`Remove ${m.title}`} className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 hover:bg-white/10"><Icon name="close" size={15} /></button>}
                  </li>
                );
              })}
            </ul>
            {items.length === 0 && <p className="py-4 text-center text-sm text-white/60">{isHost ? 'Add PDFs, slides, books or links. Students see them during and after class.' : 'The teacher has not added materials yet.'}</p>}

            {isHost && (
              <div className="mt-3 border-t border-white/10 pt-3">
                <input ref={picker} type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.gif,.webp" className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(`Uploading ${f.name}…`, async () => { const m = await addFile(classroomId, f); if (live && isHost) { await onShare({ url: m.url, title: m.title }); if (layout === 'video') setLayout('material'); setDrawer(false); } }); }} />
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" disabled={!!busy} onClick={() => picker.current?.click()} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm"><Icon name="file" size={15} />Upload</button>
                  <button type="button" disabled={!!busy || books.length === 0} onClick={() => setAdding(adding === 'book' ? '' : 'book')} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm disabled:opacity-40"><Icon name="book" size={15} />Book</button>
                  <button type="button" disabled={!!busy} onClick={() => setAdding(adding === 'link' ? '' : 'link')} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2C2C2E] text-sm"><Icon name="link" size={15} />Link</button>
                </div>
                {adding === 'book' && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {books.map(b => (
                      <button key={b.id} type="button" disabled={!!busy} onClick={() => void run('Adding…', () => addBook(classroomId, b.id))}
                        className={`${chip} max-w-full truncate bg-[#2C2C2E]`}>{b.title}</button>
                    ))}
                  </div>
                )}
                {adding === 'link' && (
                  <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); void run('Adding…', () => addLink(classroomId, linkTitle, linkText.trim())); }}>
                    <input value={linkTitle} onChange={e => setLinkTitle(e.target.value)} placeholder="Title (optional)" maxLength={150} className="min-h-[44px] w-full rounded-xl bg-black px-3 text-[16px]" />
                    <input value={linkText} onChange={e => setLinkText(e.target.value)} required placeholder="https://… (PDF, Google Slides, Drive)" className="min-h-[44px] w-full rounded-xl bg-black px-3 text-[16px]" />
                    <button type="submit" disabled={!!busy} className="accent-gradient min-h-[44px] w-full rounded-xl font-semibold">Add link</button>
                  </form>
                )}
                {busy && <p role="status" className="mt-2 text-xs text-white/70">{busy}</p>}
                <p className="mt-2 text-[11px] text-white/50">PDF, Word, PowerPoint, Excel or pictures up to 20 MB. In a live class an upload is shown to everyone at once; tap Stop showing to take it down, your published books, or links. Students see an item only after you show it. Up to 50 items per class.</p>
              </div>
            )}
          </div>
        </div>
      );

  // phones: the whiteboard takes the whole screen; "Back to class" puts it aside without stopping it
  const [away, setAway] = useState(false);
  useEffect(() => { setAway(false); }, [current?.url]);
  const aside = isBoard && away;
  const reading = !!current && !aside;
  const boardOpen = phone && !!isBoard && !away;
  useEffect(() => { onReading?.(reading); }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onBoard?.(boardOpen); }, [boardOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { onBoard?.(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (phone) {
    const sorted = [...items].sort((a, b) => Number(groupOf(b) === 'book') - Number(groupOf(a) === 'book'));
    const row = 'flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10';
    return (
      <div ref={box} className="relative overflow-hidden bg-black" style={{ height: 'var(--class-stage, 100dvh)' }}>
        {current && !aside ? (
          <div className="h-full w-full overflow-hidden bg-white text-black">
            {isBoard
              ? <Whiteboard classroomId={classroomId} isHost={isHost} height="var(--class-stage, 100dvh)" onBack={() => setAway(true)}
                  onStop={live && isHost && shared ? () => void pick(null) : undefined} extra={boardExtra} />
              : <DocumentReader key={current.url} url={current.url} title={current.title || 'Class material'}
                  height="var(--class-stage, 100dvh)" live={following ? { classroomId, isHost } : undefined} />}
          </div>
        ) : (
          <div className="absolute inset-0">
            {video}
            {live && !shared && <p style={{ top: 'calc(env(safe-area-inset-top) + 58px)' }} className="pointer-events-none absolute inset-x-0 z-10 mx-auto w-fit max-w-[70%] rounded-full bg-black/60 px-3 py-1 text-center text-[11px] text-white/80">{isHost ? 'Tap the shelf to show a book or the whiteboard.' : 'The teacher has not shown a book yet. Tap the shelf to open one yourself.'}</p>}
          </div>
        )}

        {current && !aside && miniVideo && <MovableTile area={box} label="Lecturer. Drag to move, tap to resize">{miniVideo}</MovableTile>}

        <div className="pointer-events-none absolute left-2 top-2 z-10 flex max-w-[65%] flex-col items-start gap-1.5">
          {live && isHost && current && shared && !isBoard && (
            <button type="button" disabled={!!busy} onClick={() => void pick(null)} className="pointer-events-auto rounded-full bg-[#E5484D] px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg">
              Stop showing
            </button>
          )}
          {live && !isHost && shared && (
            <button type="button" onClick={() => setFollow(f => !f)} aria-pressed={follow}
              className={`pointer-events-auto relative rounded-full px-3 py-1 text-[11px] font-semibold before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] ${follow ? 'accent-gradient' : 'bg-[#2C2C2E] text-white'}`}>
              {follow ? 'Following teacher' : 'Back to teacher'}
            </button>
          )}
        </div>

        {aside && (
          <button type="button" onClick={() => setAway(false)} className="absolute left-1/2 z-20 min-h-[40px] -translate-x-1/2 whitespace-nowrap rounded-full bg-[#e6d3a3] px-4 text-xs font-semibold text-[#1a1710] shadow-lg" style={{ top: 'calc(env(safe-area-inset-top) + 100px)' }}>
            Back to whiteboard
          </button>
        )}

        {error && <p role="alert" className="absolute inset-x-2 bottom-2 z-10 rounded-xl bg-black/80 px-3 py-2 text-sm text-[#FF6B6E]">{error}</p>}

        {pop && (
          <>
            <button type="button" aria-label="Close shelf" className="absolute inset-0 z-20 cursor-default" onClick={() => setPop(false)} />
            <div role="menu" aria-label="Class shelf" className="absolute inset-x-2 bottom-16 z-40 max-h-[55%] overflow-y-auto rounded-2xl border border-white/10 bg-[#161618]/75 p-1.5 text-white shadow-2xl backdrop-blur-md">
              {live && isHost && (
                <button type="button" role="menuitem" onClick={() => void pick({ url: BOARD_URL, title: 'Whiteboard' })} className={row}>
                  <Icon name="layout" size={18} /><span className="flex-1">Whiteboard</span>{shared?.url === BOARD_URL && <span className="h-2 w-2 rounded-full bg-[#E5484D]" aria-hidden />}
                </button>
              )}
              {sorted.map(m => { const g = groupOf(m); return (
                <button key={m.id} type="button" role="menuitem" onClick={() => void pick(m)} className={row}>
                  <Icon name={ICON[g]} size={18} /><span className="min-w-0 flex-1 truncate">{m.title}</span>{live && shared?.url === m.url && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-[#E5484D]" aria-hidden />}
                </button>
              ); })}
              {items.length === 0 && <p className="px-3 py-2 text-xs text-white/55">{isHost ? 'No books or files yet. Add some below.' : 'No books or files yet.'}</p>}
              {live && isHost && shared && <button type="button" role="menuitem" disabled={!!busy} onClick={() => { setPop(false); void pick(null); }} className={`${row} text-[#FF6B6E]`}><Icon name="close" size={18} />Stop showing</button>}
              {isHost && <button type="button" role="menuitem" onClick={() => { setPop(false); setDrawer(true); }} className={`${row} text-white/70`}><Icon name="plus" size={18} />Add or remove files</button>}
            </div>
          </>
        )}
        {drawerNode}
      </div>
    );
  }

  return (
    <div className="relative">
      {/* top strip: what is showing, follow switch, layout, the shelf */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-2 pb-2">
        {current ? (
          <span className={`${chip} flex max-w-[45%] items-center gap-1.5 bg-[#161618]`}>
            <Icon name={isBoard ? 'layout' : ICON[currentGroup!]} size={14} /><span className="truncate">{current.title || 'Class material'}</span>
          </span>
        ) : <span className="px-1 text-xs text-white/60">{items.length ? (live ? 'Nothing shared yet' : `${items.length} class material${items.length === 1 ? '' : 's'}`) : isHost ? 'Add materials for your class' : 'No materials yet'}</span>}
        <span className="flex-1" />
        {live && !isHost && shared && (
          <button type="button" onClick={() => setFollow(f => !f)} aria-pressed={follow}
            className={`${chip} ${follow ? 'accent-gradient' : 'bg-[#2C2C2E] text-white'}`}>
            {follow ? 'Following teacher' : 'Back to teacher'}
          </button>
        )}
        {current && video && (
          <div role="radiogroup" aria-label="Layout" className="flex rounded-full bg-[#161618] p-0.5">
            {(['material', 'split', 'video'] as Layout[]).map(l => (
              <button key={l} type="button" role="radio" aria-checked={layout === l} onClick={() => setLayout(l)}
                className={`min-h-[28px] rounded-full px-2.5 text-[11px] font-semibold capitalize ${layout === l ? 'bg-white text-black' : 'text-white/70'}`}>{l}</button>
            ))}
          </div>
        )}
        {!live && current && <button type="button" onClick={() => setOwn(null)} className={`${chip} bg-[#2C2C2E]`}>Close</button>}
        {live && isHost && shared && <button type="button" onClick={() => void pick(null)} disabled={!!busy} className={`${chip} bg-[#E5484D] text-white`}>Stop</button>}
        <button type="button" onClick={() => setDrawer(true)} aria-label="Class materials" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[#2C2C2E]">
          <Icon name="folder" size={17} />
        </button>
      </div>

      {/* stage + video: phones stack, sideways phones and tablets sit side by side */}
      <div className={stage && video && layout === 'split' ? 'grid gap-2 px-2 landscape:grid-cols-2 md:grid-cols-2' : 'px-2'}>
        {stage && (
          <div className="relative overflow-hidden rounded-xl bg-white text-black">
            {isBoard
              ? <Whiteboard classroomId={classroomId} isHost={isHost} height={layout === 'split' ? '38dvh' : 'var(--class-stage, 62vh)'} />
              : <DocumentReader key={current!.url} url={current!.url} title={current!.title || 'Class material'}
                  height={layout === 'split' ? '38dvh' : 'var(--class-stage, 62vh)'} live={following ? { classroomId, isHost } : undefined} />}
            {video && layout === 'material' && (
              <div className="absolute right-2 bottom-16 z-10 w-24 overflow-hidden rounded-xl bg-black ring-2 ring-[var(--primary)] sm:w-40 [&_*]:!min-w-0">{video}</div>
            )}
          </div>
        )}
        {video && (!stage || layout !== 'material') && <div className={stage ? '' : ''}>{video}</div>}
      </div>

      {error && <p role="alert" className="px-3 pt-2 text-sm text-[#FF6B6E]">{error}</p>}
      {busy && !drawer && <p role="status" className="px-3 pt-2 text-xs text-white/70">{busy}</p>}

      {drawerNode}
    </div>
  );
}

const TILE_KEY = 'afb-class-tile';

/** The lecturer's picture while a book or the whiteboard is on screen: drag it out of the way, tap it to make it bigger or smaller. */
function MovableTile({ area, label, children }: { area: React.RefObject<HTMLDivElement | null>; label: string; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [big, setBig] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const w = big ? 168 : 92, h = big ? 224 : 124;

  useEffect(() => {
    const el = area.current; if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read); ro.observe(el);
    try { const raw = localStorage.getItem(TILE_KEY); if (raw) { const p = JSON.parse(raw); if (typeof p?.x === 'number' && typeof p?.y === 'number') setPos(p); } } catch { /* private mode */ }
    return () => ro.disconnect();
  }, [area]);

  const clamp = (x: number, y: number) => ({ x: Math.max(4, Math.min(size.w - w - 4, x)), y: Math.max(4, Math.min(size.h - h - 4, y)) });
  const at = size.w ? clamp(pos?.x ?? size.w - w - 52, pos?.y ?? 64) : { x: 0, y: 0 };

  const down = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { dx: e.clientX - at.x, dy: e.clientY - at.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 6) d.moved = true;
    if (d.moved) setPos(clamp(e.clientX - d.dx, e.clientY - d.dy));
  };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    if (!d.moved) { setBig(b => !b); return; }
    try { localStorage.setItem(TILE_KEY, JSON.stringify(at)); } catch { /* private mode */ }
  };
  const key = (e: React.KeyboardEvent) => {
    const step = 16; const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setBig(b => !b); }
    else if (d[e.key]) { e.preventDefault(); const p = clamp(at.x + d[e.key][0], at.y + d[e.key][1]); setPos(p); try { localStorage.setItem(TILE_KEY, JSON.stringify(p)); } catch { /* private mode */ } }
  };

  return (
    <div role="button" tabIndex={0} aria-label={label} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
      className="absolute z-[35] touch-none select-none overflow-hidden rounded-2xl bg-[#1d2430] shadow-2xl ring-2 ring-white/80 outline-none focus-visible:ring-[var(--primary)]"
      style={{ left: at.x, top: at.y, width: w, height: h, touchAction: 'none', visibility: size.w ? 'visible' : 'hidden' }}>
      {children}
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-1 h-1 w-6 -translate-x-1/2 rounded-full bg-white/70" />
    </div>
  );
}
