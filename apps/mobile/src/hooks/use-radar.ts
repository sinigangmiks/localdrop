import {
  RadarClient,
  createTransferId,
  generateRoomCode,
  type RadarDropRequest,
  type RadarPeer,
  type RadarRoomInfo,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform } from '../lib/env';
import { PeerImpl } from '../lib/peer';

const NAME_DEBOUNCE_MS = 650;

export function useMobileRadar(
  deviceName: string,
  customServer?: string,
  avatar?: string,
  initialVisible = true,
  hapticsEnabled = true,
) {
  const selfIdRef = useRef<string>(createTransferId());
  const radarRef = useRef<RadarClient | null>(null);
  const activeRoomRef = useRef<RadarRoomInfo | undefined>(undefined);
  const avatarRef = useRef<string | undefined>(avatar);
  avatarRef.current = avatar;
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
      avatar: avatarRef.current,
      room: activeRoomRef.current,
      peerOptions: getPeerOptions(customServer),
      iceServers,
      onPeers: (next) => setPeers(next),
      onRequest: (req) => {
        if (hapticsRef.current) Vibration.vibrate([0, 120, 80, 120]);
        setIncomingRequest(req);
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
    radarRef.current?.updateAvatar(avatar);
  }, [avatar]);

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
      if (prev === 'background' && nextState === 'active' && visible && radarRef.current) {
        if (statusRef.current !== 'online') {
          radarRef.current.stop();
          radarRef.current.start();
        }
      }
    });
    return () => sub.remove();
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
    }),
    [dismissRequest, incomingRequest, peers, requestDrop, setActiveRoom, status, visible],
  );
}
