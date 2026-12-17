import Link from 'next/link';

export const ACCOUNT_BENEFITS: [string, string][] = [
  ['📚', 'Saved books on one shelf, on every phone'],
  ['🔖', 'Your reading place and history'],
  ['🎓', 'Free live classes and chat'],
  ['💸', 'Publish your own work and earn'],
];

export function SignInBenefits({ className = '' }: { className?: string }) {
  return (
    <ul className={`space-y-2 text-left text-sm text-[var(--text-secondary)] ${className}`}>
      {ACCOUNT_BENEFITS.map(([icon, text]) => (
        <li key={text} className="flex items-start gap-2.5"><span aria-hidden>{icon}</span><span>{text}</span></li>
      ))}
    </ul>
  );
}

/** What a signed-out visitor sees on a page that needs an account: why, what they get, one clear button. */
export function SignInGate({ title, intro, redirect, icon }: { title: string; intro: string; redirect: string; icon?: string }) {
  const next = encodeURIComponent(redirect);
  return (
    <div className="content-wrapper mx-auto max-w-md py-10 text-center">
      {icon && <p className="mb-3 text-5xl" aria-hidden>{icon}</p>}
      <h1 className="font-display text-xl font-bold text-[var(--text)]">{title}</h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">{intro}</p>
      <div className="mx-auto mt-5 max-w-xs"><SignInBenefits /></div>
      <Link href={`/login?mode=signup&redirect=${next}`} className="mt-6 inline-flex min-h-[48px] items-center rounded-full accent-gradient px-7 text-sm font-semibold">Create free account</Link>
      <p className="mt-3 text-sm text-[var(--text-muted)]">Already have one? <Link href={`/login?redirect=${next}`} className="font-semibold text-[var(--primary)] hover:underline">Sign in</Link></p>
    </div>
  );
}
