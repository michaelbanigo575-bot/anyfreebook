import Link from 'next/link';

/**
 * One quiet line. Everything else lives under Settings > Help and links. The policy links stay
 * here so anyone, signed in or not, can always reach them.
 */
export function Footer() {
  const link = 'inline-flex items-center min-h-[40px] px-2 hover:text-[var(--text)]';
  return (
    <footer className="mt-8 pb-20 md:pb-2 print:hidden">
      <nav aria-label="Site information" className="content-wrapper flex flex-wrap items-center justify-center gap-x-1 text-xs text-[var(--text-muted)]">
        <Link prefetch={false} href="/settings?tab=links" className={link}>Help &amp; links</Link>
        <Link prefetch={false} href="/privacy" className={link}>Privacy</Link>
        <Link prefetch={false} href="/terms" className={link}>Terms</Link>
        <span className="px-2">&copy; {new Date().getFullYear()} ANYFREEBOOK</span>
      </nav>
    </footer>
  );
}
