import { checkAllApis, checkAllRoutes, getDbHealth } from '@/lib/admin/siteHealth';
import { checkAllSources } from '@/lib/admin/sources';
import { getNotSetUp } from '@/lib/admin/integrations';
import { Card, Dot, Empty, Row, relTime, type Tone } from '../ui';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const tone = (s: 'ok' | 'degraded' | 'down'): Tone => (s === 'ok' ? 'ok' : s === 'degraded' ? 'warn' : 'bad');

type Check = { id: string; label: string; status: 'ok' | 'degraded' | 'down'; detail: string };

/** One line per group; opens by itself when something in it is wrong. */
function Group({ title, checks }: { title: string; checks: Check[] }) {
  const bad = checks.filter(c => c.status !== 'ok');
  const worst: Tone = bad.some(c => c.status === 'down') ? 'bad' : bad.length ? 'warn' : 'ok';
  return (
    <details open={bad.length > 0} className="border-t border-[var(--border-subtle)]">
      <summary className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
        <Dot tone={worst} label={bad.length ? 'Needs a look' : 'Fine'} />
        <span className="flex-1">{title}</span>
        <span className="text-xs text-[var(--text-muted)]">{checks.length - bad.length} of {checks.length}</span>
      </summary>
      <div className="pl-5">
        {checks.map(c => <Row key={c.id} lead={<Dot tone={tone(c.status)} label={c.status} />} title={c.label} sub={c.detail} />)}
      </div>
    </details>
  );
}

export default async function SystemPage() {
  const [routes, apis, sources, db] = await Promise.all([checkAllRoutes(), checkAllApis(), checkAllSources(), getDbHealth()]);
  const missing = getNotSetUp();
  const links = [
    ['Cloudflare', 'https://dash.cloudflare.com'],
    ['Supabase', 'https://supabase.com/dashboard'],
    ['Search Console', 'https://search.google.com/search-console?resource_id=sc-domain:anyfreebook.com'],
    ['AdSense', 'https://adsense.google.com'],
  ];

  return (
    <>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card title="Checks">
          <Group title="Pages" checks={routes.map(r => ({ id: r.path, label: r.label, status: r.status, detail: `${r.path} · HTTP ${r.statusCode || '—'} · ${r.latencyMs}ms` }))} />
          <Group title="Backend and daily jobs" checks={apis.map(a => ({ id: a.id, label: a.label, status: a.status, detail: `${a.detail} · ${a.latencyMs}ms` }))} />
          <Group title="Book sources" checks={sources.map(s => ({ id: s.id, label: s.name, status: s.status, detail: s.error || `${s.totalReported.toLocaleString('en-US')} results · ${s.latencyMs}ms` }))} />
          {missing.length > 0 && (
            <details className="border-t border-[var(--border-subtle)]">
              <summary className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm">
                <Dot tone="off" label="Not set up" /><span className="flex-1">Not set up</span>
                <span className="text-xs text-[var(--text-muted)]">{missing.length}</span>
              </summary>
              <div className="pl-5">{missing.map(m => <Row key={m.name} title={m.name} sub={m.detail} />)}</div>
            </details>
          )}
        </Card>

        <Card title="Browser errors, 24h" action={<span className="text-sm text-[var(--text-muted)]">{db.connected ? db.clientErrors24h : '—'}</span>}>
          {!db.connected && <Empty>The database is not answering: {db.hint}</Empty>}
          {db.connected && db.recentErrors.length === 0 && <Empty>No errors reported.</Empty>}
          {db.recentErrors.map((e, i) => (
            <details key={i} className="border-t border-[var(--border-subtle)] py-2">
              <summary className="cursor-pointer">
                <span className="break-all text-sm">{e.message}</span>
                <span className="block truncate text-xs text-[var(--text-muted)]">{e.url || '—'} · {relTime(e.created_at)}</span>
              </summary>
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px] text-[var(--text-muted)]">{`${e.user_agent || ''}\n${e.stack || ''}`}</pre>
            </details>
          ))}
          {db.connected && <Row title="Classes stuck live over 6h" end={db.staleClassrooms} />}
        </Card>
      </div>

      <Card title="Open dashboards">
        <div className="flex flex-wrap gap-2">
          {links.map(([label, href]) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-[40px] items-center rounded-lg border border-[var(--border)] px-3 text-sm">{label}</a>
          ))}
        </div>
      </Card>
    </>
  );
}
