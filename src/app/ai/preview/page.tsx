import { notFound } from 'next/navigation';
import { SampleAi } from './SampleAi';

export const metadata = { title: 'AI preview', robots: { index: false, follow: false } };

/** The AI screen with made-up answers, for checking the design on a developer's computer only. */
export default function AiPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <div className="content-wrapper py-4"><SampleAi /></div>;
}
