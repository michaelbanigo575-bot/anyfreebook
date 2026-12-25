'use client';

import { Icon, type IconName } from '@/components/icons';

export interface PhoneTab { id: string; label: string; icon: IconName }

/** A bottom bar on phones and a row of text tabs on larger screens. */
export function PhoneTabs({ tabs, on, pick }: { tabs: PhoneTab[]; on: string; pick: (id: string) => void }) {
  return (
    <>
      <nav aria-label="Sections" className="mb-6 hidden gap-6 border-b border-[var(--border-subtle)] md:flex">
        {tabs.map(t => <button key={t.id} type="button" aria-pressed={on === t.id} onClick={() => pick(t.id)} className={`min-h-[44px] border-b-2 text-sm ${on === t.id ? 'border-[#cbb27c] font-bold text-[var(--text)]' : 'border-transparent text-[var(--text-muted)]'}`}>{t.label}</button>)}
      </nav>
      <nav aria-label="Sections" className="safe-area-bottom fixed inset-x-0 bottom-0 z-[55] border-t border-[var(--border-subtle)] bg-[var(--surface)] md:hidden">
        <div className="flex h-16">
          {tabs.map(t => (
            <button key={t.id} type="button" aria-pressed={on === t.id} onClick={() => { pick(t.id); window.scrollTo(0, 0); }} className={`flex flex-1 flex-col items-center justify-center gap-1 text-[10px] ${on === t.id ? 'font-extrabold text-[#8a6d2f] dark:text-[#cbb27c]' : 'text-[var(--text-muted)]'}`}>
              <Icon name={t.icon} size={22} />{t.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
