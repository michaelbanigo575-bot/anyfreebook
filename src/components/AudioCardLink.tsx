'use client';

import { useState, type ReactNode } from 'react';
import { BookPreviewModal } from './BookPreviewModal';
import type { Book } from '@/lib/data';

/** An audiobook card: tapping it opens the in-app preview with the Listen button, instead of leaving the site. */
export function AudioCardLink({ book, className, children }: { book: Book; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${className} w-full text-left`} aria-label={`Listen to ${book.title}`}>{children}</button>
      {open && <BookPreviewModal book={book} onClose={() => setOpen(false)} />}
    </>
  );
}
