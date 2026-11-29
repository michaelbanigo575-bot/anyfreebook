import { createClient } from '@/lib/supabase/client';
import type { ImageKind } from '@/components/profile/ImageCropper';

const BUCKET = 'profile-images';

export interface ImageStore {
  /** Returns the new picture's address. */
  save(kind: ImageKind, picture: Blob, previous: string | null): Promise<string>;
  remove(kind: ImageKind, previous: string | null): Promise<void>;
}

/** owner: your own profile (institutionId null) or an institution you run. */
export function supabaseImageStore(userId: string, institutionId: string | null = null): ImageStore {
  const sb = createClient();
  const folder = institutionId ? `institution/${institutionId}` : `user/${userId}`;
  const set = async (kind: ImageKind, path: string | null, url: string | null) => {
    const { error } = await sb.rpc('set_profile_image', { p_institution: institutionId, p_kind: kind, p_path: path, p_url: url });
    if (error) throw new Error(error.message);
  };
  // frees the old picture's space; addresses from elsewhere (such as a Google photo) are left alone
  const discard = async (url: string | null) => {
    const old = url?.split(`/${BUCKET}/`)[1];
    if (old?.startsWith(`${folder}/`)) await sb.storage.from(BUCKET).remove([old]);
  };
  return {
    async save(kind, picture, previous) {
      const path = `${folder}/${kind}-${crypto.randomUUID()}.jpg`;
      const sent = await sb.storage.from(BUCKET).upload(path, picture, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (sent.error) throw new Error(sent.error.message);
      const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      try { await set(kind, path, url); }
      catch (e) { await sb.storage.from(BUCKET).remove([path]); throw e; }
      await discard(previous);
      return url;
    },
    async remove(kind, previous) {
      await set(kind, null, null);
      await discard(previous);
    },
  };
}
