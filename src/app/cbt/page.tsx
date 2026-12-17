import type { Metadata } from 'next';
import { CbtClient } from '@/components/cbt/CbtClient';

export const metadata: Metadata = {
  alternates: { canonical: '/cbt' },
  title: 'CBT Practice Tests',
  description: 'Free timed practice tests in 15 subjects, with your score and explained corrections as soon as you submit.',
};

export default function CbtPage() {
  return <CbtClient />;
}
