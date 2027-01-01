'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { monthName, naira } from '@/lib/money';
import { Row, Stats } from './ui';

interface Data { students: number; free_students: number; fee: number; due: number; payments: { month: string; amount_kobo: number }[] }

export function Billing({ institution }: { institution: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    createClient().rpc('institution_billing', { p_institution: institution }).then(({ data: d, error }) => {
      if (error || !d) setFailed(true); else setData(d as Data);
    });
  }, [institution]);
  if (!data) return <p className="text-sm text-[var(--text-muted)]">{failed ? 'Billing could not load. Only institution admins can see it.' : 'Loading…'}</p>;
  return (
    <>
      <Stats items={[{ value: data.students, label: 'students this month' }, { value: data.free_students, label: 'free students' }, { value: naira(data.due), label: 'due a month' }]} />
      <p className="pt-3 text-sm text-[var(--text-muted)]">{naira(data.fee)} for each student a month after the free ones. Half goes to your lecturers, by how much their work is read.</p>
      <h2>Payments received</h2>
      {data.payments.map(p => <Row key={p.month} title={monthName(p.month)} value={naira(p.amount_kobo)} />)}
      {!data.payments.length && <p className="py-3 text-sm text-[var(--text-muted)]">No payments recorded yet.</p>}
    </>
  );
}
