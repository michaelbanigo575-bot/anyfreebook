import { notFound } from 'next/navigation';
import { DOODLES, Doodle } from '@/components/festive/Doodles';
import { FestiveHero } from '@/components/festive/FestiveHero';

export const metadata = { title: 'Festive doodle preview', robots: { index: false, follow: false } };

/** The holiday designs side by side, for choosing on a developer's computer only. */
export default function FestivePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <div className="content-wrapper py-3">
      {/* how it would sit at the top of Home */}
      <div className="max-w-2xl mx-auto">
        <FestiveHero />
        <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-muted)]">🔍 Search free books</div>
        <p className="mt-5 mb-2 text-lg font-display font-bold text-[var(--text)]">📚 Popular picks</p>
        <div className="grid grid-cols-3 gap-3" aria-hidden>{['#0e5a78', '#243b6b', '#14466b'].map(c => <div key={c} className="aspect-[2/3] rounded-xl" style={{ background: c }} />)}</div>
        <p className="mt-2 text-center text-xs text-[var(--text-muted)]">Mock-up: the search box and books are placeholders.</p>
      </div>
      <h1 className="text-xl font-display font-bold text-[var(--text)] mt-8 mb-3">All six designs</h1>
      <div className="grid gap-5 lg:grid-cols-2">
        {DOODLES.map(d => (
          <section key={d.id}>
            <h2 className="text-sm font-bold text-[var(--text)]">{d.name}</h2>
            <p className="text-xs text-[var(--text-muted)] mb-2">{d.idea}</p>
            <Doodle id={d.id} />
          </section>
        ))}
      </div>
    </div>
  );
}
