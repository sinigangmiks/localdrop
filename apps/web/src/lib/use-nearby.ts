import { createTransferId, generateRoomCode } from '@localdrop/core';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface NearbyPeer {
  id: string;
  name: string;
  platform: string;
  lastSeen: number;
}

export interface DropRequest {
  id: string;
  fromId: string;
  fromName: string;
  code: string;
  ts: number;
}

type DiscoveryPacket =
  | { type: 'presence'; id: string; name: string; platform: string; ts: number }
  | { type: 'leave'; id: string }
  | { type: 'request-drop'; id: string; targetId: string; fromId: string; fromName: string; code: string; ts: number };

const CHANNEL_NAME = 'localdrop-nearby-v1';
const NAME_STORAGE_KEY = 'localdrop.deviceName';
const VISIBLE_STORAGE_KEY = 'localdrop.visible';
const STALE_MS = 10_000;
const HEARTBEAT_MS = 3_000;

function detectDefaultName(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Device';
  return `${browser} · ${os}`;
}

function readStoredName(): string {
  try {
    const saved = localStorage.getItem(NAME_STORAGE_KEY)?.trim();
    if (saved) return saved.slice(0, 32);
  } catch {
    // Ignore storage restrictions.
  }
  return detectDefaultName();
}

function readStoredVisible(): boolean {
  try {
    const saved = localStorage.getItem(VISIBLE_STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore storage restrictions.
  }
  return true;
}

export function useNearby() {
  const selfIdRef = useRef<string>(createTransferId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [deviceName, setDeviceNameState] = useState<string>(readStoredName);
  const [visible, setVisibleState] = useState<boolean>(readStoredVisible);
  const [peers, setPeers] = useState<NearbyPeer[]>([]);
  const [incomingRequest, setIncomingRequest] = useState<DropRequest | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const supported = typeof BroadcastChannel !== 'undefined';

  const setDeviceName = useCallback((name: string) => {
    const cleaned = name.slice(0, 32);
    setDeviceNameState(cleaned);
    try {
      if (cleaned.trim()) localStorage.setItem(NAME_STORAGE_KEY, cleaned.trim());
    } catch {
      // Ignore storage restrictions.
    }
  }, []);

  const setVisible = useCallback((next: boolean) => {
    setVisibleState(next);
    try {
      localStorage.setItem(VISIBLE_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage restrictions.
    }
    if (!next) {
      channelRef.current?.postMessage({ type: 'leave', id: selfIdRef.current } satisfies DiscoveryPacket);
    }
  }, []);

  const announce = useCallback(() => {
    if (!visible || !channelRef.current) return;
    const label = deviceName.trim() || detectDefaultName();
    channelRef.current.postMessage({
      type: 'presence',
      id: selfIdRef.current,
      name: label,
      platform: 'Web',
      ts: Date.now(),
    } satisfies DiscoveryPacket);
  }, [deviceName, visible]);

  useEffect(() => {
    if (!supported) return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;

    channel.onmessage = (event: MessageEvent<DiscoveryPacket>) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'presence' && data.id !== selfIdRef.current) {
        setPeers((current) => {
          const next = current.filter((p) => p.id !== data.id);
          next.push({ id: data.id, name: data.name, platform: data.platform, lastSeen: Date.now() });
          return next.sort((a, b) => a.name.localeCompare(b.name));
        });
      } else if (data.type === 'leave') {
        setPeers((current) => current.filter((p) => p.id !== data.id));
      } else if (data.type === 'request-drop' && data.targetId === selfIdRef.current) {
        setIncomingRequest({
          id: data.id,
          fromId: data.fromId,
          fromName: data.fromName,
          code: data.code,
          ts: data.ts,
        });
      }
    };

    const selfId = selfIdRef.current;
    return () => {
      channel.postMessage({ type: 'leave', id: selfId } satisfies DiscoveryPacket);
      channel.close();
      channelRef.current = null;
    };
  }, [supported]);

  useEffect(() => {
    if (!supported) return;
    if (visible) announce();
    const heartbeat = window.setInterval(() => {
      if (visible) announce();
      const cutoff = Date.now() - STALE_MS;
      setPeers((current) => current.filter((p) => p.lastSeen > cutoff));
    }, HEARTBEAT_MS);
    return () => window.clearInterval(heartbeat);
  }, [announce, supported, visible]);

  const requestDrop = useCallback(
    (peer: NearbyPeer): string => {
      const code = generateRoomCode();
      const label = deviceName.trim() || detectDefaultName();
      channelRef.current?.postMessage({
        type: 'request-drop',
        id: createTransferId(),
        targetId: peer.id,
        fromId: selfIdRef.current,
        fromName: label,
        code,
        ts: Date.now(),
      } satisfies DiscoveryPacket);
      setSentNotice(`Requested a drop from ${peer.name}`);
      window.setTimeout(() => setSentNotice(null), 3200);
      return code;
    },
    [deviceName],
  );

  const dismissRequest = useCallback(() => {
    setIncomingRequest(null);
  }, []);

  return {
    supported,
    deviceName,
    setDeviceName,
    visible,
    setVisible,
    peers,
    incomingRequest,
    dismissRequest,
    requestDrop,
    sentNotice,
  };
}
