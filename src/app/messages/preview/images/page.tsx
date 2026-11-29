import { notFound } from 'next/navigation';
import { SampleImages } from './SampleImages';

export const metadata = { title: 'Banner preview', robots: { index: false, follow: false } };

/** The banner editor with nothing saved, for checking the design on a developer's computer only. */
export default function ImagePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <SampleImages />;
}
