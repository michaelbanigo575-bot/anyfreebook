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
export { BOARD_URL } from './boardUrl';

type Tool = 'move' | 'pen' | 'hl' | 'laser' | 'erase' | 'line' | 'arrow' | 'box' | 'oval' | 'tri' | 'diamond' | 'star' | 'text' | 'img';
type Bg = 'plain' | 'lined' | 'grid' | 'dots' | 'graph' | 'music' | 'chalk';
const BGS: Bg[] = ['plain', 'lined', 'grid', 'dots', 'graph', 'music', 'chalk'];
interface Stroke { id: string; tool: Tool; color: string; w: number; pts: number[]; text?: string; fill?: boolean; src?: string }
interface Board { pages: Stroke[][]; page: number; bg: Bg; paper?: string }
const SHAPES = ['box', 'oval', 'tri', 'diamond', 'star'];

const W = 1600, H = 1200;
const COLORS = ['#111111', '#E5484D', '#1A6DF5', '#30A46C', '#F76B15', '#8E4EC6', '#D6409F', '#8B5E34'];
const CHALK = ['#FFFFFF', '#FF8A8C', '#7EB6FF', '#7EE2A8', '#FFE600', '#C9A7FF', '#FF9FD6', '#E8C39E'];
const SYMBOLS = ['π', '√', '²', '³', '∑', '∫', 'θ', 'Δ', 'λ', 'μ', '±', '×', '÷', '≤', '≥', '≠', '≈', '→', '⇌', '°', '∞', '½', '₂', '⁻'];
const MAX_IMAGES = 6;
// pictures are drawn from a cache; the board redraws when one finishes loading
const pictures = new Map<string, HTMLImageElement>();
let repaint = () => {};
function picture(src: string) {
  let im = pictures.get(src);
  if (!im) { im = new Image(); im.onload = () => repaint(); im.src = src; pictures.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}

/** Shrinks a photo until it is small enough to travel on the class's live channel. */
async function shrink(file: File): Promise<{ src: string; ratio: number }> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement('canvas');
    let max = 1100, q = 0.75, src = '';
    for (let i = 0; i < 8; i++) {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      src = c.toDataURL('image/jpeg', q);
      if (src.length < 120_000) break;
      max *= 0.8; q -= 0.05;
    }
    return { src, ratio: c.width / c.height };
  } finally { URL.revokeObjectURL(url); }
}
const uid = () => Math.random().toString(36).slice(2, 10);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function drawBg(ctx: CanvasRenderingContext2D, bg: Bg, paper?: string) {
  ctx.fillStyle = paper || (bg === 'chalk' ? '#1F3A2E' : '#FFFFFF');
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = bg === 'chalk' ? 'rgba(255,255,255,.06)' : '#E4E6EB';
  ctx.lineWidth = 2;
  if (bg === 'lined') for (let y = 80; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  if (bg === 'dots') { ctx.fillStyle = '#C5C9D2'; for (let x = 50; x < W; x += 50) for (let y = 50; y < H; y += 50) ctx.fillRect(x - 2, y - 2, 4, 4); }
  if (bg === 'music') for (let y = 150; y < H - 100; y += 220) for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(60, y + i * 22); ctx.lineTo(W - 60, y + i * 22); ctx.stroke(); }
  if (bg === 'grid' || bg === 'graph') {
    for (let x = 50; x < W; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 50; y < H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  if (bg === 'graph') { ctx.strokeStyle = '#555B66'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke(); }
}

function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const p = s.pts.map((v, i) => v * (i % 2 ? H : W));
  if (p.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = s.w * 2.5;
  if (s.tool === 'hl') { ctx.globalAlpha = 0.3; ctx.lineWidth = s.w * 5; }
  if (s.tool === 'img') {
    const im = s.src?.startsWith('data:image/') ? picture(s.src) : null;
    if (im) ctx.drawImage(im, p[0], p[1], p[2] - p[0], p[3] - p[1]);
  } else if (s.tool === 'text') {
    ctx.font = `${s.w * 9}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    (s.text || '').split('\n').forEach((line, i) => ctx.fillText(line, p[0], p[1] + i * s.w * 11));
  } else if (s.tool === 'box' && p.length >= 4) {
    if (s.fill) { ctx.globalAlpha = 0.25; ctx.fillRect(p[0], p[1], p[2] - p[0], p[3] - p[1]); ctx.globalAlpha = 1; }
    ctx.strokeRect(p[0], p[1], p[2] - p[0], p[3] - p[1]);
  } else if (['oval', 'tri', 'diamond', 'star'].includes(s.tool) && p.length >= 4) {
    ctx.beginPath();
    const cx = (p[0] + p[2]) / 2, cy = (p[1] + p[3]) / 2;
    if (s.tool === 'diamond') { ctx.moveTo(cx, p[1]); ctx.lineTo(p[2], cy); ctx.lineTo(cx, p[3]); ctx.lineTo(p[0], cy); ctx.closePath(); }
    else if (s.tool === 'star') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? 0.42 : 1; ctx.lineTo(cx + k * (p[2] - p[0]) / 2 * Math.cos(a), cy + k * (p[3] - p[1]) / 2 * Math.sin(a)); }
      ctx.closePath();
    } else if (s.tool === 'oval') ctx.ellipse((p[0] + p[2]) / 2, (p[1] + p[3]) / 2, Math.abs(p[2] - p[0]) / 2, Math.abs(p[3] - p[1]) / 2, 0, 0, Math.PI * 2);
    else { ctx.moveTo((p[0] + p[2]) / 2, p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[0], p[3]); ctx.closePath(); }
    if (s.fill) { ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.stroke();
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

/** The box around a thing on the board, in board units (0 to 1). */
function bounds(s: Stroke) {
  const xs = s.pts.filter((_, i) => !(i % 2)), ys = s.pts.filter((_, i) => i % 2);
  const tw = s.tool === 'text' ? Math.max(...(s.text || '').split('\n').map(l => l.length)) * s.w * 5 / W : 0;
  const th = s.tool === 'text' ? (s.text || '').split('\n').length * s.w * 11 / H : 0;
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs) + tw, y2: Math.max(...ys) + th };
}

function near(s: Stroke, x: number, y: number) {
  const p = s.pts, R = 0.03;
  if ((SHAPES.includes(s.tool) || s.tool === 'img') && p.length >= 4) return x >= Math.min(p[0], p[2]) - 0.02 && x <= Math.max(p[0], p[2]) + 0.02 && y >= Math.min(p[1], p[3]) - 0.02 && y <= Math.max(p[1], p[3]) + 0.02;
  if (s.tool === 'text') {
    const lines = (s.text || '').split('\n');
    const w = Math.max(...lines.map(l => l.length)) * s.w * 5 / W, h = lines.length * s.w * 11 / H;
    return x >= p[0] - 0.02 && x <= p[0] + w + 0.02 && y >= p[1] - 0.02 && y <= p[1] + h + 0.02;
  }
  // distance to the nearest stretch of the line, not only to its points
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1] * 0.75, bx = p[i + 2] ?? ax, by = p[i + 3] === undefined ? ay : p[i + 3] * 0.75;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.min(1, Math.max(0, ((x - ax) * dx + (y * 0.75 - ay) * dy) / len)) : 0;
    if (Math.hypot(ax + t * dx - x, ay + t * dy - y * 0.75) < R) return true;
  }
  return false;
}

export function Whiteboard({ classroomId, isHost, height = '62vh', onBack, onStop, extra }: { classroomId: string; isHost: boolean; height?: string; onBack?: () => void; onStop?: () => void; extra?: React.ReactNode }) {
  const [board, setBoard] = useState<Board>({ pages: [[]], page: 0, bg: 'plain' });
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(4);
  const [custom, setCustom] = useState<string | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tools, setTools] = useState(false);
  const [fill, setFill] = useState(false);
  const [full, setFull] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [laser, setLaser] = useState<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [history, setHistory] = useState<{ undo: { page: number; strokes: Stroke[] }[]; redo: { page: number; strokes: Stroke[] }[] }>({ undo: [], redo: [] });
  const grab = useRef<{ x: number; y: number; stroke: Stroke; resize?: boolean } | null>(null);
  const laserOff = useRef<ReturnType<typeof setTimeout> | null>(null);
  const photo = useRef<HTMLInputElement>(null);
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

  // a page goes out in pieces small enough for the live channel
  const sendPage = useCallback((page: number, strokes: Stroke[]) => {
    let part: Stroke[] = [], size = 0, first = true;
    const flush = () => { send('chunk', { page, strokes: part, reset: first }); first = false; part = []; size = 0; };
    for (const s of strokes) {
      const n = (s.src?.length ?? 0) + s.pts.length * 7 + (s.text?.length ?? 0) + 80;
      if (part.length && size + n > 150_000) flush();
      part.push(s); size += n;
    }
    flush();
  }, [send]);
  const sendAll = useCallback((b: Board) => {
    send('meta', { page: b.page, bg: b.bg, paper: b.paper, count: b.pages.length });
    b.pages.forEach((strokes, i) => sendPage(i, strokes));
  }, [send, sendPage]);

  const showLaser = useCallback((pt: { x: number; y: number }) => {
    setLaser(pt);
    if (laserOff.current) clearTimeout(laserOff.current);
    laserOff.current = setTimeout(() => setLaser(null), 900);
  }, []);

  /* ----- live channel ----- */
  useEffect(() => {
    // the teacher's board survives a refresh: it is kept on their own device for the day
    if (isHost) {
      try {
        const kept = JSON.parse(localStorage.getItem(`afb_board_${classroomId}`) || 'null') as { at: number; board: Board } | null;
        if (kept && Date.now() - kept.at < 12 * 3600_000) { boardRef.current = kept.board; setBoard(kept.board); }
      } catch { /* start with a clean board */ }
    }
    const sb = createClient();
    const ch = sb.channel(`board-${classroomId}`, { config: { broadcast: { self: false } } });
    channel.current = ch;
    if (isHost) {
      ch.on('broadcast', { event: 'hello' }, () => sendAll(boardRef.current));
    } else {
      const put = (b: Board, page: number, change: (list: Stroke[]) => Stroke[]) => {
        const pages = b.pages.slice();
        while (pages.length <= page) pages.push([]);
        pages[page] = change(pages[page]);
        return { ...b, pages };
      };
      ch.on('broadcast', { event: 'meta' }, ({ payload }) => {
        const m = payload as { page: number; bg: Bg; paper?: string; count: number };
        setDraft(null);
        setBoard(b => ({ page: m.page, bg: m.bg, paper: m.paper, pages: Array.from({ length: Math.min(20, m.count) }, (_, i) => b.pages[i] ?? []) }));
      })
        .on('broadcast', { event: 'chunk' }, ({ payload }) => {
          const { page, strokes, reset } = payload as { page: number; strokes: Stroke[]; reset: boolean };
          setDraft(null);
          setBoard(b => put(b, page, list => (reset ? strokes : [...list, ...strokes])));
        })
        .on('broadcast', { event: 'add' }, ({ payload }) => {
          const { page, stroke } = payload as { page: number; stroke: Stroke };
          setDraft(null);
          setBoard(b => put(b, page, list => [...list.filter(s => s.id !== stroke.id), stroke]));
        })
        .on('broadcast', { event: 'draft' }, ({ payload }) => setDraft((payload as { stroke: Stroke }).stroke))
        .on('broadcast', { event: 'laser' }, ({ payload }) => showLaser(payload as { x: number; y: number }));
    }
    ch.subscribe(status => { if (status !== 'SUBSCRIBED') return; if (isHost) sendAll(boardRef.current); else ch.send({ type: 'broadcast', event: 'hello', payload: {} }); });
    return () => { channel.current = null; sb.removeChannel(ch); };
  }, [classroomId, isHost, sendAll, showLaser]);

  useEffect(() => {
    if (!isHost || !board.pages.some(p => p.length)) return;
    const t = setTimeout(() => { try { localStorage.setItem(`afb_board_${classroomId}`, JSON.stringify({ at: Date.now(), board })); } catch { /* full: not kept */ } }, 600);
    return () => clearTimeout(t);
  }, [board, classroomId, isHost]);

  // paper and page changes
  const setAndShare = (next: Board) => { setBoard(next); setSelected(null); send('meta', { page: next.page, bg: next.bg, paper: next.paper, count: next.pages.length }); };

  /* ----- drawing the canvas ----- */
  useEffect(() => { repaint = () => setLoaded(n => n + 1); return () => { repaint = () => {}; }; }, []);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    drawBg(ctx, board.bg, board.paper);
    const list = board.pages[board.page] || [];
    // a stroke being dragged is drawn once, where the finger is, and keeps its place in the pile
    list.forEach(s => drawStroke(ctx, draft?.id === s.id ? draft : s));
    if (draft && !list.some(s => s.id === draft.id)) drawStroke(ctx, draft);
    const sel = list.find(s => s.id === selected);
    if (sel) {
      const r = bounds(draft?.id === sel.id ? draft : sel);
      ctx.save(); ctx.setLineDash([14, 10]); ctx.lineWidth = 4; ctx.strokeStyle = '#1A6DF5';
      ctx.strokeRect(r.x1 * W - 14, r.y1 * H - 14, (r.x2 - r.x1) * W + 28, (r.y2 - r.y1) * H + 28);
      ctx.setLineDash([]); ctx.fillStyle = '#1A6DF5';
      ctx.beginPath(); ctx.arc(r.x2 * W + 14, r.y2 * H + 14, 30, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath();
      ctx.moveTo(r.x2 * W, r.y2 * H + 14); ctx.lineTo(r.x2 * W + 28, r.y2 * H + 14); ctx.moveTo(r.x2 * W + 14, r.y2 * H); ctx.lineTo(r.x2 * W + 14, r.y2 * H + 28); ctx.stroke();
      ctx.restore();
    }
  }, [board, draft, selected, loaded]);

  /* ----- the teacher's pen ----- */
  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [r3(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))), r3(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))];
  };
  const palette = board.bg === 'chalk' ? CHALK : COLORS;
  const ink = custom ?? palette[color % palette.length];

  /** Every change to a page goes through here, so it can be undone and everyone gets it. */
  const change = (strokes: Stroke[], tell?: () => void) => {
    const b = boardRef.current, page = b.page;
    setHistory(h => ({ undo: [...h.undo.slice(-40), { page, strokes: b.pages[page] }], redo: [] }));
    const next = { ...b, pages: b.pages.map((p, i) => (i === page ? strokes : p)) };
    boardRef.current = next; setBoard(next);
    if (tell) tell(); else sendPage(page, strokes);
  };
  const commit = (s: Stroke) => {
    setDraft(null);
    change([...boardRef.current.pages[boardRef.current.page].filter(x => x.id !== s.id), s], () => send('add', { page: boardRef.current.page, stroke: s }));
  };

  const down = (e: React.PointerEvent) => {
    if (!isHost || e.pointerType === 'touch' && pinch.current) return;
    const [x, y] = at(e);
    // a tap on the board while the tools are open only closes them
    if (tools) { setTools(false); return; }
    const strokes = board.pages[board.page];
    const picked = tool === 'move' ? strokes.find(s => s.id === selected) : undefined;
    if (picked) {
      const r = bounds(picked);
      if (Math.hypot(x - r.x2 - 14 / W, (y - r.y2 - 14 / H) * 0.75) < 0.05) {
        (e.target as HTMLElement).setPointerCapture(e.pointerId); grab.current = { x, y, stroke: picked, resize: true }; return;
      }
    }
    if (tool === 'erase' || tool === 'move') {
      const hit = [...strokes].reverse().find(s => near(s, x, y));
      if (tool === 'erase') { if (hit) change(strokes.filter(s => s.id !== hit.id)); return; }
      setSelected(hit?.id ?? null);
      if (!hit) setTool('pen');   // a tap on empty board leaves the selection
      if (hit) { (e.target as HTMLElement).setPointerCapture(e.pointerId); grab.current = { x, y, stroke: hit }; }
      return;
    }
    if (tool === 'text') {
      e.preventDefault();
      setTyping({ x, y, value: '' });
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (tool === 'laser') { drawing.current = { id: 'laser', tool, color: '', w: 0, pts: [x, y] }; showLaser({ x, y }); send('laser', { x, y }); return; }
    drawing.current = { id: uid(), tool, color: ink, w: size, pts: [x, y], ...(fill && SHAPES.includes(tool) ? { fill: true } : {}) };
    setDraft(drawing.current);
    // holding still on something picks it up, ready to move or change
    const under = [...strokes].reverse().find(s => near(s, x, y));
    if (under) hold.current = setTimeout(() => { drawing.current = null; setDraft(null); send('draft', { stroke: null }); setTool('move'); setSelected(under.id); grab.current = { x, y, stroke: under }; }, 500);
  };
  const move = (e: React.PointerEvent) => {
    const g = grab.current, s = drawing.current;
    if (!g && !s) return;
    const [x, y] = at(e);
    const start = s?.pts;
    if (hold.current && start && Math.hypot(x - start[0], y - start[1]) > 0.012) { clearTimeout(hold.current); hold.current = null; }
    const now = Date.now(), due = now - lastSent.current > 80;
    if (g) {
      let stroke = { ...g.stroke, pts: g.stroke.pts.map((v, i) => r3(v + (i % 2 ? y - g.y : x - g.x))) };
      if (g.resize) {
        const r = bounds(g.stroke);
        const k = Math.max(0.15, Math.min(8, Math.hypot(x - r.x1, y - r.y1) / Math.max(0.02, Math.hypot(g.x - r.x1, g.y - r.y1))));
        stroke = { ...g.stroke, pts: g.stroke.pts.map((v, i) => r3((i % 2 ? r.y1 : r.x1) + (v - (i % 2 ? r.y1 : r.x1)) * k)), ...(g.stroke.tool === 'text' ? { w: Math.max(1, Math.round(g.stroke.w * k * 10) / 10) } : {}) };
      }
      setDraft(stroke);
      if (due) { lastSent.current = now; send('draft', { stroke }); }
      return;
    }
    if (s!.tool === 'laser') { showLaser({ x, y }); if (due) { lastSent.current = now; send('laser', { x, y }); } return; }
    s!.pts = s!.tool === 'pen' || s!.tool === 'hl' ? [...s!.pts, x, y] : [s!.pts[0], s!.pts[1], x, y];
    setDraft({ ...s! });
    if (due) { lastSent.current = now; send('draft', { stroke: s }); }
  };
  const up = () => {
    if (hold.current) { clearTimeout(hold.current); hold.current = null; }
    const s = drawing.current;
    drawing.current = null;
    if (grab.current) {
      const was = grab.current.stroke; grab.current = null;
      if (draft && draft.id === was.id) { const moved = draft; setDraft(null); change(boardRef.current.pages[boardRef.current.page].map(x => (x.id === moved.id ? moved : x))); }
      return;
    }
    if (s && s.tool !== 'laser') commit(s);
  };

  const placeText = () => {
    const t = typing; setTyping(null);
    if (t?.value.trim()) commit({ id: uid(), tool: 'text', color: ink, w: size, pts: [t.x, t.y], text: t.value.trim().slice(0, 300) });
  };
  const step = (from: 'undo' | 'redo') => {
    const last = history[from].at(-1);
    if (!last) return;
    const to = from === 'undo' ? 'redo' : 'undo';
    const b = boardRef.current;
    if (last.page >= b.pages.length) return;
    setHistory({ ...history, [from]: history[from].slice(0, -1), [to]: [...history[to], { page: last.page, strokes: b.pages[last.page] }] });
    const next = { ...b, page: last.page, pages: b.pages.map((p, i) => (i === last.page ? last.strokes : p)) };
    boardRef.current = next; setBoard(next); setSelected(null);
    send('meta', { page: next.page, bg: next.bg, paper: next.paper, count: next.pages.length });
    sendPage(last.page, last.strokes);
  };
  const clear = () => { if (confirm('Clear this page of the board? You can undo it.')) { setSelected(null); change([]); } };
  const reshape = (pages: Stroke[][], page: number) => {
    const next = { ...boardRef.current, pages, page };
    boardRef.current = next; setBoard(next); setSelected(null); setHistory({ undo: [], redo: [] }); sendAll(next);
  };
  const duplicatePage = () => { const p = board.pages; if (p.length < 20) reshape([...p.slice(0, board.page + 1), p[board.page].map(s => ({ ...s, id: uid() })), ...p.slice(board.page + 1)], board.page + 1); };
  const deletePage = () => { if (board.pages.length > 1 && confirm('Delete this page?')) reshape(board.pages.filter((_, i) => i !== board.page), Math.max(0, board.page - 1)); };

  const onSelected = (what: 'delete' | 'copy' | 'front' | 'back') => {
    const list = board.pages[board.page], s = list.find(x => x.id === selected);
    if (!s) return;
    if (what === 'delete') { change(list.filter(x => x.id !== s.id)); setSelected(null); return; }
    if (what === 'front' || what === 'back') { const rest = list.filter(x => x.id !== s.id); change(what === 'front' ? [...rest, s] : [s, ...rest]); return; }
    const twin = { ...s, id: uid(), pts: s.pts.map(v => r3(v + 0.03)) };
    commit(twin); setSelected(twin.id);
  };

  const recolour = (c: string) => change(board.pages[board.page].map(x => (x.id === selected && x.tool !== 'img' ? { ...x, color: c } : x)));

  const addPicture = async (file?: File) => {
    if (!file) return;
    if (board.pages.flat().filter(s => s.tool === 'img').length >= MAX_IMAGES) { setNote(`The board holds up to ${MAX_IMAGES} pictures.`); setTimeout(() => setNote(''), 3000); return; }
    try {
      const { src, ratio } = await shrink(file);
      // fit inside the middle of the board, keeping its shape
      let w = 0.6, h = (w * W) / ratio / H;
      if (h > 0.7) { h = 0.7; w = (h * H * ratio) / W; }
      const s: Stroke = { id: uid(), tool: 'img', color: '', w: 0, pts: [r3(0.5 - w / 2), r3(0.5 - h / 2), r3(0.5 + w / 2), r3(0.5 + h / 2)], src };
      commit(s); setTool('move'); setSelected(s.id);
    } catch { setNote('That picture could not be opened.'); setTimeout(() => setNote(''), 3000); }
  };
  // draw on top of a picture without losing the pen: Ctrl/Cmd+Z undoes, Ctrl+Y redoes
  const keys = (e: React.KeyboardEvent) => {
    if (!isHost || !(e.ctrlKey || e.metaKey)) return;
    if (e.key === 'z') { e.preventDefault(); step('undo'); }
    if (e.key === 'y') { e.preventDefault(); step('redo'); }
  };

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
    return board.pages.filter(p => p.length).map(p => { drawBg(ctx, board.bg, board.paper); p.forEach(s => drawStroke(ctx, s)); return c.toDataURL('image/jpeg', 0.85); });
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
    { t: 'pen', icon: '✎', label: 'Pen' }, { t: 'hl', icon: '🖍', label: 'Highlighter' }, { t: 'erase', icon: '⌫', label: 'Eraser' }, { t: 'text', icon: 'T', label: 'Text' },
    { t: 'laser', icon: '🔴', label: 'Laser pointer' }, { t: 'move', icon: '✥', label: 'Move or delete' }, { t: 'line', icon: '╱', label: 'Line' },
    { t: 'arrow', icon: '→', label: 'Arrow' }, { t: 'box', icon: '▭', label: 'Box' }, { t: 'oval', icon: '◯', label: 'Circle' }, { t: 'tri', icon: '△', label: 'Triangle' }, { t: 'diamond', icon: '◇', label: 'Diamond' }, { t: 'star', icon: '☆', label: 'Star' },
  ];
  const tb = `${btn} h-11 min-w-[44px] shrink-0`;
  const wide = 'min-h-[40px] flex-1 whitespace-nowrap rounded-lg bg-white/10 px-2 text-xs font-semibold disabled:opacity-30';

  return (
    <div className={`flex flex-col overflow-hidden bg-[#2C2C2E] ${full ? 'fixed inset-0 z-[95]' : 'relative rounded-xl'}`} style={{ height: full ? '100dvh' : height }} onKeyDown={keys} tabIndex={-1}>
      {/* the teacher's tools sit above the board, never on top of it; swipe sideways for more */}
      {isHost && (
        <div className="absolute inset-x-0 top-0 z-30 bg-[#161618]/60 text-white backdrop-blur-md">
          <div className="flex items-center gap-1 overflow-x-auto px-1.5 py-1.5" role="toolbar" aria-label="Board tools">
            <button type="button" onClick={() => step('undo')} disabled={!history.undo.length} aria-label="Undo" className={`${tb} bg-white/10 disabled:opacity-30`}>↶</button>
            <button type="button" onClick={() => step('redo')} disabled={!history.redo.length} aria-label="Redo" className={`${tb} bg-white/10 disabled:opacity-30`}>↷</button>
            <button type="button" onClick={() => setTools(t => !t)} aria-expanded={tools} aria-label="Tools, colours and paper"
              className={`${tb} gap-2 px-3 ${tools ? 'bg-white text-black' : 'bg-white/10'}`}><span className="h-5 w-5 rounded-full ring-2 ring-white/70" style={{ background: ink }} />Tools</button>
            <button type="button" onClick={() => photo.current?.click()} aria-label="Put a picture on the board" title="Picture" className={`${tb} bg-white/10`}>🖼</button>
            {onStop && <button type="button" onClick={onStop} className={`${tb} ml-auto px-3 text-xs text-[#ff8a8c]`}>Stop showing</button>}
            <input ref={photo} type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void addPicture(f); }} />
          </div>
          {tools && (
            <div className="max-h-[40dvh] space-y-2 overflow-y-auto border-t border-white/10 px-2 py-2">
              <div className="grid grid-cols-7 gap-1 sm:grid-cols-[repeat(13,minmax(0,1fr))]">
                {TOOLS.map(x => (
                  <button key={x.t} type="button" onClick={() => { setTool(x.t); setTyping(null); setTools(false); if (x.t !== 'move') setSelected(null); }} aria-pressed={tool === x.t} aria-label={x.label} title={x.label}
                    className={`${btn} h-11 ${tool === x.t ? 'bg-white text-black' : 'bg-white/10'}`}>{x.icon}</button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {palette.map((c, i) => (
                  <button key={c} type="button" onClick={() => { setColor(i); setCustom(null); }} aria-label={`Colour ${i + 1}`} aria-pressed={!custom && color === i}
                    className={`h-9 w-9 rounded-full ring-2 ${!custom && color === i ? 'ring-white' : 'ring-transparent'}`} style={{ background: c }} />
                ))}
                <label className={`relative h-9 w-9 rounded-full ring-2 ${custom ? 'ring-white' : 'ring-transparent'}`} style={{ background: 'conic-gradient(#f44,#fd0,#4c4,#0cc,#46f,#c4c,#f44)' }}>
                  <input type="color" value={ink} onChange={e => setCustom(e.target.value)} aria-label="Any pen colour" className="absolute inset-0 h-full w-full opacity-0" />
                </label>
              </div>
              <div className="flex items-center gap-2">
                {[2, 4, 8, 14].map(w => (
                  <button key={w} type="button" onClick={() => setSize(w)} aria-label={`Size ${w}`} aria-pressed={size === w}
                    className={`${btn} ${size === w ? 'bg-white/20' : ''}`}><span className="rounded-full bg-white" style={{ width: w + 2, height: w + 2 }} /></button>
                ))}
                <button type="button" onClick={() => setFill(f => !f)} aria-pressed={fill} className={`${wide} ${fill ? '!bg-white text-black' : ''}`}>Fill shapes</button>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto" aria-label="Paper">
                <label className="relative h-9 w-9 shrink-0 rounded-full ring-2 ring-white/60" style={{ background: 'conic-gradient(#f44,#fd0,#4c4,#0cc,#46f,#c4c,#f44)' }}>
                  <input type="color" value={board.paper ?? '#ffffff'} onChange={e => setAndShare({ ...board, bg: board.bg === 'chalk' ? 'plain' : board.bg, paper: e.target.value })} aria-label="Board colour" className="absolute inset-0 h-full w-full opacity-0" />
                </label>
                {BGS.filter(bg => bg !== 'plain' && bg !== 'chalk').map(bg => (
                  <button key={bg} type="button" onClick={() => setAndShare({ ...board, bg: board.bg === bg ? 'plain' : bg })} aria-pressed={board.bg === bg}
                    className={`${wide} capitalize ${board.bg === bg ? '!bg-white text-black' : ''}`}>{bg}</button>
                ))}
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={duplicatePage} disabled={board.pages.length >= 20} className={wide}>Copy page</button>
                <button type="button" onClick={deletePage} disabled={board.pages.length < 2} className={wide}>Delete page</button>
                <button type="button" onClick={clear} className={`${wide} !bg-[#E5484D]`}>Clear page</button>
              </div>
            </div>
          )}
          {selected && tool === 'move' && (
            <div className="flex gap-1 px-2 pb-2">
              <label className="relative h-10 w-10 shrink-0 rounded-full ring-2 ring-white/60" style={{ background: 'conic-gradient(#f44,#fd0,#4c4,#0cc,#46f,#c4c,#f44)' }}>
                <input type="color" defaultValue="#1a6df5" onChange={e => recolour(e.target.value)} aria-label="Colour of the selected item" className="absolute inset-0 h-full w-full opacity-0" />
              </label>
              <button type="button" onClick={() => onSelected('copy')} className={wide}>Duplicate</button>
              <button type="button" onClick={() => onSelected('front')} className={wide}>To front</button>
              <button type="button" onClick={() => onSelected('back')} className={wide}>To back</button>
              <button type="button" onClick={() => onSelected('delete')} className={`${wide} !bg-[#E5484D]`}>Delete</button>
              <button type="button" onClick={() => setSelected(null)} className={wide}>Done</button>
            </div>
          )}
        </div>
      )}
      {typing && (
        <div className="absolute inset-x-0 bottom-14 z-20 bg-[#161618]/90">
        <div className="flex gap-1 overflow-x-auto px-2 pt-1" aria-label="Maths and science symbols">
          {SYMBOLS.map(c => <button key={c} type="button" onClick={() => setTyping({ ...typing, value: typing.value + c })} className="h-9 min-w-[36px] shrink-0 rounded-lg bg-white/10 text-white">{c}</button>)}
        </div>
        <form onSubmit={e => { e.preventDefault(); placeText(); }} className="flex gap-1.5 px-2 py-2">
          <input autoFocus value={typing.value} onChange={e => setTyping({ ...typing, value: e.target.value })} maxLength={300} placeholder="Type for the board" aria-label="Text for the board"
            onKeyDown={e => { if (e.key === 'Escape') setTyping(null); }}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl bg-white px-3 text-[16px] text-black" />
          <button type="submit" className={`${btn} accent-gradient px-4`}>Add</button>
          <button type="button" onClick={() => setTyping(null)} aria-label="Cancel text" className={`${btn} bg-white/10 text-white`}>✕</button>
        </form>
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden" onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd}
        onDoubleClick={() => !isHost && setZoom({ s: 1, x: 0, y: 0 })}>
        <div className="relative flex h-full w-full items-center justify-center" style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`, transformOrigin: 'center' }}>
          <div className="relative flex h-full w-full items-center justify-center [container-type:size]">
          <div className="relative" style={{ width: 'min(100cqw, 133.333cqh)', aspectRatio: '4 / 3' }}>
          <canvas ref={canvas} width={W} height={H} aria-label={`Whiteboard, page ${board.page + 1} of ${board.pages.length}`}
            className="h-full w-full rounded-md shadow-xl select-none" style={{ touchAction: isHost ? 'none' : 'pan-x pan-y', cursor: isHost ? (tool === 'erase' ? 'cell' : 'crosshair') : 'default' }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          {laser && <span aria-hidden className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 ring-4 ring-red-500/30" style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }} />}
          </div>
          </div>
        </div>
      </div>

      {isHost && tool !== 'pen' && !tools && !typing && (
        <button type="button" onClick={() => { setTool('pen'); setSelected(null); }} aria-label="Back to pen" className="absolute bottom-16 right-3 z-10 flex flex-col items-center text-[10px] font-semibold text-[#8a6d2f]">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e6d3a3] text-lg text-[#1a1710] shadow-lg">✎</span><span className="mt-0.5 rounded-full bg-black/70 px-1.5 text-white">Pen</span>
        </button>
      )}

      {/* page switcher */}
      <div className={`absolute left-2 flex items-center gap-0.5 rounded-full bg-black/70 p-0.5 text-white ${onBack ? 'bottom-14' : 'bottom-2'}`}>
        <button type="button" onClick={() => goPage(board.page - 1)} disabled={board.page === 0} className={`${btn} disabled:opacity-30`} aria-label="Previous board page">‹</button>
        <span className="px-1 text-xs tabular-nums">{board.page + 1}/{board.pages.length}</span>
        <button type="button" onClick={() => goPage(board.page + 1)} disabled={!isHost && board.page >= board.pages.length - 1} className={`${btn} disabled:opacity-30`} aria-label={isHost && board.page === board.pages.length - 1 ? 'New board page' : 'Next board page'}>{isHost && board.page === board.pages.length - 1 ? '+' : '›'}</button>
      </div>

      {/* keep a copy */}
      <div className="absolute bottom-2 right-2 flex gap-1">
        {extra}
        {onBack
          ? <button type="button" onClick={onBack} className={`${btn} bg-black/70 px-3 text-xs text-white`}>Back to class</button>
          : <button type="button" onClick={() => setFull(f => !f)} aria-label={full ? 'Leave full screen' : 'Full screen'} className={`${btn} bg-black/70 ${full ? 'px-3 text-xs' : ''} text-white`}>{full ? 'Back to class' : '⛶'}</button>}
        {note && <span className="self-center rounded-full bg-black/70 px-3 py-1 text-xs text-white" role="status">{note}</span>}
        {isHost
          ? <button type="button" onClick={() => void save()} className={`${btn} accent-gradient px-3 text-xs`}>{onBack ? 'Save' : 'Save to materials'}</button>
          : <button type="button" onClick={download} className={`${btn} bg-black/70 px-3 text-xs text-white`}>Download</button>}
      </div>

      {!isHost && zoom.s > 1 && <button type="button" onClick={() => setZoom({ s: 1, x: 0, y: 0 })} className={`${btn} absolute right-2 top-2 bg-black/70 px-3 text-xs text-white`}>Fit</button>}
    </div>
  );
}
