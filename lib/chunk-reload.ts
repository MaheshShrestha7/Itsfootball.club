// After a deploy, a tab that was already open still asks for the old build's script files, which
// are gone ("Failed to load chunk ..."). A fresh load of the page fixes it, so do that once.
const CHUNK_ERROR = /ChunkLoadError|Loading chunk|Failed to load chunk|Loading CSS chunk|dynamically imported module|Importing a module script failed/i;
const KEY = 'chunk-reload-at';

export function isChunkLoadError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  return CHUNK_ERROR.test(`${e?.name ?? ''} ${e?.message ?? String(error)}`);
}

/** Reloads the page and returns true, unless it already did so in the last minute (then the error is real). */
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // no sessionStorage: can't tell a loop from a first try, so don't risk one
  }
  window.location.reload();
  return true;
}
