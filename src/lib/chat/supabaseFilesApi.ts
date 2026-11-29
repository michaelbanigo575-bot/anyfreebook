'use client';

import { createClient } from '@/lib/supabase/client';
import { fileType, looksLike, type FilesApi, type SharedFile } from './files';

type Row = Record<string, unknown>;
const BUCKET = 'group-files';

export function supabaseFilesApi(): FilesApi {
  const sb = createClient();
  async function rows(name: string, args: Record<string, unknown>): Promise<Row[]> {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw new Error(error.message);
    return (data || []) as Row[];
  }
  return {
    async rules(g) {
      const { data, error } = await sb.rpc('chat_file_rules', { p_group: g });
      if (error) {
        // the database script has not been run yet
        if (['PGRST202', '42883', '42P01'].includes(error.code)) return null;
        throw new Error(error.message);
      }
      const r = (data as Row[] | null)?.[0];
      return r ? { staffOnly: !!r.staff_only, canUpload: !!r.can_upload, used: Number(r.used_bytes), groupLimit: Number(r.group_bytes), fileLimit: Number(r.file_bytes) } : null;
    },
    async list(g, offset) {
      return (await rows('chat_file_list', { p_group: g, p_offset: offset })).map((r): SharedFile => ({
        id: String(r.file_id), name: String(r.name), size: Number(r.size_bytes), path: String(r.path),
        uploader: String(r.uploader_name), mine: !!r.mine, canRemove: !!r.can_remove,
      }));
    },
    async upload(g, file) {
      const mime = fileType(file.name);
      if (!mime) throw new Error('chat:file-type');
      // an early, friendly check; the server checks again after the upload
      if (!looksLike(mime, new Uint8Array(await file.slice(0, 12).arrayBuffer()))) throw new Error('chat:file-content');
      const [place] = await rows('chat_file_prepare', { p_group: g, p_name: file.name, p_mime: mime, p_size: file.size });
      const sent = await sb.storage.from(BUCKET).upload(String(place.path), file, { contentType: mime, upsert: false });
      if (sent.error) throw new Error('chat:upload-failed');
      const done = await fetch('/api/group-files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId: g, fileId: place.file_id }) });
      if (!done.ok) throw new Error((await done.json().catch(() => ({}))).code || 'chat:upload-failed');
    },
    async link(file) {
      // always downloads rather than opening inside the app
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(file.path, 60, { download: file.name });
      if (error || !data) throw new Error('chat:not-found');
      return data.signedUrl;
    },
    remove: async (g, id) => { await rows('chat_file_remove', { p_group: g, p_file: id }); },
    report: async (g, id, reason) => { await rows('chat_file_report', { p_group: g, p_file: id, p_reason: reason, p_details: '' }); },
    setStaffOnly: async (g, on) => { await rows('chat_file_settings', { p_group: g, p_staff_only: on }); },
  };
}
