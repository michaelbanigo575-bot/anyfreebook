'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Phones: a small bar at the bottom that walks through a guide one section at a time. */
export function GuideSteps({ sections }: { sections: { anchor: string; title: string }[] }) {
  const [at, setAt] = useState(0);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHost(document.body); }, []);

  useEffect(() => {
    const els = sections.map(s => document.getElementById(s.anchor)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const seen = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { const i = els.indexOf(e.target as HTMLElement); if (i >= 0) setAt(i); }
    }, { rootMargin: '-30% 0px -60% 0px' });
    els.forEach(e => seen.observe(e));
    return () => seen.disconnect();
  }, [sections]);

  const go = (i: number) => {
    const n = Math.max(0, Math.min(sections.length - 1, i));
    document.getElementById(sections[n].anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setAt(n);
  };
  if (sections.length < 2 || !host) return null;

  return createPortal(
    <nav aria-label="Guide steps" className="md:hidden fixed inset-x-3 z-40 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-2 shadow-xl" style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom, 0px))' }}>
      <div className="mb-1.5 h-1 overflow-hidden rounded-full bg-[var(--bg-secondary)]">
        <div className="h-full rounded-full accent-gradient transition-[width]" style={{ width: `${((at + 1) / sections.length) * 100}%` }} />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => go(at - 1)} disabled={at === 0} className="min-h-[40px] rounded-full bg-[var(--bg-secondary)] px-4 text-sm font-semibold text-[var(--text)] disabled:opacity-40">Back</button>
        <p className="min-w-0 flex-1 truncate text-center text-xs text-[var(--text-muted)]">Step {at + 1} of {sections.length} · {sections[at].title}</p>
        <button type="button" onClick={() => go(at + 1)} disabled={at === sections.length - 1} className="min-h-[40px] rounded-full accent-gradient px-4 text-sm font-semibold disabled:opacity-40">Next</button>
      </div>
    </nav>,
    host,
  );
}
