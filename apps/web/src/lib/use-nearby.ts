import {
  RadarClient,
  createTransferId,
  generateRandomDeviceName,
  generateRoomCode,
  type AvatarCrop,
  type RadarPeer,
  type RadarRoomInfo,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PeerImpl, getPeerOptions, iceServers } from './env';
import { selfPeerSig, webPeerResourceStore } from './known-peers';

export interface NearbyPeer {
  id: string;
  name: string;
  platform: string;
  avatar?: string;
  avatarCrop?: AvatarCrop;
  lastSeen: number;
  room?: RadarRoomInfo;
}

export interface DropRequest {
  id: string;
  fromId: string;
  fromName: string;
  fromAvatar?: string;
  avatarCrop?: AvatarCrop;
  code: string;
  kind?: 'drop' | 'join';
  ts: number;
}

type DiscoveryPacket =
  | { type: 'presence'; id: string; name: string; platform: string; avatar?: string; room?: RadarRoomInfo; ts: number }
  | { type: 'leave'; id: string }
  | {
      type: 'request-drop';
      id: string;
      targetId: string;
      fromId: string;
      fromName: string;
      fromAvatar?: string;
      code: string;
      kind?: 'drop' | 'join';
      ts: number;
    };

const CHANNEL_NAME = 'localdrop-nearby-v1';
const NAME_STORAGE_KEY = 'localdrop.deviceName';
const VISIBLE_STORAGE_KEY = 'localdrop.visible';
const STALE_MS = 5_000;
const HEARTBEAT_MS = 1_200;
const NAME_DEBOUNCE_MS = 650;
const REQUEST_DEDUP_MS = 4_000;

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

export function useNearby(customServer?: string, avatarDataUrl?: string) {
  const selfIdRef = useRef<string>(createTransferId());
  const avatarRef = useRef(avatarDataUrl);
  avatarRef.current = avatarDataUrl;
  const channelRef = useRef<BroadcastChannel | null>(null);
  const radarRef = useRef<RadarClient | null>(null);
  const [deviceName, setDeviceNameState] = useState<string>(readStoredName);
  const [visible, setVisibleState] = useState<boolean>(readStoredVisible);
  const [radarStatus, setRadarStatus] = useState<RadarStatus>('off');
  const [localPeers, setLocalPeers] = useState<NearbyPeer[]>([]);
  const [remotePeers, setRemotePeers] = useState<RadarPeer[]>([]);
  const [incomingRequest, setIncomingRequest] = useState<DropRequest | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const activeRoomRef = useRef<RadarRoomInfo | undefined>(undefined);
  const nameDebounceRef = useRef<number | null>(null);
  const sentNoticeTimerRef = useRef<number | null>(null);
  const seenRequestsRef = useRef<Map<string, number>>(new Map());

  const handleIncomingRequest = useCallback((req: DropRequest) => {
    const key = `${req.fromId}:${req.code}`;
    const now = Date.now();
    const prev = seenRequestsRef.current.get(key);
    if (prev && now - prev < REQUEST_DEDUP_MS) return;
    seenRequestsRef.current.set(key, now);
    for (const [k, ts] of seenRequestsRef.current.entries()) {
      if (now - ts >= REQUEST_DEDUP_MS) seenRequestsRef.current.delete(k);
    }
    setIncomingRequest(req);
  }, []);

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
      if (sentNoticeTimerRef.current) window.clearTimeout(sentNoticeTimerRef.current);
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
      avatar: avatarRef.current || undefined,
      room: activeRoomRef.current,
      ts: Date.now(),
    } satisfies DiscoveryPacket);
  }, [deviceName, visible]);

  useEffect(() => {
    radarRef.current?.updateAvatar(avatarDataUrl || undefined);
    announceLocal();
  }, [announceLocal, avatarDataUrl]);

  const setActiveRoom = useCallback(
    (room?: RadarRoomInfo) => {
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
            avatar: data.avatar,
            room: data.room,
            lastSeen: Date.now(),
          });
          return next;
        });
      } else if (data.type === 'leave') {
        setLocalPeers((current) => {
          const next = current.filter((p) => p.id !== data.id);
          return next.length === current.length ? current : next;
        });
      } else if (data.type === 'request-drop' && data.targetId === selfIdRef.current) {
        handleIncomingRequest({
          id: data.id,
          fromId: data.fromId,
          fromName: data.fromName,
          fromAvatar: data.fromAvatar,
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
  }, [bcSupported, handleIncomingRequest]);

  useEffect(() => {
    if (!bcSupported) return;
    if (visible) announceLocal();
    const heartbeat = window.setInterval(() => {
      if (visible) announceLocal();
      const cutoff = Date.now() - STALE_MS;
      setLocalPeers((current) => {
        if (current.length === 0) return current;
        const next = current.filter((p) => p.lastSeen > cutoff);
        return next.length === current.length ? current : next;
      });
    }, HEARTBEAT_MS);
    return () => window.clearInterval(heartbeat);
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
      peerSig: selfPeerSig,
      name: deviceName.trim() || detectDefaultName(),
      platform: 'Web',
      avatar: avatarRef.current || undefined,
      room: activeRoomRef.current,
      peerOptions: getPeerOptions(customServer),
      iceServers,
      resourceStore: webPeerResourceStore,
      onPeers: (next) => setRemotePeers(next),
      onRequest: (req) => handleIncomingRequest(req),
      onStatus: (next) => setRadarStatus(next),
    });
    radarRef.current = client;
    client.start();

    return () => {
      client.stop();
      if (radarRef.current === client) radarRef.current = null;
    };
  }, [customServer, handleIncomingRequest, visible]);

  const refresh = useCallback(() => {
    if (!visible) return;
    announceLocal();
    radarRef.current?.refresh();
  }, [announceLocal, visible]);

  useEffect(() => {
    if (!visible) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    const onOnline = () => refresh();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [refresh, visible]);

  const peers = useMemo(() => {
    const merged = new Map<string, NearbyPeer>();
    for (const p of remotePeers) {
      merged.set(p.id, {
        id: p.id,
        name: p.name,
        platform: String(p.platform),
        avatar: p.avatar,
        avatarCrop: p.avatarCrop,
        room: p.room,
        lastSeen: p.lastSeen,
      });
    }
    for (const p of localPeers) {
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
        fromAvatar: avatarRef.current || undefined,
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
      if (sentNoticeTimerRef.current) window.clearTimeout(sentNoticeTimerRef.current);
      sentNoticeTimerRef.current = window.setTimeout(() => {
        setSentNotice(null);
        sentNoticeTimerRef.current = null;
      }, 3200);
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
    refresh,
    sentNotice,
  };
}
