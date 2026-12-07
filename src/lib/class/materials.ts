import { createClient } from '@/lib/supabase/client';
import { fileType } from '@/lib/chat/files';

export type MaterialKind = 'file' | 'book' | 'link';
export interface Material {
  id: string;
  kind: MaterialKind;
  title: string;
  mime: string | null;
  size: number | null;
  path: string | null;
  url: string | null;
  bookSlug: string | null;
}
export interface Share { materialId: string | null; page: number }

export type MaterialGroup = 'pdf' | 'slides' | 'doc' | 'image' | 'book' | 'link';
export function groupOf(m: Material): MaterialGroup {
  if (m.kind === 'book') return 'book';
  if (m.kind === 'link') return 'link';
  if (m.mime === 'application/pdf') return 'pdf';
  if (m.mime?.includes('presentation')) return 'slides';
  if (m.mime?.startsWith('image/')) return 'image';
  return 'doc';
}
export const GROUP_LABEL: Record<MaterialGroup, string> = { pdf: 'PDF', slides: 'Slides', doc: 'Document', image: 'Image', book: 'Book', link: 'Link' };

const ERRORS: Record<string, string> = {
  'not-host': 'Only the host can change class materials.',
  'too-many-materials': 'A class can hold up to 50 materials.',
  'too-many-files': 'You can add up to 30 files a day.',
  'file-type': 'Use a PDF, Word, PowerPoint, JPEG, PNG or WebP file.',
  'file-size': 'Files can be up to 100 MB.',
  'bad-link': 'Links must start with https://',
  'book-unavailable': 'That book could not be found.',
  'upload-missing': 'The upload did not arrive. Try again.',
};
export function materialError(e: unknown): string {
  const code = (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)).match(/class:([a-z-]+)/)?.[1] || '';
  return ERRORS[code] || 'Something went wrong. Try again.';
}
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

export async function listMaterials(classroomId: string): Promise<Material[]> {
  const { data, error } = await createClient().rpc('class_materials_list', { p_classroom: classroomId });
  fail(error);
  return ((data as Record<string, unknown>[]) || []).map(r => ({
    id: r.id as string, kind: r.kind as MaterialKind, title: r.title as string, mime: (r.mime as string) ?? null,
    size: (r.size_bytes as number) ?? null, path: (r.path as string) ?? null, url: (r.url as string) ?? null, bookSlug: (r.book_slug as string) ?? null,
  }));
}

export async function addFile(classroomId: string, file: File): Promise<void> {
  const mime = fileType(file.name) || file.type;
  const sb = createClient();
  const prep = await sb.rpc('class_material_prepare', { p_classroom: classroomId, p_name: file.name, p_mime: mime, p_size: file.size });
  fail(prep.error);
  const row = (prep.data as { material_id: string; path: string }[])[0];
  const up = await sb.storage.from('class-materials').upload(row.path, file, { contentType: mime, upsert: false });
  fail(up.error);
  fail((await sb.rpc('class_material_ready', { p_material: row.material_id })).error);
}

export async function addLink(classroomId: string, title: string, url: string) {
  fail((await createClient().rpc('class_material_add_link', { p_classroom: classroomId, p_title: title, p_url: url })).error);
}

/** Accepts a book page link (…/read/some-book or …/book/some-book) or the bare slug. */
export async function addBook(classroomId: string, linkOrSlug: string) {
  const slug = linkOrSlug.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() || '';
  const sb = createClient();
  const { data } = await sb.from('publications').select('id').eq('slug', slug).eq('status', 'published').maybeSingle();
  if (!data) throw new Error('class:book-unavailable');
  fail((await sb.rpc('class_material_add_book', { p_classroom: classroomId, p_publication: (data as { id: string }).id })).error);
}

export async function removeMaterial(id: string) {
  fail((await createClient().rpc('class_material_remove', { p_material: id })).error);
}

export async function fileUrl(path: string): Promise<string> {
  const { data, error } = await createClient().storage.from('class-materials').createSignedUrl(path, 60 * 60);
  fail(error);
  return data!.signedUrl;
}

export async function setShare(classroomId: string, materialId: string | null, page: number) {
  fail((await createClient().rpc('class_share_set', { p_classroom: classroomId, p_material: materialId, p_page: page })).error);
}

/** What the host is showing now, kept current through Realtime. */
export function watchShare(classroomId: string, onChange: (s: Share) => void): () => void {
  const sb = createClient();
  const read = (r: { material_id: string | null; page: number } | null) => onChange({ materialId: r?.material_id ?? null, page: r?.page ?? 1 });
  void sb.from('class_share').select('material_id, page').eq('classroom_id', classroomId).maybeSingle().then(({ data }) => read(data));
  const ch = sb.channel(`class-share-${classroomId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'class_share', filter: `classroom_id=eq.${classroomId}` },
      p => read((p.new as { material_id: string | null; page: number }) ?? null))
    .subscribe();
  return () => { void sb.removeChannel(ch); };
}
