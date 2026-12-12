'use client';

import { useState } from 'react';

/** Panels stay mounted, so a half-typed form survives a tab switch. */
export function Tabs({ tabs }: { tabs: { label: string; panel: React.ReactNode }[] }) {
  const [on, setOn] = useState(0);
  return (
    <>
      <div role="tablist" className="mb-3 flex gap-1 overflow-x-auto">
        {tabs.map((t, i) => (
          <button key={t.label} type="button" role="tab" aria-selected={on === i} onClick={() => setOn(i)}
            className={`min-h-[40px] whitespace-nowrap border-b-2 px-3 text-sm ${on === i ? 'border-[var(--primary)] font-semibold text-[var(--text)]' : 'border-transparent text-[var(--text-muted)]'}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => <div key={t.label} role="tabpanel" hidden={on !== i}>{t.panel}</div>)}
    </>
  );
}
