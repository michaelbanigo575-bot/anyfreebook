export const REPORT_KINDS = ['post', 'publication', 'comment', 'class', 'author_message', 'brief'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_REASONS = [
  { id: 'spam', label: 'Spam or scam' },
  { id: 'harassment', label: 'Harassment or hate' },
  { id: 'sexual', label: 'Sexual or violent content' },
  { id: 'copyright', label: 'Copyright' },
  { id: 'other', label: 'Something else' },
] as const;
