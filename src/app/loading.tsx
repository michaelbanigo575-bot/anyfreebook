import BookLogo from '@/components/BookLogo';

/** Shown while a page loads. It fades in after a moment, so quick loads never flash it. */
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3 opacity-0 [animation:afb-fade_.4s_ease-out_.35s_forwards]">
        <BookLogo size={140} animated />
        <p className="text-sm font-medium text-[var(--text-muted)]">Opening your books…</p>
      </div>
    </div>
  );
}
