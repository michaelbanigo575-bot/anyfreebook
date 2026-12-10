'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { addFile } from '@/lib/class/materials';
import { pagesToPdf } from '@/lib/class/boardPdf';

/**
 * A live class whiteboard. The teacher draws; students see each line as it is drawn, can pinch to
 * zoom, and get the whole board when they join late. Nothing is stored while drawing: it travels on
 * the class's live channel (like "follow the teacher"). "Save to materials" keeps it as a PDF.
 */
export const BOARD_URL = 'board:whiteboard';

type Tool = 'pen' | 'hl' | 'line' | 'box' | 'arrow' | 'text' | 'erase';
type Bg = 'plain' | 'lined' | 'grid' | 'chalk';
interface Stroke { id: string; tool: Tool; color: string; w: number; pts: number[]; text?: string }
interface Board { pages: Stroke[][]; page: number; bg: Bg }

const W = 1600, H = 1200;
const COLORS = ['#111111', '#E5484D', '#1A6DF5', '#30A46C', '#F76B15'];
const CHALK = ['#FFFFFF', '#FF8A8C', '#7EB6FF', '#7EE2A8', '#FFE600'];
const uid = () => Math.random().toString(36).slice(2, 10);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function drawBg(ctx: CanvasRenderingContext2D, bg: Bg) {
  ctx.fillStyle = bg === 'chalk' ? '#1F3A2E' : '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = bg === 'chalk' ? 'rgba(255,255,255,.06)' : '#E4E6EB';
  ctx.lineWidth = 2;
  if (bg === 'lined') for (let y = 80; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  if (bg === 'grid') {
    for (let x = 50; x < W; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 50; y < H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.pts.map((v, i) => v * (i % 2 ? H : W));
  if (p.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = s.w * 2.5;
  if (s.tool === 'hl') { ctx.globalAlpha = 0.3; ctx.lineWidth = s.w * 5; }
  if (s.tool === 'text') {
    ctx.font = `${s.w * 9}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    (s.text || '').split('\n').forEach((line, i) => ctx.fillText(line, p[0], p[1] + i * s.w * 11));
  } else if (s.tool === 'box' && p.length >= 4) {
    ctx.strokeRect(p[0], p[1], p[2] - p[0], p[3] - p[1]);
  } else if ((s.tool === 'line' || s.tool === 'arrow') && p.length >= 4) {
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke();
    if (s.tool === 'arrow') {
      const a = Math.atan2(p[3] - p[1], p[2] - p[0]), len = 18 + s.w * 3;
      ctx.beginPath(); ctx.moveTo(p[2], p[3]);
      ctx.lineTo(p[2] - len * Math.cos(a - 0.45), p[3] - len * Math.sin(a - 0.45));
      ctx.moveTo(p[2], p[3]);
      ctx.lineTo(p[2] - len * Math.cos(a + 0.45), p[3] - len * Math.sin(a + 0.45));
      ctx.stroke();
    }
  } else {
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    if (p.length === 2) ctx.lineTo(p[0] + 0.1, p[1]);
    ctx.stroke();
  }
  ctx.restore();
}

function near(s: Stroke, x: number, y: number) {
  const p = s.pts;
  if (s.tool === 'box' && p.length >= 4) return x >= Math.min(p[0], p[2]) - 0.02 && x <= Math.max(p[0], p[2]) + 0.02 && y >= Math.min(p[1], p[3]) - 0.02 && y <= Math.max(p[1], p[3]) + 0.02;
  for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i] - x, (p[i + 1] - y) * 0.75) < 0.025) return true;
  return false;
}

export function Whiteboard({ classroomId, isHost, height = '62vh' }: { classroomId: string; isHost: boolean; height?: string }) {
  const [board, setBoard] = useState<Board>({ pages: [[]], page: 0, bg: 'plain' });
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(4);
  const [tools, setTools] = useState(false);
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const [note, setNote] = useState('');
  // where the text box is open on the board, and what is typed in it
  const [typing, setTyping] = useState<{ x: number; y: number; value: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  const channel = useRef<RealtimeChannel | null>(null);
  const drawing = useRef<Stroke | null>(null);
  const lastSent = useRef(0);
  const pinch = useRef<{ d: number; s: number; x: number; y: number; cx: number; cy: number } | null>(null);
  const pan = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const send = useCallback((event: string, payload: object) => {
    channel.current?.send({ type: 'broadcast', event, payload });
  }, []);

  /* ----- live channel ----- */
  useEffect(() => {
    const sb = createClient();
    const ch = sb.channel(`board-${classroomId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    if (isHost) {
      ch.on('broadcast', { event: 'hello' }, () => ch.send({ type: 'broadcast', event: 'state', payload: boardRef.current }));
    } else {
      ch.on('broadcast', { event: 'state' }, ({ payload }) => { setBoard(payload as Board); setDraft(null); })
        .on('broadcast', { event: 'add' }, ({ payload }) => {
          const { page, stroke } = payload as { page: number; stroke: Stroke };
          setDraft(null);
          setBoard(b => { const pages = b.pages.map(x => x.slice()); while (pages.length <= page) pages.push([]); pages[page].push(stroke); return { ...b, pages }; });
        })
        .on('broadcast', { event: 'draft' }, ({ payload }) => setDraft((payload as { stroke: Stroke }).stroke))
        .on('broadcast', { event: 'remove' }, ({ payload }) => {
          const { page, id } = payload as { page: number; id: string };
          setBoard(b => ({ ...b, pages: b.pages.map((x, i) => (i === page ? x.filter(s => s.id !== id) : x)) }));
        });
    }
    ch.subscribe(status => { if (status === 'SUBSCRIBED' && !isHost) ch.send({ type: 'broadcast', event: 'hello', payload: {} }); });
    return () => { channel.current = null; sb.removeChannel(ch); };
  }, [classroomId, isHost]);

  // the host's page, background and clears go out as the whole board: simple and always right
  const setAndShare = (next: Board) => { setBoard(next); send('state', next); };

  /* ----- drawing the canvas ----- */
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    drawBg(ctx, board.bg);
    (board.pages[board.page] || []).forEach(s => drawStroke(ctx, s));
    if (draft) drawStroke(ctx, draft);
  }, [board, draft]);

  /* ----- the teacher's pen ----- */
  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [r3(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))), r3(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))];
  };
  const palette = board.bg === 'chalk' ? CHALK : COLORS;

  const down = (e: React.PointerEvent) => {
    if (!isHost || e.pointerType === 'touch' && pinch.current) return;
    const [x, y] = at(e);
    if (tool === 'erase') {
      const strokes = board.pages[board.page];
      const hit = [...strokes].reverse().find(s => near(s, x, y));
      if (hit) { setBoard(b => ({ ...b, pages: b.pages.map((p, i) => (i === b.page ? p.filter(s => s.id !== hit.id) : p)) })); send('remove', { page: board.page, id: hit.id }); }
      return;
    }
    if (tool === 'text') {
      e.preventDefault();
      setTyping({ x, y, value: '' });
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drawing.current = { id: uid(), tool, color: palette[color], w: size, pts: [x, y] };
    setDraft(drawing.current);
  };
  const move = (e: React.PointerEvent) => {
    const s = drawing.current;
    if (!s) return;
    const [x, y] = at(e);
    if (s.tool === 'pen' || s.tool === 'hl') s.pts = [...s.pts, x, y];
    else s.pts = [s.pts[0], s.pts[1], x, y];
    setDraft({ ...s });
    const now = Date.now();
    if (now - lastSent.current > 70) { lastSent.current = now; send('draft', { stroke: s }); }
  };
  const commit = (s: Stroke) => {
    setDraft(null);
    setBoard(b => { const pages = b.pages.map(x => x.slice()); pages[b.page].push(s); return { ...b, pages }; });
    send('add', { page: boardRef.current.page, stroke: s });
  };
  const up = () => {
    const s = drawing.current;
    drawing.current = null;
    if (s) commit(s);
  };

  const placeText = () => {
    const t = typing; setTyping(null);
    if (t?.value.trim()) commit({ id: uid(), tool: 'text', color: palette[color], w: size, pts: [t.x, t.y], text: t.value.trim().slice(0, 300) });
  };
  const undo = () => {
    const last = board.pages[board.page].at(-1);
    if (!last) return;
    setBoard(b => ({ ...b, pages: b.pages.map((p, i) => (i === b.page ? p.slice(0, -1) : p)) }));
    send('remove', { page: board.page, id: last.id });
  };
  const clear = () => { if (confirm('Clear this page of the board?')) setAndShare({ ...board, pages: board.pages.map((p, i) => (i === board.page ? [] : p)) }); };
  const goPage = (n: number) => {
    if (n < 0) return;
    const pages = board.pages.map(p => p.slice());
    if (n >= pages.length) { if (!isHost || pages.length >= 20) return; pages.push([]); }
    const next = { ...board, pages, page: n };
    if (isHost) setAndShare(next); else setBoard(next);
  };

  /* ----- students: pinch to zoom, drag to look around ----- */
  const touchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      pinch.current = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: zoom.s, x: zoom.x, y: zoom.y, cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2 };
      drawing.current = null; setDraft(null);
    } else if (!isHost && zoom.s > 1) pan.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, ox: zoom.x, oy: zoom.y };
  };
  const touchMove = (e: React.TouchEvent) => {
    if (pinch.current && e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const p = pinch.current;
      const s = Math.min(4, Math.max(1, p.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / p.d));
      setZoom({ s, x: s === 1 ? 0 : p.x + ((a.clientX + b.clientX) / 2 - p.cx), y: s === 1 ? 0 : p.y + ((a.clientY + b.clientY) / 2 - p.cy) });
    } else if (pan.current) {
      const p = pan.current;
      setZoom(z => ({ ...z, x: p.ox + e.touches[0].clientX - p.x, y: p.oy + e.touches[0].clientY - p.y }));
    }
  };
  const touchEnd = (e: React.TouchEvent) => { if (e.touches.length < 2) pinch.current = null; if (!e.touches.length) pan.current = null; };

  /* ----- keeping the board ----- */
  const pageImages = (): string[] => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    return board.pages.filter(p => p.length).map(p => { drawBg(ctx, board.bg); p.forEach(s => drawStroke(ctx, s)); return c.toDataURL('image/jpeg', 0.85); });
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = canvas.current!.toDataURL('image/png');
    a.download = `whiteboard-page-${board.page + 1}.png`;
    a.click();
  };
  const save = async () => {
    const imgs = pageImages();
    if (!imgs.length) { setNote('The board is empty.'); return; }
    setNote('Saving…');
    try {
      const blob = await pagesToPdf(imgs, W, H);
      const stamp = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      await addFile(classroomId, new File([blob], `Whiteboard ${stamp}.pdf`, { type: 'application/pdf' }));
      setNote('Saved to class materials ✓');
    } catch (err) { setNote(err instanceof Error ? err.message : 'Could not save. Try again.'); }
    setTimeout(() => setNote(''), 3000);
  };

  const btn = 'flex h-10 min-w-[40px] items-center justify-center rounded-full px-2 text-sm font-semibold';
  const TOOLS: { t: Tool; icon: string; label: string }[] = [
    { t: 'pen', icon: '✎', label: 'Pen' }, { t: 'hl', icon: '🖍', label: 'Highlighter' }, { t: 'line', icon: '╱', label: 'Line' },
    { t: 'arrow', icon: '→', label: 'Arrow' }, { t: 'box', icon: '▭', label: 'Box' }, { t: 'text', icon: 'T', label: 'Text' }, { t: 'erase', icon: '⌫', label: 'Eraser' },
  ];

  return (
    <div className="relative flex flex-col overflow-hidden rounded-xl bg-[#2C2C2E]" style={{ height }}>
      {/* the teacher's tools sit above the board, never on top of it; swipe sideways for more */}
      {isHost && (
        <div className="bg-[#161618] text-white">
          <div className="flex items-center gap-1 overflow-x-auto px-1.5 py-1.5" role="toolbar" aria-label="Board tools">
            <button type="button" onClick={undo} aria-label="Undo" className={`${btn} h-11 min-w-[44px] shrink-0 bg-white/10`}>↶</button>
            <button type="button" onClick={() => setTools(t => !t)} aria-expanded={tools} aria-label="Colours, size and paper"
              className={`${btn} h-11 min-w-[44px] shrink-0 ${tools ? 'bg-white' : 'bg-white/10'}`}><span className="h-5 w-5 rounded-full ring-2 ring-white/70" style={{ background: palette[color] }} /></button>
            <span className="mx-1 h-6 w-px shrink-0 bg-white/20" />
            {TOOLS.map(x => (
              <button key={x.t} type="button" onClick={() => { setTool(x.t); setTyping(null); }} aria-pressed={tool === x.t} aria-label={x.label} title={x.label}
                className={`${btn} h-11 min-w-[44px] shrink-0 ${tool === x.t ? 'bg-white text-black' : 'bg-white/10'}`}>{x.icon}</button>
            ))}
          </div>
          {tools && (
            <div className="space-y-2 border-t border-white/10 px-2 py-2">
              <div className="flex flex-wrap items-center gap-2">
                {palette.map((c, i) => (
                  <button key={c} type="button" onClick={() => setColor(i)} aria-label={`Colour ${i + 1}`} aria-pressed={color === i}
                    className={`h-9 w-9 rounded-full ring-2 ${color === i ? 'ring-white' : 'ring-transparent'}`} style={{ background: c }} />
                ))}
                <span className="flex-1" />
                {[2, 4, 8].map(w => (
                  <button key={w} type="button" onClick={() => setSize(w)} aria-label={`Size ${w}`} aria-pressed={size === w}
                    className={`${btn} ${size === w ? 'bg-white/20' : ''}`}><span className="rounded-full bg-white" style={{ width: w + 2, height: w + 2 }} /></button>
                ))}
              </div>
              <div className="flex gap-1">
                {(['plain', 'lined', 'grid', 'chalk'] as Bg[]).map(bg => (
                  <button key={bg} type="button" onClick={() => setAndShare({ ...board, bg })} aria-pressed={board.bg === bg}
                    className={`min-h-[36px] flex-1 rounded-lg text-xs font-semibold capitalize ${board.bg === bg ? 'bg-white text-black' : 'bg-white/10'}`}>{bg}</button>
                ))}
                <button type="button" onClick={clear} className="min-h-[36px] flex-1 rounded-lg bg-[#E5484D] text-xs font-semibold">Clear</button>
              </div>
            </div>
          )}
        </div>
      )}
      {typing && (
        <form onSubmit={e => { e.preventDefault(); placeText(); }} className="flex gap-1.5 bg-[#161618] px-2 pb-2">
          <input autoFocus value={typing.value} onChange={e => setTyping({ ...typing, value: e.target.value })} maxLength={300} placeholder="Type for the board" aria-label="Text for the board"
            onKeyDown={e => { if (e.key === 'Escape') setTyping(null); }}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl bg-white px-3 text-[16px] text-black" />
          <button type="submit" className={`${btn} accent-gradient px-4`}>Add</button>
          <button type="button" onClick={() => setTyping(null)} aria-label="Cancel text" className={`${btn} bg-white/10 text-white`}>✕</button>
        </form>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden" onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd}
        onDoubleClick={() => !isHost && setZoom({ s: 1, x: 0, y: 0 })}>
        <div className="flex h-full w-full items-center justify-center" style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`, transformOrigin: 'center' }}>
          <canvas ref={canvas} width={W} height={H} aria-label={`Whiteboard, page ${board.page + 1} of ${board.pages.length}`}
            className="max-h-full max-w-full rounded-md shadow-xl select-none" style={{ aspectRatio: '4 / 3', touchAction: isHost ? 'none' : 'pan-x pan-y', cursor: isHost ? (tool === 'erase' ? 'cell' : 'crosshair') : 'default' }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        </div>
      </div>

      {/* page switcher */}
      <div className="absolute bottom-2 left-2 flex items-center gap-0.5 rounded-full bg-black/70 p-0.5 text-white">
        <button type="button" onClick={() => goPage(board.page - 1)} disabled={board.page === 0} className={`${btn} disabled:opacity-30`} aria-label="Previous board page">‹</button>
        <span className="px-1 text-xs tabular-nums">{board.page + 1}/{board.pages.length}</span>
        <button type="button" onClick={() => goPage(board.page + 1)} disabled={!isHost && board.page >= board.pages.length - 1} className={`${btn} disabled:opacity-30`} aria-label={isHost && board.page === board.pages.length - 1 ? 'New board page' : 'Next board page'}>{isHost && board.page === board.pages.length - 1 ? '+' : '›'}</button>
      </div>

      {/* keep a copy */}
      <div className="absolute bottom-2 right-2 flex gap-1">
        {note && <span className="self-center rounded-full bg-black/70 px-3 py-1 text-xs text-white" role="status">{note}</span>}
        {isHost
          ? <button type="button" onClick={() => void save()} className={`${btn} accent-gradient px-3 text-xs`}>Save to materials</button>
          : <button type="button" onClick={download} className={`${btn} bg-black/70 px-3 text-xs text-white`}>Download</button>}
      </div>

      {!isHost && zoom.s > 1 && <button type="button" onClick={() => setZoom({ s: 1, x: 0, y: 0 })} className={`${btn} absolute right-2 top-2 bg-black/70 px-3 text-xs text-white`}>Fit</button>}
    </div>
  );
}
