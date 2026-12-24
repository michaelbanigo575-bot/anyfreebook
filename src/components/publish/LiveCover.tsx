import { coverSvg, type CoverPick } from '@/lib/covers-lib/library';

/** A library design drawn in the page, so the moving ones move. The SVG is built from numbers and escaped text only. */
export function LiveCover({ pick, title, author, className = '' }: { pick: CoverPick; title: string; author: string; className?: string }) {
  return (
    <div role="img" aria-label={`Cover of ${title}`}
      className={`cover-live overflow-hidden rounded-lg [&>svg]:block [&>svg]:h-auto [&>svg]:w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: coverSvg(pick, title, author) }} />
  );
}
