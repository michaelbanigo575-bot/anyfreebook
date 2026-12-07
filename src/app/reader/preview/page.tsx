import { notFound } from 'next/navigation';
import { TextBook } from '@/components/reader/TextBook';
import { DocumentReader } from '@/components/DocumentReader';

export const metadata = { title: 'Reader preview', robots: { index: false, follow: false } };

const SENTENCES = [
  'The harbour woke slowly, the way it always did, with gulls arguing over the first boats.',
  'Nobody in the market could say exactly when the old customs house had been built.',
  'She counted the crates twice, because the ledger and the quay never agreed.',
  'By noon the heat had flattened every shadow and the water looked like polished tin.',
  'He kept the letter folded small, as if a smaller secret were a safer one.',
  'A good story, her grandmother used to say, is a road that remembers who walked it.',
];

function sample(): string {
  const out: string[] = [];
  for (let c = 1; c <= 8; c++) {
    out.push(`CHAPTER ${c}`);
    for (let p = 0; p < 22; p++) out.push(Array.from({ length: 5 + (p % 4) }, (_, i) => SENTENCES[(c + p + i) % SENTENCES.length]).join(' '));
  }
  return out.join('\n\n');
}

/** The reader with a long sample book and a PDF, for checking it on a developer's computer only. */
export default async function ReaderPreviewPage(props: { searchParams?: Promise<{ pdf?: string; live?: string }> }) {
  const searchParams = await props.searchParams;
  if (process.env.NODE_ENV === 'production') notFound();
  // ?live=host or ?live=student tries "follow the teacher" with two tabs
  const liveClass = searchParams?.live ? { classroomId: 'reader-preview-room', isHost: searchParams.live === 'host' } : undefined;
  return (
    <div className="content-wrapper space-y-6 py-4">
      <h1 className="text-lg font-bold text-[var(--text)]">Text book</h1>
      <TextBook text={sample()} url="/sample-book.txt" title="The Harbour Ledger" height="clamp(260px, 40vh, 440px)" liveClass={liveClass} />
      {searchParams?.pdf && (
        <>
          <h1 className="text-lg font-bold text-[var(--text)]">PDF</h1>
          <DocumentReader url={searchParams.pdf} title="Sample PDF" live={liveClass} />
        </>
      )}
    </div>
  );
}
