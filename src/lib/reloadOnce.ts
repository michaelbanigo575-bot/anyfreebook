/** An open tab meeting a newer build fails to fetch old files; one fresh load fixes it. Never loops. */
export function reloadIfStale(message: string): void {
  if (!/Loading chunk|Failed to load chunk|ChunkLoadError|Failed to fetch dynamically imported|error loading dynamically imported|Importing a module script failed|is not a function|reading 'get'/i.test(message)) return;
  try {
    if (Date.now() - Number(sessionStorage.getItem('afb-reloaded') || 0) < 60_000) return;
    sessionStorage.setItem('afb-reloaded', String(Date.now()));
    window.location.reload();
  } catch { /* storage blocked */ }
}
