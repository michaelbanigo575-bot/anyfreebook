import { getRecentSignups, getUserMetrics } from '@/lib/admin/metrics';
import { getReferrals } from '@/lib/admin/referrals';
import { Avatar, Card, Dot, Empty, Row, Stat, relTime } from '../ui';
import { Tabs } from '../Tabs';
import { Bars } from '../Bars';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function PeoplePage() {
  const [m, signups, referrals] = await Promise.all([getUserMetrics(), getRecentSignups(30), getReferrals()]);
  const n = (v: number) => (m.connected ? v.toLocaleString('en-US') : '—');

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total" value={n(m.totalUsers)} />
        <Stat label="This week" value={n(m.newThisWeek)} />
        <Stat label="Premium" value={n(m.premiumUsers)} />
        <Stat label="Referred signups" value={n(m.totalReferrals)} />
      </div>
      <Tabs tabs={[
        {
          label: 'Signups',
          panel: (
            <Card>
              {signups.length === 0 && <Empty>No signups yet.</Empty>}
              {signups.map((s, i) => {
                const name = s.display_name || s.email?.split('@')[0] || '?';
                return <Row key={i} lead={<Avatar text={name} />} title={name} sub={s.email} end={relTime(s.created_at)} />;
              })}
            </Card>
          ),
        },
        {
          label: 'Referrals',
          panel: referrals.error ? <Card><Empty>Could not load referrals: {referrals.error}</Empty></Card> : (
            <div className="grid items-start gap-3 lg:grid-cols-2">
              <Card title="Top referrers">
                {referrals.leaders.length === 0 && <Empty>No referred signups yet.</Empty>}
                {referrals.leaders.map((l, i) => <Row key={l.id} lead={<Avatar text={String(i + 1)} />} title={l.name} end={l.count} />)}
              </Card>
              <Card title="Recent">
                {referrals.recent.length === 0 && <Empty>No referrals yet.</Empty>}
                {referrals.recent.map(r => (
                  <Row key={r.id} lead={<Dot tone={r.status === 'signed_up' || r.status === 'rewarded' ? 'ok' : 'off'} label={r.status} />}
                    title={r.referred_email || '—'} sub={r.status.replace('_', ' ')} end={relTime(r.created_at)} />
                ))}
              </Card>
            </div>
          ),
        },
        {
          label: 'Activity',
          panel: (
            <Card>
              <Row title="Book interactions" end={n(m.totalInteractions)} />
              <div className="pb-3">
                <Bars items={Object.entries(m.interactionsByType).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label: label[0].toUpperCase() + label.slice(1), value }))} />
              </div>
              <Row title="Active study plans" end={n(m.activeStudyPlans)} />
              <Row title="Collections" sub={`${m.publicCollections} public`} end={n(m.totalCollections)} />
            </Card>
          ),
        },
      ]} />
    </>
  );
}
