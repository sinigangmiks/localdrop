import {
  RadarClient,
  createTransferId,
  generateRoomCode,
  type RadarDropRequest,
  type RadarPeer,
  type RadarRoomInfo,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform } from '../lib/env';
import { PeerImpl } from '../lib/peer';

const NAME_DEBOUNCE_MS = 650;

export function useMobileRadar(deviceName: string, customServer?: string, avatar?: string) {
  const selfIdRef = useRef<string>(createTransferId());
  const radarRef = useRef<RadarClient | null>(null);
  const activeRoomRef = useRef<RadarRoomInfo | undefined>(undefined);
  const recentlyLeftCodesRef = useRef<Map<string, number>>(new Map());
  const avatarRef = useRef<string | undefined>(avatar);
  avatarRef.current = avatar;
  const nameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(true);
  const [status, setStatus] = useState<RadarStatus>('off');
  const [peers, setPeers] = useState<RadarPeer[]>([]);
  const [incomingRequest, setIncomingRequest] = useState<RadarDropRequest | null>(null);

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
      name: deviceName.trim() || 'Mobile device',
      platform,
      room: activeRoomRef.current,
      avatar: avatarRef.current,
      peerOptions: getPeerOptions(customServer),
      iceServers,
      onPeers: (next) => setPeers(next),
      onRequest: (req) => {
        if (req.kind === 'join') {
          const reqCode = req.code.toUpperCase();
          const leftExpiry = recentlyLeftCodesRef.current.get(reqCode) ?? 0;
          if (leftExpiry > Date.now() || activeRoomRef.current?.code.toUpperCase() !== reqCode) {
            return;
          }
        }
        Vibration.vibrate([0, 120, 80, 120]);
        setIncomingRequest(req);
      },
      onStatus: (next) => setStatus(next),
    });
    radarRef.current = client;
    client.start();

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        client.ensureAlive();
      }
    });

    return () => {
      sub.remove();
      client.stop();
      if (radarRef.current === client) radarRef.current = null;
    };
  }, [customServer, visible]);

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
    radarRef.current?.updateAvatar(avatar);
  }, [avatar]);

  const setActiveRoom = useCallback((room?: RadarRoomInfo) => {
    const prevCode = activeRoomRef.current?.code?.toUpperCase();
    if (!room && prevCode) {
      recentlyLeftCodesRef.current.set(prevCode, Date.now() + 20_000);
    } else if (room?.code) {
      recentlyLeftCodesRef.current.delete(room.code.toUpperCase());
    }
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

  return {
    visible,
    setVisible,
    setActiveRoom,
    status,
    peers,
    incomingRequest,
    dismissRequest,
    requestDrop,
  };
}
