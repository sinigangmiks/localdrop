import {
  RadarClient,
  createTransferId,
  generateRandomDeviceName,
  generateRoomCode,
  type RadarPeer,
  type RadarRoomInfo,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PeerImpl, getPeerOptions, iceServers } from './env';

export interface NearbyPeer {
  id: string;
  name: string;
  platform: string;
  lastSeen: number;
  room?: RadarRoomInfo;
  avatar?: string;
}

export interface DropRequest {
  id: string;
  fromId: string;
  fromName: string;
  code: string;
  kind?: 'drop' | 'join';
  ts: number;
}

type DiscoveryPacket =
  | {
      type: 'presence';
      id: string;
      name: string;
      platform: string;
      room?: RadarRoomInfo;
      avatar?: string;
      ts: number;
    }
  | { type: 'leave'; id: string }
  | {
      type: 'request-drop';
      id: string;
      targetId: string;
      fromId: string;
      fromName: string;
      code: string;
      kind?: 'drop' | 'join';
      ts: number;
    };

const CHANNEL_NAME = 'localdrop-nearby-v1';
const NAME_STORAGE_KEY = 'localdrop.deviceName';
const VISIBLE_STORAGE_KEY = 'localdrop.visible';
const STALE_MS = 7_000;
const HEARTBEAT_MS = 2_000;
const NAME_DEBOUNCE_MS = 650;
const TAB_ID_KEY = 'localdrop.tabId';

function getOrCreateTabId(): string {
  try {
    const existing = sessionStorage.getItem(TAB_ID_KEY)?.trim();
    if (existing) return existing;
    const next = createTransferId();
    sessionStorage.setItem(TAB_ID_KEY, next);
    return next;
  } catch {
    return createTransferId();
  }
}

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
    const assigned = generateRandomDeviceName();
    localStorage.setItem(NAME_STORAGE_KEY, assigned);
    return assigned;
  } catch {
    return generateRandomDeviceName();
  }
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

export function useNearby(customServer?: string, avatar?: string) {
  const selfIdRef = useRef<string>(getOrCreateTabId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const radarRef = useRef<RadarClient | null>(null);
  const avatarRef = useRef<string | undefined>(avatar);
  avatarRef.current = avatar;
  const [deviceName, setDeviceNameState] = useState<string>(readStoredName);
  const [visible, setVisibleState] = useState<boolean>(readStoredVisible);
  const [radarStatus, setRadarStatus] = useState<RadarStatus>('off');
  const [localPeers, setLocalPeers] = useState<NearbyPeer[]>([]);
  const [remotePeers, setRemotePeers] = useState<RadarPeer[]>([]);
  const [incomingRequest, setIncomingRequest] = useState<DropRequest | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const activeRoomRef = useRef<RadarRoomInfo | undefined>(undefined);
  const recentlyLeftCodesRef = useRef<Map<string, number>>(new Map());
  const nameDebounceRef = useRef<number | null>(null);

  const bcSupported = typeof BroadcastChannel !== 'undefined';

  const setDeviceName = useCallback((name: string) => {
    const cleaned = name.slice(0, 32);
    setDeviceNameState(cleaned);
    if (nameDebounceRef.current) window.clearTimeout(nameDebounceRef.current);
    nameDebounceRef.current = window.setTimeout(() => {
      const committed = cleaned.trim() || detectDefaultName();
      radarRef.current?.updateName(committed);
      try {
        if (cleaned.trim()) localStorage.setItem(NAME_STORAGE_KEY, cleaned.trim());
      } catch {
        // Ignore storage restrictions.
      }
    }, NAME_DEBOUNCE_MS);
  }, []);

  const randomizeName = useCallback(() => {
    if (nameDebounceRef.current) {
      window.clearTimeout(nameDebounceRef.current);
      nameDebounceRef.current = null;
    }
    const next = generateRandomDeviceName(deviceName.trim());
    setDeviceNameState(next);
    radarRef.current?.updateName(next);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
  }, [deviceName]);

  useEffect(() => {
    return () => {
      if (nameDebounceRef.current) window.clearTimeout(nameDebounceRef.current);
    };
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
      setLocalPeers([]);
      setRemotePeers([]);
    }
  }, []);

  const announceLocal = useCallback(() => {
    if (!visible || !channelRef.current) return;
    const label = deviceName.trim() || detectDefaultName();
    channelRef.current.postMessage({
      type: 'presence',
      id: selfIdRef.current,
      name: label,
      platform: 'Web',
      room: activeRoomRef.current,
      avatar: avatarRef.current || undefined,
      ts: Date.now(),
    } satisfies DiscoveryPacket);
  }, [deviceName, visible]);

  const setActiveRoom = useCallback(
    (room?: RadarRoomInfo) => {
      const prevCode = activeRoomRef.current?.code?.toUpperCase();
      if (!room && prevCode) {
        recentlyLeftCodesRef.current.set(prevCode, Date.now() + 20_000);
      } else if (room?.code) {
        recentlyLeftCodesRef.current.delete(room.code.toUpperCase());
      }
      activeRoomRef.current = room;
      radarRef.current?.updateRoom(room);
      announceLocal();
    },
    [announceLocal],
  );

  // Same-browser tab discovery via BroadcastChannel
  useEffect(() => {
    if (!bcSupported) return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;

    channel.onmessage = (event: MessageEvent<DiscoveryPacket>) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'presence' && data.id !== selfIdRef.current) {
        setLocalPeers((current) => {
          const next = current.filter((p) => p.id !== data.id);
          next.push({
            id: data.id,
            name: data.name,
            platform: data.platform,
            room: data.room,
            avatar: data.avatar,
            lastSeen: Date.now(),
          });
          return next;
        });
      } else if (data.type === 'leave') {
        setLocalPeers((current) => current.filter((p) => p.id !== data.id));
      } else if (data.type === 'request-drop' && data.targetId === selfIdRef.current) {
        const reqCode = data.code.toUpperCase();
        if (data.kind === 'join') {
          const leftExpiry = recentlyLeftCodesRef.current.get(reqCode) ?? 0;
          if (leftExpiry > Date.now() || activeRoomRef.current?.code.toUpperCase() !== reqCode) {
            return;
          }
        }
        setIncomingRequest({
          id: data.id,
          fromId: data.fromId,
          fromName: data.fromName,
          code: data.code,
          kind: data.kind,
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
  }, [bcSupported]);

  useEffect(() => {
    if (!bcSupported) return;
    if (visible) announceLocal();
    const heartbeat = window.setInterval(() => {
      if (visible) announceLocal();
      const cutoff = Date.now() - STALE_MS;
      setLocalPeers((current) => current.filter((p) => p.lastSeen > cutoff));
    }, HEARTBEAT_MS);

    const wake = () => {
      if (document.visibilityState === 'visible' && visible) {
        announceLocal();
        radarRef.current?.ensureAlive();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, [announceLocal, bcSupported, visible]);

  // Cross-device discovery via PeerJS RadarClient
  useEffect(() => {
    if (!visible) {
      radarRef.current?.stop();
      radarRef.current = null;
      setRadarStatus('off');
      return;
    }

    const client = new RadarClient({
      Peer: PeerImpl,
      selfId: selfIdRef.current,
      name: deviceName.trim() || detectDefaultName(),
      platform: 'Web',
      room: activeRoomRef.current,
      avatar: avatarRef.current || undefined,
      peerOptions: getPeerOptions(customServer),
      iceServers,
      onPeers: (next) => setRemotePeers(next),
      onRequest: (req) => {
        if (req.kind === 'join') {
          const reqCode = req.code.toUpperCase();
          const leftExpiry = recentlyLeftCodesRef.current.get(reqCode) ?? 0;
          if (leftExpiry > Date.now() || activeRoomRef.current?.code.toUpperCase() !== reqCode) {
            return;
          }
        }
        setIncomingRequest(req);
      },
      onStatus: (next) => setRadarStatus(next),
    });
    radarRef.current = client;
    client.start();

    const onPageExit = () => {
      client.stop();
      channelRef.current?.postMessage({ type: 'leave', id: selfIdRef.current } satisfies DiscoveryPacket);
    };
    window.addEventListener('pagehide', onPageExit);
    window.addEventListener('beforeunload', onPageExit);

    return () => {
      window.removeEventListener('pagehide', onPageExit);
      window.removeEventListener('beforeunload', onPageExit);
      client.stop();
      if (radarRef.current === client) radarRef.current = null;
    };
  }, [customServer, visible]);

  useEffect(() => {
    radarRef.current?.updateAvatar(avatar || undefined);
    announceLocal();
  }, [announceLocal, avatar]);

  const peers = useMemo(() => {
    const merged = new Map<string, NearbyPeer>();
    for (const p of remotePeers) {
      if (p.id === selfIdRef.current) continue;
      merged.set(p.id, {
        id: p.id,
        name: p.name,
        platform: String(p.platform),
        room: p.room,
        avatar: p.avatar,
        lastSeen: p.lastSeen,
      });
    }
    for (const p of localPeers) {
      if (p.id === selfIdRef.current) continue;
      merged.set(p.id, p);
    }
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [localPeers, remotePeers]);

  const requestDrop = useCallback(
    (peer: NearbyPeer): { code: string; kind: 'drop' | 'join' } => {
      const kind: 'drop' | 'join' = peer.room ? 'join' : 'drop';
      const code = peer.room ? peer.room.code : generateRoomCode();
      const label = deviceName.trim() || detectDefaultName();

      channelRef.current?.postMessage({
        type: 'request-drop',
        id: createTransferId(),
        targetId: peer.id,
        fromId: selfIdRef.current,
        fromName: label,
        code,
        kind,
        ts: Date.now(),
      } satisfies DiscoveryPacket);

      radarRef.current?.requestDrop(peer.id, code, kind);

      setSentNotice(
        kind === 'join'
          ? `Joining ${peer.name}’s ${peer.room?.isGroup ? 'group' : 'room'} (${code})…`
          : `Requested a drop from ${peer.name}`,
      );
      window.setTimeout(() => setSentNotice(null), 3200);
      return { code, kind };
    },
    [deviceName],
  );

  const dismissRequest = useCallback(() => {
    setIncomingRequest(null);
  }, []);

  return {
    supported: true,
    deviceName,
    setDeviceName,
    randomizeName,
    setActiveRoom,
    visible,
    setVisible,
    radarStatus,
    peers,
    incomingRequest,
    dismissRequest,
    requestDrop,
    sentNotice,
  };
}
