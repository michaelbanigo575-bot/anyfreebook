'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Opens a class from a pasted link or room code. Only the code and invite token are kept, so it never leaves this site. */
export function PrivateLink() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [wrong, setWrong] = useState(false);

  function open(e: React.FormEvent) {
    e.preventDefault();
    const text = value.trim();
    const link = text.match(/\/class\/([A-Za-z0-9_-]+)(?:\?(?:[^#\s]*&)?t=([A-Za-z0-9_-]+))?/);
    const code = link?.[1] ?? (/^[A-Za-z0-9_-]{4,40}$/.test(text) ? text : null);
    if (!code) { setWrong(true); return; }
    router.push(`/class/${code}${link?.[2] ? `?t=${link[2]}` : ''}`);
  }

  return (
    <form onSubmit={open} className="mb-6">
      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)]">
        <input value={value} onChange={e => { setValue(e.target.value); setWrong(false); }} aria-label="Private class link or code"
          placeholder="Have a private link? Paste it here" autoCapitalize="none" autoCorrect="off"
          className="min-h-[44px] min-w-0 flex-1 bg-transparent text-sm text-[var(--text)] outline-none" />
        <button type="submit" disabled={!value.trim()} className="min-h-[44px] text-sm font-bold text-[#b8933f] disabled:opacity-40">Open</button>
      </div>
      {wrong && <p role="alert" className="mt-1 text-xs text-[var(--danger)]">That isn&apos;t a class link or code.</p>}
    </form>
  );
}
