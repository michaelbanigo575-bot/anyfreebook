import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Mark } from '@/components/marks/Mark';

/** Partner institutions, always labelled. Chosen at random for fair turns; no reader data is used. */
export async function PartnerSchools({ limit = 1 }: { limit?: number }) {
  const sb = await createClient();
  const { data: sw } = await sb.from('feature_switches').select('is_on').eq('key', 'public_pages').maybeSingle();
  if (!sw?.is_on) return null;
  const { data } = await sb.from('institutions').select('id, name, slug').eq('verified', true)
    .gte('partner_until', new Date().toISOString().slice(0, 10)).limit(100);
  const chosen = (data || []).map(i => ({ i, n: Math.random() })).sort((a, b) => a.n - b.n).slice(0, limit).map(x => x.i);
  if (!chosen.length) return null;
  const { data: notices } = await sb.from('institution_notices').select('institution_id, body').eq('status', 'approved').in('institution_id', chosen.map(c => c.id));
  return (
    <section aria-label="Partner institutions" className="mb-4">
      {chosen.map(s => (
        <Link key={s.id} href={`/institutions/${s.slug}`} className="block border-b border-[var(--border-subtle)] py-3">
          <span className="block text-[11px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Partner</span>
          <span className="block break-words font-bold text-[var(--text)]">{s.name} <Mark kind="institution" size={16} /></span>
          {notices?.find(n => n.institution_id === s.id) && <span className="block text-sm text-[var(--text-secondary)]">{notices.find(n => n.institution_id === s.id)!.body}</span>}
        </Link>
      ))}
    </section>
  );
}
