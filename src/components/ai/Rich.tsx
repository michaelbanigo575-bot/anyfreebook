/** Shows the AI's simple mark-up as page elements. Nothing is ever inserted as HTML. */
export function Rich({ text }: { text: string }) {
  const bold = (s: string) => s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
  return (
    <div className="space-y-2 text-[15px] leading-relaxed text-[var(--text)] break-words">
      {text.split('\n').map((line, i) => {
        const h = line.match(/^(#{1,3}) (.*)$/);
        if (h) return <p key={i} role="heading" aria-level={h[1].length + 2} className={`font-serif-title font-bold pt-2 ${h[1].length === 1 ? 'text-xl' : 'text-base'}`}>{bold(h[2])}</p>;
        if (line.startsWith('> ')) return <p key={i} className="doc-figure rounded-r-xl border-l-4 border-cyan-600 bg-cyan-500/10 px-3 py-2">{bold(line.slice(2))}</p>;
        const item = line.match(/^(-|\d+\.) (.*)$/);
        if (item) return <p key={i} className="flex gap-2 pl-1"><span aria-hidden className="text-[var(--primary)] font-bold">{item[1] === '-' ? '•' : item[1]}</span><span className="min-w-0">{bold(item[2])}</span></p>;
        return line.trim() ? <p key={i}>{bold(line)}</p> : null;
      })}
    </div>
  );
}
