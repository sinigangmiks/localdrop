import * as Updates from 'expo-updates';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';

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

  const applyUpdate = useCallback(async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      setState('error');
      setMessage('Could not restart automatically. Reopen the app to apply.');
    }
  }, []);

  const checkForUpdate = useCallback(
    async (manual = false) => {
      if (__DEV__ || !Updates.isEnabled) {
        if (manual) {
          setState('unavailable');
          setMessage('OTA updates run in installed preview/production APK builds.');
        }
        return;
      }

      try {
        setState('checking');
        setMessage(manual ? 'Checking for updates…' : null);
        const check = await Updates.checkForUpdateAsync();
        setLastChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

        if (!check.isAvailable) {
          setState('up-to-date');
          if (manual) setMessage('You are on the latest version.');
          return;
        }

        setState('downloading');
        setMessage('Downloading app update…');
        const fetched = await Updates.fetchUpdateAsync();
        if (fetched.isNew) {
          setState('ready');
          setMessage('Update downloaded and ready to apply.');
          Alert.alert(
            'Update ready',
            'A new version of LocalDrop was downloaded. Restart now to apply it?',
            [
              { text: 'Later', style: 'cancel' },
              { text: 'Restart now', onPress: () => void applyUpdate() },
            ],
          );
        } else {
          setState('up-to-date');
          if (manual) setMessage('You are on the latest version.');
        }
      } catch (cause) {
        setState('error');
        setMessage(cause instanceof Error ? cause.message : 'Could not check for updates.');
      }
    },
    [applyUpdate],
  );

  useEffect(() => {
    if (autoUpdate) {
      void checkForUpdate(false);
    }
  }, [autoUpdate, checkForUpdate]);

  return {
    state,
    message,
    lastChecked,
    channel: Updates.channel ?? 'preview',
    runtimeVersion: Updates.runtimeVersion ?? '0.1.0',
    checkNow: () => void checkForUpdate(true),
    applyUpdate: () => void applyUpdate(),
  };
}
