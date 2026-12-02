'use client';

import { useEffect, useState } from 'react';
import { MediaView } from '@/components/chat/MediaParts';
import { shrinkImage } from '@/lib/chat/image';
import type { MediaInfo } from '@/lib/chat/media';

const base = { id: 'x', size: 0, seconds: null, gone: false, mine: false, canRemove: false } as const;

/** A short beep as a real audio file, so the voice player has something to play. */
function beep(): string {
  const rate = 8000, n = rate * 3, data = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o: number, s: string) => Array.from(s).forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); data.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
  data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true); w(36, 'data'); data.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) data.setInt16(44 + i * 2, Math.sin((i / rate) * 2 * Math.PI * 440) * 8000, true);
  return URL.createObjectURL(new Blob([data], { type: 'audio/wav' }));
}

function picture(w: number, h: number): Promise<File> {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0e7490'); g.addColorStop(1, '#7c3aed'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { x.fillStyle = `hsla(${(i * 37) % 360},70%,60%,.5)`; x.beginPath(); x.arc((i * 997) % w, (i * 613) % h, 20 + (i % 90), 0, 7); x.fill(); }
  x.fillStyle = '#fff'; x.font = `bold ${Math.round(h / 8)}px sans-serif`; x.fillText('ANYFREEBOOK photo', w / 12, h / 2);
  return new Promise(r => c.toBlob(b => r(new File([b!], 'holiday-photo.png', { type: 'image/png' })), 'image/png'));
}

export function Samples() {
  const [items, setItems] = useState<{ label: string; mine: boolean; info: MediaInfo }[]>([]);
  const [report, setReport] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const small = await picture(900, 600);
      const url = URL.createObjectURL(small);
      if (!alive) return;
      setItems([
        { label: 'Picture', mine: false, info: { ...base, kind: 'file', name: 'holiday-photo.png', mime: 'image/png', size: small.size, url } },
        { label: 'PDF', mine: true, info: { ...base, kind: 'file', name: 'lecturer-reentry-plan.pdf', mime: 'application/pdf', size: 257_700, url: '/__test.pdf' } },
        { label: 'Word', mine: false, info: { ...base, kind: 'file', name: 'lesson-notes.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 48_000, url: '/__test.pdf' } },
        { label: 'PowerPoint', mine: true, info: { ...base, kind: 'file', name: 'week-one-slides.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', size: 2_400_000, url: '/__test.pdf' } },
        { label: 'Voice note', mine: false, info: { ...base, kind: 'voice', name: 'voice-note.webm', mime: 'audio/webm', size: 9000, seconds: 3, url: beep() } },
        { label: 'Removed voice note', mine: true, info: { ...base, kind: 'voice', name: 'voice-note.webm', mime: 'audio/webm', size: 9000, url: null, gone: true } },
        { label: 'Removed file', mine: false, info: { ...base, kind: 'file', name: 'old.pdf', mime: 'application/pdf', size: 100, url: null, gone: true } },
      ]);
      // the photo shrinker on a big picture, as a phone camera would give
      const big = await picture(4000, 3000);
      const t = performance.now();
      const out = await shrinkImage(big);
      const ms = Math.round(performance.now() - t);
      const tiny = await shrinkImage(small);
      if (alive) setReport(JSON.stringify({
        big: { from: `${(big.size / 1048576).toFixed(2)} MB ${big.type}`, to: `${(out.size / 1024).toFixed(0)} KB ${out.type}`, name: out.name, ms },
        small: { from: `${(small.size / 1024).toFixed(0)} KB`, unchangedSameFile: tiny === small },
      }));
    })();
    return () => { alive = false; };
  }, []);

  return (
    <div className="mx-auto max-w-md space-y-3">
      <h1 className="text-lg font-bold text-[var(--text)]">Chat media samples</h1>
      {items.map(({ label, mine, info }) => (
        <div key={label} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 ${mine ? 'rounded-br-md bg-gradient-to-br from-[var(--gradient-start)] to-[var(--gradient-end)] text-white' : 'rounded-bl-md bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--text)]'}`}>
            <p className="mb-1 text-[10px] font-bold uppercase opacity-60">{label}</p>
            <MediaView info={info} />
          </div>
        </div>
      ))}
      <pre id="shrink-report" className="whitespace-pre-wrap break-all rounded-xl bg-[var(--bg-secondary)] p-3 text-[11px] text-[var(--text-muted)]">{report || 'measuring…'}</pre>
    </div>
  );
}
