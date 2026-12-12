// Must run before PeerJS is evaluated: it installs RTCPeerConnection and the
// rest of the WebRTC globals that PeerJS expects on the global object.
import './webrtc-env';
import type { PeerConstructor } from '@localdrop/core';
import Peer from 'peerjs';

export const PeerImpl = Peer as unknown as PeerConstructor;
