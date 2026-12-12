import { Suspense } from 'react';
import Link from 'next/link';
import { checkAllRoutes } from '@/lib/admin/siteHealth';
import { checkAllSources } from '@/lib/admin/sources';
import { getAdWeek, getOpenReports, getUserMetrics, getViewMetrics } from '@/lib/admin/metrics';
import { Card, Dot, Empty, Row, relTime, type Tone } from './ui';
import { Analytics } from './Analytics';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Item = { tone: Tone; title: string; sub: string; href: string; action: string };

/** The live checks take a few seconds, so this card arrives after the numbers. */
async function Attention() {
  const [routes, sources, reports, users] = await Promise.all([checkAllRoutes(), checkAllSources(), getOpenReports(), getUserMetrics()]);
  const items: Item[] = [];
  if (!users.connected) items.push({ tone: 'bad', title: 'The database is not answering', sub: users.hint || '', href: '/admin/system', action: 'View' });
  if (reports.count > 0) items.push({ tone: 'bad', title: `${reports.count} chat ${reports.count === 1 ? 'report is' : 'reports are'} waiting`, sub: `oldest ${relTime(reports.oldest)}`, href: '/admin/safety', action: 'Review' });
  const failing = routes.filter(r => r.status !== 'ok');
  if (failing.length > 3) {
    items.push({ tone: failing.some(r => r.status === 'down') ? 'bad' : 'warn', title: `${failing.length} of ${routes.length} pages are down or slow`, sub: failing.map(r => r.label).join(', '), href: '/admin/system', action: 'View' });
  } else {
    for (const r of failing) {
      items.push({ tone: r.status === 'down' ? 'bad' : 'warn', title: `${r.label} page is ${r.status === 'down' ? 'down' : 'slow or failing'}`, sub: `HTTP ${r.statusCode || '—'}, ${r.latencyMs}ms`, href: '/admin/system', action: 'View' });
    }
  }
  for (const s of sources.filter(s => s.status !== 'ok')) {
    items.push({ tone: s.status === 'down' ? 'bad' : 'warn', title: `${s.name} is ${s.status === 'down' ? 'down' : 'slow or empty'}`, sub: s.error || `${(s.latencyMs / 1000).toFixed(1)}s on this check`, href: '/admin/system', action: 'View' });
  }
  return (
    <Card title="Needs your attention">
      {items.length === 0 && <Empty>Nothing. All {routes.length} pages and {sources.length} book sources answered.</Empty>}
      {items.map(i => (
        <Row key={i.title} lead={<Dot tone={i.tone} label={i.tone === 'bad' ? 'Problem' : 'Warning'} />} title={i.title} sub={i.sub}
          end={<Link href={i.href} className="flex min-h-[36px] items-center rounded-lg border border-[var(--border)] px-3 text-[var(--text)]">{i.action}</Link>} />
      ))}
    </Card>
  );
}

export default async function AdminHome() {
  const [users, views, ads] = await Promise.all([getUserMetrics(), getViewMetrics(), getAdWeek()]);

  return (
    <>
      <Suspense fallback={<Card title="Needs your attention"><Empty>Checking the site…</Empty></Card>}>
        <Attention />
      </Suspense>
      {!views.connected && <Card><Empty>Reads could not be loaded.</Empty></Card>}
      {views.partial && <Card><Empty>Very busy period: the older days are only partly counted.</Empty></Card>}
      <Analytics reads={views.days} signups={users.signupSeries} totalUsers={users.connected ? users.totalUsers : null} ads={ads} />
    </>
  );
}
