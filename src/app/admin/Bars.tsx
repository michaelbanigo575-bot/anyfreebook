/** Horizontal bars: each line's share of the total. */
export function Bars({ items }: { items: { label: string; value: number; note?: React.ReactNode }[] }) {
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return <p className="py-2 text-sm text-[var(--text-muted)]">Nothing to show yet.</p>;
  return (
    <ul className="space-y-3">
      {items.map(i => (
        <li key={i.label}>
          <div className="mb-1 flex items-baseline gap-2 text-sm">
            <span className="flex-1 truncate">{i.label}</span>
            <span className="font-semibold tabular-nums">{i.value.toLocaleString('en-US')}</span>
            <span className="w-10 text-right text-xs tabular-nums text-[var(--text-muted)]">{Math.round((i.value / total) * 100)}%</span>
            {i.note}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-hover)]">
            <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${(i.value / total) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
