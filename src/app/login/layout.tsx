import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// A page with nothing for search engines to list.
export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: true } };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
