'use client';

import { useState } from 'react';

/** Copies a piece of text and says so for two seconds. */
export function CopyButton({ text, label = 'Copy example' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }).catch(() => undefined); }}
      className="mt-2 min-h-[40px] rounded-full bg-[var(--bg-secondary)] px-4 text-sm font-semibold text-[var(--text)] ring-1 ring-[var(--border-subtle)]" aria-live="polite">
      {done ? 'Copied ✓' : label}
    </button>
  );
}
