import { FILE_LIMIT, fileType, looksLike, type FilesApi, type SharedFile } from './files';

/** Made-up files for the developer preview. Nothing leaves the browser. */
export function sampleFilesApi(options: { suspended?: boolean } = {}): FilesApi {
  let next = 1;
  let staffOnly = false;
  const shelves: Record<string, SharedFile[]> = {
    g1: [{ id: 'f1', name: 'Chapter 4 slides.pptx', size: 2_400_000, path: 'sample/1', uploader: 'Kemi Adeyemi', mine: false, canRemove: true }],
  };
  const shelf = (g: string) => (shelves[g] ||= []);
  return {
    rules: async g => ({ staffOnly, canUpload: true, used: shelf(g).reduce((n, f) => n + f.size, 0), groupLimit: 5 * 1024 ** 3, fileLimit: FILE_LIMIT }),
    list: async (g, offset) => shelf(g).slice(offset, offset + 50),
    async upload(g, file) {
      if (options.suspended) throw new Error('chat:suspended');
      const mime = fileType(file.name);
      if (!mime) throw new Error('chat:file-type');
      if (!looksLike(mime, new Uint8Array(await file.slice(0, 12).arrayBuffer()))) throw new Error('chat:file-content');
      shelf(g).unshift({ id: `f${++next}`, name: file.name, size: file.size, path: 'sample/x', uploader: 'You', mine: true, canRemove: true });
    },
    link: async () => 'data:text/plain,Sample%20file',
    async remove(g, id) { shelves[g] = shelf(g).filter(f => f.id !== id); },
    report: async () => {},
    async setStaffOnly(_g, on) { staffOnly = on; },
  };
}
