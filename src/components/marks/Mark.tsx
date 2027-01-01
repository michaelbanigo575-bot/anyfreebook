const MARKS = {
  institution: { label: 'Verified institution', color: '#5ef0c1', shape: 'M12 2l8 3v6c0 5-3.4 9-8 11-4.6-2-8-6-8-11V5z' },
  admin: { label: 'Verified institution admin', color: '#9d8cff', shape: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z' },
  lecturer: { label: 'Verified lecturer', color: '#d4a017', shape: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z' },
};

/** The three marks: a shield for the institution, a ringed tick for its admin, a gold tick for a lecturer. */
export function Mark({ kind, size = 18 }: { kind: keyof typeof MARKS; size?: number }) {
  const m = MARKS[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={m.label} className="inline-block shrink-0 align-[-2px]">
      <title>{m.label}</title>
      {kind === 'admin' && <circle cx="12" cy="12" r="11" fill="none" stroke={m.color} strokeWidth="1.5" />}
      <path d={m.shape} fill={m.color} />
      <path d="M8 12.2l2.7 2.7L16.2 9.4" fill="none" stroke="#0b0e1f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
