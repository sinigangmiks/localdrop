import * as Updates from 'expo-updates';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'unavailable'
  | 'error';

export function useAppUpdates(autoUpdate = true) {
  const [state, setState] = useState<UpdateState>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      if (!mountedRef.current) return;
      setState('error');
      setMessage('Could not restart automatically. Reopen the app to apply.');
    }
  }, []);

  const checkForUpdate = useCallback(
    async (manual = false) => {
      if (inFlightRef.current) return;
      if (__DEV__ || !Updates.isEnabled) {
        if (manual) {
          setState('unavailable');
          setMessage('OTA updates run in installed preview/production APK builds.');
        }
        return;
      }

      inFlightRef.current = true;
      try {
        setState('checking');
        setMessage(manual ? 'Checking for updates…' : null);
        const check = await Updates.checkForUpdateAsync();
        if (!mountedRef.current) return;
        setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

        if (!check.isAvailable) {
          setState('up-to-date');
          if (manual) setMessage('You are on the latest version.');
          return;
        }

        setState('downloading');
        setMessage('Downloading app update…');
        const fetched = await Updates.fetchUpdateAsync();
        if (!mountedRef.current) return;
        if (fetched.isNew) {
          setState('ready');
          setMessage('Update downloaded and ready to apply.');
        } else {
          setState('up-to-date');
          if (manual) setMessage('You are on the latest version.');
        }
      } catch (cause) {
        if (!mountedRef.current) return;
        setState('error');
        setMessage(cause instanceof Error ? cause.message : 'Could not check for updates.');
      } finally {
        inFlightRef.current = false;
      }
    },
    [],
  );

  useEffect(() => {
    if (autoUpdate) {
      void checkForUpdate(false);
    }
  }, [autoUpdate, checkForUpdate]);

  const checkNow = useCallback(() => void checkForUpdate(true), [checkForUpdate]);
  const triggerApply = useCallback(() => void applyUpdate(), [applyUpdate]);

  return useMemo(
    () => ({
      state,
      message,
      lastChecked,
      channel: Updates.channel ?? 'preview',
      runtimeVersion: Updates.runtimeVersion ?? '0.1.0',
      checkNow,
      applyUpdate: triggerApply,
    }),
    [checkNow, lastChecked, message, state, triggerApply],
  );
}
