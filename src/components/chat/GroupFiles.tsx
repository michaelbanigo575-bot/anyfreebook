'use client';

import { shrinkImage } from '@/lib/chat/image';
import { Icon, fileIcon } from '@/components/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FocusPopup } from '@/components/ShareSheet';
import { REPORT_REASONS, chatErrorText } from '@/lib/chat/types';
import { ACCEPT, FILE_PAGE, fileSize, type FileRules, type FilesApi, type SharedFile } from '@/lib/chat/files';
import { outline } from './ChatScreen';

const card = 'border-b border-[var(--border-subtle)]';
const primary = 'min-h-[46px] px-5 rounded-full bg-[#cbb27c] text-black text-sm font-semibold disabled:opacity-50';
const small = 'min-h-[40px] px-2 text-xs font-semibold';
// one matching outline icon per file type, instead of emoji

export function GroupFiles({ api, groupId, canPost, isAdmin, say }: { api: FilesApi; groupId: string; canPost: boolean; isAdmin: boolean; say: (t: string) => void }) {
  const [rules, setRules] = useState<FileRules | null>(null);
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [ask, setAsk] = useState<{ file: SharedFile; kind: 'remove' | 'report' } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const r = await api.rules(groupId);
      const first = r ? await api.list(groupId, 0) : [];
      if (mine !== latest.current) return;
      setRules(r); setFiles(first); setMore(first.length === FILE_PAGE);
    } catch (e) { if (mine === latest.current) setError(chatErrorText(e, 'group')); }
  }, [api, groupId]);
  useEffect(() => { load(); }, [load]);

  // not set up yet: show nothing
  if (!rules) return error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;

  const act = async (work: () => Promise<unknown>, done?: string) => {
    setError('');
    try { await work(); if (done) say(done); await load(); }
    catch (e) { setError(chatErrorText(e, 'group')); }
  };
  const share = async (file: File) => {
    if (file.size > rules.fileLimit) { setError(`That file is too big. The limit is ${fileSize(rules.fileLimit)}.`); return; }
    setBusy(file.name);
    await act(async () => api.upload(groupId, /\.(jpe?g|png|webp)$/i.test(file.name) ? await shrinkImage(file) : file), 'File shared');
    setBusy('');
  };
  const download = async (file: SharedFile) => {
    setError('');
    try {
      const a = document.createElement('a');
      a.href = await api.link(file); a.rel = 'noopener noreferrer';
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { setError(chatErrorText(e, 'group')); }
  };

  return (
    <section aria-label="Group files" className="space-y-2">
      <h3 className="text-sm font-bold text-[var(--text)]">Files</h3>
      <p className="text-xs text-[var(--text-muted)]">PDF, Word, PowerPoint and pictures, up to {fileSize(rules.fileLimit)}. Members, including later ones, can download them. {fileSize(rules.used)} of {fileSize(rules.groupLimit)} used.</p>
      {canPost && rules.canUpload ? (
        <>
          <input ref={input} type="file" accept={ACCEPT} className="hidden" aria-label="Choose a file" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) share(f); }} />
          <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className={`${primary} w-full`}>{busy ? 'Uploading… keep this page open' : '⬆ Share a file'}</button>
          {busy && <p role="status" className="text-xs text-[var(--text-muted)] truncate">{busy}</p>}
          <p className="text-[11px] text-[var(--text-muted)]">Only share files you’re allowed to share. Big files use a lot of mobile data.</p>
        </>
      ) : canPost && <p className="text-xs text-[var(--text-muted)]">Only the group admin and helpers can share files here.</p>}
      {isAdmin && (
        <label className="flex items-center gap-3 min-h-[40px] text-xs font-semibold text-[var(--text-secondary)]">
          <input type="checkbox" checked={rules.staffOnly} onChange={e => { const on = e.target.checked; act(() => api.setStaffOnly(groupId, on), on ? 'Only staff can share files now' : 'Members can share files'); }} />
          Only admin and helpers can share files
        </label>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <ul className="space-y-2">
        {files.map(f => (
          <li key={f.id} className={`${card} py-3`}>
            <div className="flex items-start gap-3">
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-secondary)] text-[var(--text-secondary)]"><Icon name={fileIcon(f.name)} size={20} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[var(--text)] break-all">{f.name}</p>
                <p className="text-xs text-[var(--text-muted)]">{fileSize(f.size)} · {f.uploader}</p>
              </div>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => download(f)} className={`${outline} !min-h-[40px]`}>Download</button>
              {!f.mine && <button type="button" onClick={() => setAsk({ file: f, kind: 'report' })} className={`${small} text-[var(--text-muted)]`}>Report</button>}
              {f.canRemove && <button type="button" onClick={() => setAsk({ file: f, kind: 'remove' })} className={`${small} text-red-600`}>Delete</button>}
            </div>
          </li>
        ))}
      </ul>
      {files.length === 0 && <p className="text-sm text-[var(--text-muted)]">No files yet.</p>}
      {more && <button type="button" className={`${outline} w-full`} onClick={async () => { try { const next = await api.list(groupId, files.length); setFiles(x => [...x, ...next.filter(n => !x.some(f => f.id === n.id))]); setMore(next.length === FILE_PAGE); } catch (e) { setError(chatErrorText(e, 'group')); } }}>Show more files</button>}

      {ask && (
        <FocusPopup label={ask.kind === 'remove' ? 'Delete file' : 'Report file'} onClose={() => setAsk(null)}>
          <p className="font-serif-title text-lg font-bold text-[var(--text)] break-all">{ask.kind === 'remove' ? 'Delete' : 'Report'} “{ask.file.name}”?</p>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{ask.kind === 'remove' ? 'Nobody in the group can download it afterwards. A copy is kept in case it is needed for a safety report. Copies people already downloaded can’t be taken back.' : 'Choose a reason. Our team can open the file. Don’t open it again if it looks harmful.'}</p>
          {ask.kind === 'report' ? (
            <div className="mt-2">
              {REPORT_REASONS.map(r => <button key={r.id} type="button" onClick={() => { const a = ask; setAsk(null); act(() => api.report(groupId, a.file.id, r.id), 'Report sent'); }} className="w-full min-h-[44px] px-3 text-left text-sm text-[var(--text)] rounded-lg hover:bg-[var(--surface-hover)]">{r.label}</button>)}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button type="button" onClick={() => setAsk(null)} className={outline}>Cancel</button>
              <button type="button" onClick={() => { const a = ask; setAsk(null); act(() => api.remove(groupId, a.file.id), 'File deleted'); }} className="min-h-[46px] rounded-xl bg-red-600 text-white text-sm font-semibold">Delete</button>
            </div>
          )}
        </FocusPopup>
      )}
    </section>
  );
}
