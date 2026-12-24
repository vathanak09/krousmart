const CHUNK_RELOAD_GUARD_KEY = 'krou_smart_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error || '');
  return (
    /failed to fetch dynamically imported module/i.test(msg) ||
    /importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /loading (?:css )?chunk \d+ failed/i.test(msg) ||
    /chunkloaderror/i.test(msg)
  );
}

export async function clearAppCaches(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // ignore cache API errors
  }
}

export function clearAppCachesAndReload(): void {
  void clearAppCaches().finally(() => {
    window.location.reload();
  });
}

/** Triggers at most one automatic reload per cooldown window to recover from post-deploy chunk hash changes. */
export function triggerOneShotChunkReload(): boolean {
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY);
    const lastAt = raw ? Number(raw) : 0;
    if (lastAt && Date.now() - lastAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // If sessionStorage is blocked, do not risk an infinite reload loop
    return false;
  }
  clearAppCachesAndReload();
  return true;
}
