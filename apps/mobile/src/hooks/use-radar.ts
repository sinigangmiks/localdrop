import {
  RadarClient,
  createTransferId,
  generateRoomCode,
  type RadarDropRequest,
  type RadarPeer,
  type RadarStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform } from '../lib/env';
import { PeerImpl } from '../lib/peer';

export function useMobileRadar(deviceName: string, customServer?: string) {
  const selfIdRef = useRef<string>(createTransferId());
  const radarRef = useRef<RadarClient | null>(null);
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
      peerOptions: getPeerOptions(customServer),
      iceServers,
      onPeers: (next) => setPeers(next),
      onRequest: (req) => {
        Vibration.vibrate([0, 120, 80, 120]);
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
    radarRef.current?.updateName(deviceName.trim() || 'Mobile device');
  }, [deviceName]);

  const requestDrop = useCallback((peer: RadarPeer): string => {
    const code = generateRoomCode();
    radarRef.current?.requestDrop(peer.id, code);
    return code;
  }, []);

  const dismissRequest = useCallback(() => {
    setIncomingRequest(null);
  }, []);

  return {
    visible,
    setVisible,
    status,
    peers,
    incomingRequest,
    dismissRequest,
    requestDrop,
  };
}
