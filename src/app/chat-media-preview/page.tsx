import { notFound } from 'next/navigation';
import { Samples } from './Samples';

export const metadata = { title: 'Chat media preview', robots: { index: false, follow: false } };

/** Every kind of shared file and voice note as it looks in a chat, with made-up data, for checking on a developer's computer only. */
export default function ChatMediaPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <div className="content-wrapper py-4"><Samples /></div>;
}
