import type { Metadata } from 'next';
import { AiClient } from './AiClient';

export const metadata: Metadata = {
  alternates: { canonical: '/ai' },
  title: 'ANYFREEBOOK AI — study and writing helper',
  description: 'Turn your notes into summaries, quizzes and flashcards, or plan and draft your writing.',
};

export default function AiPage() {
  return <div className="content-wrapper py-4"><AiClient /></div>;
}
