import { createClient } from '@/lib/supabase/client';
import { uploadPublicationFile } from '@/lib/creators/client';

export type MaterialKind = 'file' | 'book' | 'link';
export interface Material {
  id: string;
  kind: MaterialKind;
  title: string;
  /** What the reader opens: the file, the link, or the book's file / reader page. */
  url: string;
  size: number | null;
}

export type MaterialGroup = 'pdf' | 'slides' | 'sheet' | 'doc' | 'image' | 'book' | 'link';
export function groupOf(m: Pick<Material, 'kind' | 'url'>): MaterialGroup {
  if (m.kind === 'book') return 'book';
  const ext = m.url.split('?')[0].split('#')[0].split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'ppt' || ext === 'pptx') return 'slides';
  if (ext === 'xls' || ext === 'xlsx') return 'sheet';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image';
  if (m.kind === 'link') return 'link';
  return 'doc';
}
export const GROUP_LABEL: Record<MaterialGroup, string> = { pdf: 'PDF', slides: 'Slides', sheet: 'Spreadsheet', doc: 'Document', image: 'Image', book: 'Book', link: 'Link' };

const ERRORS: Record<string, string> = {
  'not-host': 'Only the host can change class materials.',
  'too-many-materials': 'A class can hold up to 50 materials.',
  'bad-link': 'Links must start with https://',
  'book-unavailable': 'That book could not be found.',
};
export function materialError(e: unknown): string {
  const text = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  const code = text.match(/class:([a-z-]+)/)?.[1];
  return code ? ERRORS[code] || 'Something went wrong. Try again.' : text || 'Something went wrong. Try again.';
}
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

export async function listMaterials(classroomId: string): Promise<Material[]> {
  const { data, error } = await createClient().rpc('class_materials_list', { p_classroom: classroomId });
  fail(error);
  return ((data as Record<string, unknown>[]) || []).map(r => ({
    id: r.id as string, kind: r.kind as MaterialKind, title: r.title as string, size: (r.size_bytes as number) ?? null,
    url: r.kind === 'book' ? ((r.book_file as string) || `/read/${r.book_slug as string}`) : (r.url as string),
  }));
}

/** Uploads like the old "Upload document" button did, then puts the file on the shelf. */
export async function addFile(classroomId: string, file: File): Promise<{ url: string; title: string }> {
  // a teacher may also show photos and diagrams
  const { error, url } = await uploadPublicationFile(file, ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  if (error || !url) throw new Error(error || 'Upload failed. Try again.');
  fail((await createClient().rpc('class_material_add', { p_classroom: classroomId, p_kind: 'file', p_title: file.name, p_url: url, p_size: file.size })).error);
  return { url, title: file.name };
}

export async function addLink(classroomId: string, title: string, url: string) {
  fail((await createClient().rpc('class_material_add', { p_classroom: classroomId, p_kind: 'link', p_title: title, p_url: url, p_size: null })).error);
}

export async function addBook(classroomId: string, publicationId: string) {
  fail((await createClient().rpc('class_material_add_book', { p_classroom: classroomId, p_publication: publicationId })).error);
}

export async function removeMaterial(id: string) {
  fail((await createClient().rpc('class_material_remove', { p_material: id })).error);
}
