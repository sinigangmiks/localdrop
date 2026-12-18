import { useCallback, useEffect, useRef, useState } from 'react';

export type WebUpdateStatus = 'idle' | 'checking' | 'available' | 'up-to-date';

function extractEntryScript(html: string): string | null {
  const match = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/i);
  return match?.[1] ?? null;
}

function currentEntryScript(): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  return el?.getAttribute('src') ?? null;
}

export async function clearWebCachesAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update().catch(() => undefined);
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Ignore cache API restrictions.
  }
  window.location.reload();
}

export function useWebUpdate(autoUpdate: boolean, canAutoReload: boolean) {
  const [status, setStatus] = useState<WebUpdateStatus>('idle');
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const baselineScriptRef = useRef<string | null>(null);

  useEffect(() => {
    baselineScriptRef.current = currentEntryScript();
  }, []);

  const checkNow = useCallback(
    async (manual = false) => {
      if (checkingRef.current || typeof window === 'undefined' || !navigator.onLine) return;
      const now = Date.now();
      if (!manual && now - lastCheckAtRef.current < 45_000) return;

      checkingRef.current = true;
      lastCheckAtRef.current = now;
      if (manual) setStatus('checking');

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          await reg?.update().catch(() => undefined);
        }

        const res = await fetch(`/?__ld_check=${now}`, { cache: 'no-store' });
        if (!res.ok) {
          if (manual) setStatus('up-to-date');
          return;
        }
        const html = await res.text();
        const remoteScript = extractEntryScript(html);
        const currentScript = baselineScriptRef.current ?? currentEntryScript();

        setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

        if (remoteScript && currentScript && remoteScript !== currentScript) {
          setUpdateAvailable(true);
          setStatus('available');
          if (autoUpdate && canAutoReload) {
            await clearWebCachesAndReload();
          }
          return;
        }

        setStatus('up-to-date');
      } catch {
        if (manual) setStatus('idle');
      } finally {
        checkingRef.current = false;
      }
    },
    [autoUpdate, canAutoReload],
  );

  // If an update was detected while transferring and the user finishes, apply automatically when autoUpdate is on.
  useEffect(() => {
    if (updateAvailable && autoUpdate && canAutoReload) {
      void clearWebCachesAndReload();
    }
  }, [autoUpdate, canAutoReload, updateAvailable]);

  useEffect(() => {
    if (!autoUpdate || import.meta.env.DEV) return;
    const initial = window.setTimeout(() => void checkNow(false), 3_500);
    const interval = window.setInterval(() => void checkNow(false), 90_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkNow(false);
      }
    };
    const onOnline = () => void checkNow(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [autoUpdate, checkNow]);

  return {
    status,
    updateAvailable,
    lastChecked,
    checkNow: () => void checkNow(true),
    refreshApp: () => void clearWebCachesAndReload(),
  };
}
