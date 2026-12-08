import type { ReportReason } from './types';

export const FILE_LIMIT = 100 * 1024 * 1024;
export const FILE_PAGE = 50;
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};
export const ACCEPT = Object.keys(FILE_TYPES).map(e => `.${e}`).join(',');
/** Chat messages (not group files) can also carry short videos. */
export const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', mov: 'video/mp4', webm: 'video/webm' };
export const CHAT_ACCEPT = `${ACCEPT},.mp4,.mov,.webm`;
export const chatFileType = (name: string): string | null => fileType(name) || VIDEO_TYPES[name.split('.').pop()?.toLowerCase() || ''] || null;
/** Where files are kept in storage: group id, then a random name. */
export const FILE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|docx|pptx|jpg|png|webp)$/;

export const fileType = (name: string): string | null => FILE_TYPES[name.split('.').pop()?.toLowerCase() || ''] || null;

/**
 * Do the first bytes look like the declared type? This stops a program renamed to .pdf.
 * It is not a virus scan: a Word or PowerPoint file is only checked to be a zip package.
 */
export function looksLike(mime: string, head: Uint8Array): boolean {
  const starts = (bytes: number[], at = 0) => bytes.every((b, i) => head[at + i] === b);
  if (mime === 'application/pdf') return starts([0x25, 0x50, 0x44, 0x46, 0x2d]);
  if (mime.startsWith('application/vnd.openxmlformats-')) return starts([0x50, 0x4b, 0x03, 0x04]);
  if (mime === 'image/jpeg') return starts([0xff, 0xd8, 0xff]);
  if (mime === 'image/png') return starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (mime === 'image/webp') return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8);
  if (mime === 'video/mp4') return starts([0x66, 0x74, 0x79, 0x70], 4);
  if (mime === 'video/webm') return starts([0x1a, 0x45, 0xdf, 0xa3]);
  return false;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${+(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${+(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export interface SharedFile { id: string; name: string; size: number; path: string; uploader: string; mine: boolean; canRemove: boolean }
export interface FileRules { staffOnly: boolean; canUpload: boolean; used: number; groupLimit: number; fileLimit: number }

export interface FilesApi {
  /** null while file sharing isn't set up. */
  rules(groupId: string): Promise<FileRules | null>;
  list(groupId: string, offset: number): Promise<SharedFile[]>;
  upload(groupId: string, file: File): Promise<void>;
  /** A short-lived address that downloads the file. */
  link(file: SharedFile): Promise<string>;
  remove(groupId: string, fileId: string): Promise<void>;
  report(groupId: string, fileId: string, reason: ReportReason): Promise<void>;
  setStaffOnly(groupId: string, staffOnly: boolean): Promise<void>;
}

/**
 * The same first-bytes check for voice notes: does the start of the file look like the audio type it claims?
 * Files (PDF, Word, images) fall through to looksLike above. Not a virus scan.
 */
export function looksLikeMedia(mime: string, head: Uint8Array): boolean {
  const at = (bytes: number[], from = 0) => bytes.every((b, i) => head[from + i] === b);
  switch (mime) {
    case 'audio/webm': return at([0x1a, 0x45, 0xdf, 0xa3]);
    case 'audio/ogg': return at([0x4f, 0x67, 0x67, 0x53]);
    case 'audio/mp4': return at([0x66, 0x74, 0x79, 0x70], 4);
    case 'audio/mpeg': return at([0x49, 0x44, 0x33]) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
    case 'audio/aac': return head[0] === 0xff && (head[1] & 0xf0) === 0xf0;
    default: return looksLike(mime, head);
  }
}
