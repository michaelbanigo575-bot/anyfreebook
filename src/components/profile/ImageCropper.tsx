'use client';

import { useEffect, useRef, useState } from 'react';
import { FocusPopup } from '@/components/ShareSheet';

export type ImageKind = 'avatar' | 'banner';
export const IMAGE_SIZE: Record<ImageKind, { w: number; h: number }> = { avatar: { w: 512, h: 512 }, banner: { w: 1500, h: 500 } };

/**
 * Drag and zoom to choose what shows. The result is a freshly drawn JPEG, so it is small and carries
 * none of the original photo's hidden details (such as where it was taken).
 */
export function ImageCropper({ file, kind, onCancel, onDone }: { file: File; kind: ImageKind; onCancel: () => void; onDone: (picture: Blob) => Promise<void> }) {
  const size = IMAGE_SIZE[kind];
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  /** Where the view sits, from 0 (left or top) to 1 (right or bottom). */
  const [at, setAt] = useState({ x: 0.5, y: 0.5 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    // an attempt that was replaced must not report its own closing as a broken picture
    let stale = false;
    img.onload = () => { if (!stale) setImage(img); };
    img.onerror = () => { if (!stale) setError('This picture can’t be opened. Use a JPEG, PNG or WebP.'); };
    img.src = url;
    return () => { stale = true; URL.revokeObjectURL(url); };
  }, [file]);

  // how far the picture is scaled to cover the frame
  const scale = image ? Math.max(size.w / image.width, size.h / image.height) * zoom : 1;
  const spare = image ? { x: image.width * scale - size.w, y: image.height * scale - size.h } : { x: 0, y: 0 };

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !image) return;
    ctx.fillStyle = '#fff'; // JPEG has no see-through parts
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, -spare.x * at.x, -spare.y * at.y, image.width * scale, image.height * scale);
  });

  const move = (dx: number, dy: number) => {
    const shown = canvas.current?.clientWidth || size.w;
    const k = size.w / shown;
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    setAt(p => ({ x: spare.x > 0 ? clamp(p.x - (dx * k) / spare.x) : p.x, y: spare.y > 0 ? clamp(p.y - (dy * k) / spare.y) : p.y }));
  };

  const save = () => {
    setBusy(true); setError('');
    canvas.current?.toBlob(async blob => {
      try {
        if (!blob) throw new Error('empty');
        await onDone(blob);
      } catch { setError('The picture didn’t upload. Check your connection and try again.'); setBusy(false); }
    }, 'image/jpeg', 0.85);
  };

  return (
    <FocusPopup label="Position picture" onClose={() => { if (!busy) onCancel(); }}>
      <p className="font-serif-title text-lg font-bold text-[var(--text)]">Position your {kind === 'banner' ? 'banner' : 'photo'}</p>
      <p className="text-xs text-[var(--text-muted)] mt-1">Drag the picture or use the arrow keys. Use the slider to zoom.</p>
      <canvas
        ref={canvas} width={size.w} height={size.h} tabIndex={0} aria-label="Picture preview"
        className={`mt-3 w-full touch-none cursor-grab border-2 border-[var(--primary)] ${kind === 'avatar' ? 'max-w-[240px] mx-auto block rounded-full' : 'rounded-xl'}`}
        onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => { if (!drag.current) return; move(e.clientX - drag.current.x, e.clientY - drag.current.y); drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onKeyDown={e => { const step = ({ ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as Record<string, number[]>)[e.key]; if (step) { e.preventDefault(); move(step[0], step[1]); } }}
      />
      <label className="mt-3 flex items-center gap-3 text-xs font-semibold text-[var(--text-secondary)]">Zoom
        <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={e => setZoom(+e.target.value)} className="flex-1 min-h-[40px] accent-[var(--primary)]" />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="grid grid-cols-2 gap-2 mt-3">
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-[46px] rounded-xl border border-[var(--border)] text-sm font-semibold text-[var(--text)]">Cancel</button>
        <button type="button" disabled={busy || !image} onClick={save} className="min-h-[46px] rounded-xl bg-[var(--primary)] text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </FocusPopup>
  );
}
