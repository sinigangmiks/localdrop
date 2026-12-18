import {
  RadarClient,
  createTransferId,
  generateRoomCode,
  type AvatarCrop,
  type RadarDropRequest,
  type RadarPeer,
  type RadarRoomInfo,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform } from '../lib/env';
import { cacheRemoteAvatarUri } from '../lib/files';
import { getKnownAvatarFileUri, mobilePeerResourceStore } from '../lib/known-peers';
import { PeerImpl } from '../lib/peer';

const NAME_DEBOUNCE_MS = 650;

export function useMobileRadar(
  deviceName: string,
  customServer?: string,
  avatar?: string,
  initialVisible = true,
  hapticsEnabled = true,
  peerSig?: string,
  avatarCrop?: AvatarCrop | null,
) {
  const selfIdRef = useRef<string>(createTransferId());
  const radarRef = useRef<RadarClient | null>(null);
  const activeRoomRef = useRef<RadarRoomInfo | undefined>(undefined);
  const avatarRef = useRef<string | undefined>(avatar);
  avatarRef.current = avatar;
  const avatarCropRef = useRef<AvatarCrop | undefined>(avatarCrop ?? undefined);
  avatarCropRef.current = avatarCrop ?? undefined;
  const peerSigRef = useRef<string | undefined>(peerSig);
  peerSigRef.current = peerSig;
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;
  const nameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(initialVisible);
  const [status, setStatus] = useState<RadarStatus>('off');
  const [peers, setPeers] = useState<RadarPeer[]>([]);
  const [incomingRequest, setIncomingRequest] = useState<RadarDropRequest | null>(null);
  const statusRef = useRef<RadarStatus>('off');
  statusRef.current = status;
  const appStateRef = useRef(AppState.currentState);
  const seenRequestsRef = useRef<Map<string, number>>(new Map());
  const peersSeqRef = useRef(0);

  useEffect(() => {
    if (!visible) {
      radarRef.current?.stop();
      radarRef.current = null;
      setPeers([]);
      setStatus('off');
      return;
    }

    const client = new RadarClient({
      Peer: PeerImpl,
      selfId: selfIdRef.current,
      peerSig: peerSigRef.current,
      name: deviceName.trim() || 'Mobile device',
      platform,
      avatar: avatarRef.current,
      avatarCrop: avatarCropRef.current,
      room: activeRoomRef.current,
      peerOptions: getPeerOptions(customServer),
      iceServers,
      resourceStore: mobilePeerResourceStore,
      onPeers: (next) => {
        const seq = ++peersSeqRef.current;
        const withDisk = next.map((p) => {
          const diskUri = getKnownAvatarFileUri(p.avatarHash);
          return diskUri ? { ...p, avatar: diskUri } : p;
        });
        const needsCache = withDisk.some((p) => p.avatar && p.avatar.length > 40_000);
        if (!needsCache) {
          setPeers(withDisk);
          return;
        }
        void Promise.all(
          withDisk.map(async (p) => {
            if (!p.avatar || p.avatar.length <= 40_000) return p;
            const uri = await cacheRemoteAvatarUri(p.avatar);
            return uri ? { ...p, avatar: uri } : p;
          }),
        ).then((resolved) => {
          if (peersSeqRef.current === seq && radarRef.current === client) {
            setPeers(resolved);
          }
        });
      },
      onRequest: (req) => {
        const now = Date.now();
        for (const [k, ts] of seenRequestsRef.current) {
          if (now - ts > 6000) seenRequestsRef.current.delete(k);
        }
        const dedupeKey = `${req.fromId}:${req.code}:${req.kind ?? 'drop'}`;
        if (seenRequestsRef.current.has(dedupeKey)) return;
        seenRequestsRef.current.set(dedupeKey, now);
        if (hapticsRef.current) Vibration.vibrate([0, 120, 80, 120]);
        if (req.fromAvatar && req.fromAvatar.length > 40_000) {
          void cacheRemoteAvatarUri(req.fromAvatar).then((uri) => {
            setIncomingRequest(uri ? { ...req, fromAvatar: uri } : req);
          });
        } else {
          setIncomingRequest(req);
        }
      },
      onStatus: (next) => setStatus(next),
    });
    radarRef.current = client;
    client.start();

    return () => {
      client.stop();
      if (radarRef.current === client) radarRef.current = null;
    };
  }, [customServer, visible]);

  useEffect(() => {
    radarRef.current?.updateAvatar(avatar, avatarCrop ?? undefined);
  }, [avatar, avatarCrop]);

  useEffect(() => {
    if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
    nameDebounceRef.current = setTimeout(() => {
      radarRef.current?.updateName(deviceName.trim() || 'Mobile device');
    }, NAME_DEBOUNCE_MS);
    return () => {
      if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
    };
  }, [deviceName]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev !== 'active' && nextState === 'active' && visible && radarRef.current) {
        if (statusRef.current !== 'online') {
          radarRef.current.stop();
          radarRef.current.start();
        } else {
          radarRef.current.refresh();
        }
      }
    });
    return () => sub.remove();
  }, [visible]);

  const refresh = useCallback(() => {
    if (!visible || !radarRef.current) return;
    if (statusRef.current !== 'online') {
      radarRef.current.stop();
      radarRef.current.start();
    } else {
      radarRef.current.refresh();
    }
  }, [visible]);

  const setActiveRoom = useCallback((room?: RadarRoomInfo) => {
    activeRoomRef.current = room;
    radarRef.current?.updateRoom(room);
  }, []);

  const requestDrop = useCallback((peer: RadarPeer): { code: string; kind: 'drop' | 'join' } => {
    const kind: 'drop' | 'join' = peer.room ? 'join' : 'drop';
    const code = peer.room ? peer.room.code : generateRoomCode();
    radarRef.current?.requestDrop(peer.id, code, kind);
    return { code, kind };
  }, []);

  const dismissRequest = useCallback(() => {
    setIncomingRequest(null);
  }, []);

  return useMemo(
    () => ({
      visible,
      setVisible,
      setActiveRoom,
      status,
      peers,
      incomingRequest,
      dismissRequest,
      requestDrop,
      refresh,
    }),
    [dismissRequest, incomingRequest, peers, refresh, requestDrop, setActiveRoom, status, visible],
  );
}
