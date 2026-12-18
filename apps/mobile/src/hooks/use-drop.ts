import {
  DEFAULT_CHUNK_SIZE,
  IDLE_TIMEOUT_MS,
  LocalDropSession,
  PROTOCOL_VERSION,
  TransferReceiver,
  TransferSender,
  createHello,
  createTransferId,
  formatRoomCode,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomJoinUrl,
  type AvatarCrop,
  type ControlMessage,
  type FileMeta,
  type GroupMember,
  type OfferMessage,
  type OutgoingFile,
  type SessionStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Share, Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform, webAppUrl } from '../lib/env';
import {
  buildOutgoingFromUris,
  cacheRemoteAvatarUri,
  cleanupCachedFiles,
  createReceiveSink,
  pickFiles,
  saveFilesToDevice,
  shareFiles,
  type PickedFile,
  type ReceivedFileRecord,
} from '../lib/files';
import { getKnownAvatarFileUri, mobilePeerResourceStore } from '../lib/known-peers';
import { PeerImpl } from '../lib/peer';
import type { TransferView } from '../lib/types';

const IDLE_WARNING_MS = 4 * 60 * 1000;
const LARGE_TRANSFER_BYTES = 500 * 1024 * 1024;
const MAX_INLINE_AVATAR_LENGTH = 16_000;
const PROGRESS_TOUCH_THROTTLE_MS = 15_000;
const ACCEPT_RETRY_INTERVAL_MS = 2_500;
const ACCEPT_MAX_RETRIES = 4;

function compactAvatar(avatar?: string | null): string | undefined {
  if (!avatar || avatar.length > MAX_INLINE_AVATAR_LENGTH) return undefined;
  return avatar;
}

interface OutgoingOffer {
  transferId: string;
  files: OutgoingFile[];
  totalBytes: number;
  chunkSize: number;
  targetPeerId?: string;
}

interface ActiveReceiver {
  transferId: string;
  receiver: TransferReceiver;
}

export interface SessionChatMessage {
  id: string;
  sender: 'me' | 'peer';
  senderName?: string;
  senderAvatar?: string;
  text: string;
  ts: number;
}

interface UseDropResult {
  phase: 'home' | 'room';
  role: 'host' | 'guest';
  code: string;
  status: SessionStatus;
  error: string | null;
  notice: string | null;
  peerName: string | null;
  peerCount: number;
  members: GroupMember[];
  pendingGroupCount: number;
  idleWarning: boolean;
  respondGroupRequest: (allow: boolean) => void;
  incomingOffer: OfferMessage | null;
  pendingOfferCount: number;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  reactions: Record<string, Record<string, number>>;
  typingPeers: string[];
  receivedFiles: Record<string, number>;
  startHosting: () => void;
  startHostingWithCode: (code: string) => void;
  join: (code: string) => void;
  reconnect: () => void;
  leave: () => void;
  keepAlive: () => void;
  chooseAndSend: (targetPeerId?: string) => void;
  sendSharedFiles: (
    items: readonly { uri: string; name: string; size?: number | null; mime?: string | null }[],
    targetPeerId?: string,
  ) => void;
  sendChat: (text: string) => void;
  sendReaction: (targetId: string, emoji: string) => void;
  sendTyping: (active: boolean) => void;
  requestFiles: () => void;
  acceptOffer: () => void;
  declineOffer: () => void;
  cancelTransfer: (id: string) => void;
  saveReceived: (id: string) => void;
  shareReceived: (id: string) => void;
  shareCode: () => void;
  reportError: (message: string) => void;
  dismissError: () => void;
  dismissNotice: () => void;
}

export function useDrop(
  displayName?: string,
  customServer?: string,
  autoAccept = false,
  avatar?: string | null,
  hapticsEnabled = true,
  peerSig?: string,
  avatarCrop?: AvatarCrop | null,
): UseDropResult {
  const [phase, setPhase] = useState<'home' | 'room'>('home');
  const [role, setRole] = useState<'host' | 'guest'>('host');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [peerName, setPeerName] = useState<string | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [pendingGroupCount, setPendingGroupCount] = useState(0);
  const [idleWarning, setIdleWarning] = useState(false);
  const [incomingOffer, setIncomingOffer] = useState<OfferMessage | null>(null);
  const [pendingOfferCount, setPendingOfferCount] = useState(0);
  const [transfers, setTransfers] = useState<TransferView[]>([]);
  const [messages, setMessages] = useState<SessionChatMessage[]>([]);
  const [reactions, setReactions] = useState<Record<string, Record<string, number>>>({});
  const [typingPeers, setTypingPeers] = useState<string[]>([]);
  const [receivedFiles, setReceivedFiles] = useState<Record<string, number>>({});

  const sessionRef = useRef<LocalDropSession | null>(null);
  const senderRef = useRef<TransferSender | null>(null);
  const activeSendTargetRef = useRef<{ transferId: string; targetPeerId?: string } | null>(null);
  const sendQueueRef = useRef<Array<{ transferId: string; targetPeerId?: string }>>([]);
  const queuedSendKeysRef = useRef<Set<string>>(new Set());
  const outgoingOffersRef = useRef<Map<string, OutgoingOffer>>(new Map());
  const receiverRef = useRef<ActiveReceiver | null>(null);
  const offerQueueRef = useRef<OfferMessage[]>([]);
  const acceptQueueRef = useRef<OfferMessage[]>([]);
  const knownOfferIdsRef = useRef<Set<string>>(new Set());
  const acceptRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastProgressTouchRef = useRef<number>(0);
  const receivedRecordsRef = useRef<Record<string, ReceivedFileRecord[]>>({});
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const avatarCropRef = useRef<AvatarCrop | undefined>(avatarCrop ?? undefined);
  avatarCropRef.current = avatarCrop ?? undefined;
  const peerSigRef = useRef<string | undefined>(peerSig);
  peerSigRef.current = peerSig;
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;
  const autoAcceptRef = useRef(autoAccept);
  autoAcceptRef.current = autoAccept;
  const membersRef = useRef<GroupMember[]>([]);
  membersRef.current = members;
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleWarnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchActivityRef = useRef<() => void>(() => undefined);
  const acceptOfferForRef = useRef<(offer: OfferMessage) => void>(() => undefined);
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingSentRef = useRef<{ active: boolean; at: number }>({ active: false, at: 0 });
  const rosterSeqRef = useRef(0);

  const resolveMembersAvatars = useCallback((rawMembers: GroupMember[], session: LocalDropSession | null) => {
    const filtered = rawMembers
      .filter((m) => m.id !== session?.selfId)
      .map((m) => {
        const diskUri = getKnownAvatarFileUri(m.avatarHash);
        return diskUri ? { ...m, avatar: diskUri } : m;
      });
    const seq = ++rosterSeqRef.current;
    const needsCache = filtered.some((m) => m.avatar && m.avatar.length > 40_000);
    if (!needsCache) {
      membersRef.current = filtered;
      setMembers(filtered);
      return;
    }
    void Promise.all(
      filtered.map(async (m) => {
        if (!m.avatar || m.avatar.length <= 40_000) return m;
        const uri = await cacheRemoteAvatarUri(m.avatar);
        return uri ? { ...m, avatar: uri } : m;
      }),
    ).then((resolved) => {
      if (rosterSeqRef.current === seq && sessionRef.current === session) {
        membersRef.current = resolved;
        setMembers(resolved);
      }
    });
  }, []);

  const clearSendKeysForTransfer = useCallback((transferId: string) => {
    const prefix = `${transferId}:`;
    for (const key of queuedSendKeysRef.current) {
      if (key.startsWith(prefix)) {
        queuedSendKeysRef.current.delete(key);
      }
    }
  }, []);

  const cleanupReceiveRecords = useCallback((transferId: string) => {
    const records = receivedRecordsRef.current[transferId];
    if (records && records.length > 0) {
      cleanupCachedFiles(records);
    }
    delete receivedRecordsRef.current[transferId];
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleWarnTimerRef.current) {
      clearTimeout(idleWarnTimerRef.current);
      idleWarnTimerRef.current = null;
    }
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    setIdleWarning(false);
  }, []);

  const clearAcceptRetryTimer = useCallback(() => {
    if (acceptRetryTimerRef.current) {
      clearInterval(acceptRetryTimerRef.current);
      acceptRetryTimerRef.current = null;
    }
  }, []);

  const cleanupSessionResources = useCallback(() => {
    clearIdleTimer();
    clearAcceptRetryTimer();
    const session = sessionRef.current;
    const sender = senderRef.current;
    const receiver = receiverRef.current;

    sessionRef.current = null;
    senderRef.current = null;
    activeSendTargetRef.current = null;
    sendQueueRef.current = [];
    queuedSendKeysRef.current.clear();
    receiverRef.current = null;
    offerQueueRef.current = [];
    acceptQueueRef.current = [];
    knownOfferIdsRef.current.clear();
    lastProgressTouchRef.current = 0;

    session?.close();
    sender?.cancel();
    receiver?.receiver.dispose();

    outgoingOffersRef.current.forEach((offer) => offer.files.forEach((f) => f.dispose?.()));
    outgoingOffersRef.current.clear();
    membersRef.current = [];

    Object.values(receivedRecordsRef.current).forEach((records) => cleanupCachedFiles(records));
    receivedRecordsRef.current = {};

    typingTimersRef.current.forEach((timer) => clearTimeout(timer));
    typingTimersRef.current.clear();
    lastTypingSentRef.current = { active: false, at: 0 };
  }, [clearAcceptRetryTimer, clearIdleTimer]);

  const patchTransfer = useCallback((id: string, patch: Partial<TransferView>) => {
    setTransfers((current) =>
      current.map((transfer) => (transfer.id === id ? { ...transfer, ...patch } : transfer)),
    );
  }, []);

  const addTransfer = useCallback((transfer: TransferView) => {
    setTransfers((current) => [transfer, ...current]);
  }, []);

  const handleBinary = useCallback((payload: ArrayBuffer) => {
    receiverRef.current?.receiver.handleFrame(payload);
  }, []);

  const drainSendQueue = useCallback(async () => {
    if (senderRef.current) return;
    while (sendQueueRef.current.length > 0) {
      const next = sendQueueRef.current.shift()!;
      const outgoing = outgoingOffersRef.current.get(next.transferId);
      const session = sessionRef.current;
      if (!outgoing || !session) continue;

      const targetPeerId = next.targetPeerId ?? outgoing.targetPeerId;
      session.setFrameTarget(targetPeerId);
      activeSendTargetRef.current = { transferId: next.transferId, targetPeerId };

      const sender = new TransferSender({
        channel: {
          send: (frame) => session.sendFrame(frame, targetPeerId),
          bufferedAmount: () => session.bufferedAmount(),
        },
        files: outgoing.files,
        chunkSize: DEFAULT_CHUNK_SIZE,
        onProgress: (progress) => {
          if (sessionRef.current !== session) return;
          const now = Date.now();
          if (now - lastProgressTouchRef.current >= PROGRESS_TOUCH_THROTTLE_MS) {
            lastProgressTouchRef.current = now;
            touchActivityRef.current();
          }
          patchTransfer(next.transferId, { bytes: progress.totalBytesSent, status: 'active' });
        },
        onDone: () => {
          if (sessionRef.current !== session) return;
          session.sendControl({ t: 'complete', transferId: next.transferId, targetPeerId });
          senderRef.current = null;
          activeSendTargetRef.current = null;
          patchTransfer(next.transferId, { bytes: outgoing.totalBytes, status: 'done' });
          const moreQueued = sendQueueRef.current.some((q) => q.transferId === next.transferId);
          const isSinglePeer = session.peerCount <= 1 && membersRef.current.length <= 1;
          if (!moreQueued && (outgoing.targetPeerId || isSinglePeer)) {
            outgoing.files.forEach((f) => f.dispose?.());
            outgoingOffersRef.current.delete(next.transferId);
            clearSendKeysForTransfer(next.transferId);
          }
          void drainSendQueue();
        },
        onError: (cause) => {
          if (sessionRef.current !== session) return;
          session.sendControl({
            t: 'cancel',
            transferId: next.transferId,
            targetPeerId,
            reason: 'sender failed',
          });
          senderRef.current = null;
          activeSendTargetRef.current = null;
          const moreQueued = sendQueueRef.current.some((q) => q.transferId === next.transferId);
          if (!moreQueued) {
            const isSinglePeer = session.peerCount <= 1 && membersRef.current.length <= 1;
            if (outgoing.targetPeerId || isSinglePeer) {
              outgoing.files.forEach((f) => f.dispose?.());
              outgoingOffersRef.current.delete(next.transferId);
              clearSendKeysForTransfer(next.transferId);
            }
            patchTransfer(next.transferId, {
              status: 'failed',
              error: cause instanceof Error ? cause.message : 'Sending failed.',
            });
          }
          void drainSendQueue();
        },
      });

      senderRef.current = sender;
      patchTransfer(next.transferId, { bytes: 0, status: 'active' });
      try {
        await sender.start();
      } catch (cause) {
        if (sessionRef.current === session && senderRef.current === sender) {
          senderRef.current = null;
          activeSendTargetRef.current = null;
          patchTransfer(next.transferId, {
            status: 'failed',
            error: cause instanceof Error ? cause.message : 'Sending failed.',
          });
          void drainSendQueue();
        }
      }
      return;
    }
  }, [clearSendKeysForTransfer, patchTransfer]);

  const enqueueSender = useCallback(
    (transferId: string, fromPeerId?: string) => {
      const outgoing = outgoingOffersRef.current.get(transferId);
      if (!outgoing) return;
      const targetPeerId = fromPeerId ?? outgoing.targetPeerId;
      const key = `${transferId}:${targetPeerId ?? 'all'}`;
      if (queuedSendKeysRef.current.has(key)) return;
      queuedSendKeysRef.current.add(key);
      sendQueueRef.current.push({ transferId, targetPeerId });
      void drainSendQueue();
    },
    [drainSendQueue],
  );

  const handleControl = useCallback(
    (message: ControlMessage) => {
      switch (message.t) {
        case 'hello':
          setPeerName(message.name);
          break;

        case 'offer':
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          touchActivityRef.current();
          if (knownOfferIdsRef.current.has(message.transferId)) break;
          knownOfferIdsRef.current.add(message.transferId);
          if (autoAcceptRef.current && sessionRef.current?.connected) {
            acceptOfferForRef.current(message);
            break;
          }
          if (hapticsRef.current) Vibration.vibrate([0, 100, 60, 100]);
          offerQueueRef.current = [...offerQueueRef.current, message];
          setIncomingOffer(offerQueueRef.current[0] ?? null);
          setPendingOfferCount(offerQueueRef.current.length);
          break;

        case 'accept':
          touchActivityRef.current();
          enqueueSender(message.transferId, message.fromPeerId);
          break;

        case 'reject': {
          const isSendingThis =
            activeSendTargetRef.current?.transferId === message.transferId ||
            sendQueueRef.current.some((q) => q.transferId === message.transferId);
          const outgoing = outgoingOffersRef.current.get(message.transferId);
          const session = sessionRef.current;
          const isSinglePeer = (session?.peerCount ?? 0) <= 1 && membersRef.current.length <= 1;
          if (!isSendingThis && outgoing && (outgoing.targetPeerId || isSinglePeer)) {
            outgoing.files.forEach((f) => f.dispose?.());
            outgoingOffersRef.current.delete(message.transferId);
            clearSendKeysForTransfer(message.transferId);
            patchTransfer(message.transferId, { status: 'declined' });
          }
          break;
        }

        case 'complete': {
          const active = receiverRef.current;
          if (active && active.transferId === message.transferId) {
            void active.receiver.completeTransfer();
          }
          break;
        }

        case 'cancel':
          sendQueueRef.current = sendQueueRef.current.filter((q) => q.transferId !== message.transferId);
          clearSendKeysForTransfer(message.transferId);
          if (offerQueueRef.current.some((o) => o.transferId === message.transferId)) {
            offerQueueRef.current = offerQueueRef.current.filter((o) => o.transferId !== message.transferId);
            setIncomingOffer(offerQueueRef.current[0] ?? null);
            setPendingOfferCount(offerQueueRef.current.length);
          }
          if (acceptQueueRef.current.some((o) => o.transferId === message.transferId)) {
            acceptQueueRef.current = acceptQueueRef.current.filter((o) => o.transferId !== message.transferId);
          }
          if (outgoingOffersRef.current.has(message.transferId)) {
            const cancelled = outgoingOffersRef.current.get(message.transferId);
            cancelled?.files.forEach((f) => f.dispose?.());
            outgoingOffersRef.current.delete(message.transferId);
            if (activeSendTargetRef.current?.transferId === message.transferId) {
              const activeSender = senderRef.current;
              senderRef.current = null;
              activeSendTargetRef.current = null;
              activeSender?.cancel();
              void drainSendQueue();
            }
          }
          if (receiverRef.current?.transferId === message.transferId) {
            clearAcceptRetryTimer();
            const activeReceiver = receiverRef.current;
            receiverRef.current = null;
            activeReceiver.receiver.dispose(new Error('cancelled by peer'));
            cleanupReceiveRecords(message.transferId);
          }
          patchTransfer(message.transferId, { status: 'cancelled' });
          break;

        case 'progress':
        case 'ping':
          break;

        case 'request-drop':
          touchActivityRef.current();
          if (hapticsRef.current) Vibration.vibrate([0, 100, 60, 100]);
          setNotice(`${message.fromName} requested you to send a file.`);
          break;

        case 'chat': {
          touchActivityRef.current();
          if (hapticsRef.current) Vibration.vibrate(40);
          const session = sessionRef.current;
          const appendMsg = (resolvedAvatar?: string) => {
            if (sessionRef.current !== session) return;
            setMessages((current) => [
              ...current,
              {
                id: message.id,
                sender: 'peer',
                senderName: message.fromName,
                senderAvatar: resolvedAvatar,
                text: message.text,
                ts: message.ts,
              },
            ]);
          };
          if (message.fromAvatar && message.fromAvatar.length > 40_000) {
            void cacheRemoteAvatarUri(message.fromAvatar).then((uri) => appendMsg(uri ?? message.fromAvatar));
          } else {
            appendMsg(message.fromAvatar);
          }
          break;
        }

        case 'roster': {
          resolveMembersAvatars(message.peers, sessionRef.current);
          break;
        }

        case 'typing': {
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          const who = (message.fromName || 'Peer').trim() || 'Peer';
          const existing = typingTimersRef.current.get(who);
          if (existing) {
            clearTimeout(existing);
            typingTimersRef.current.delete(who);
          }
          if (message.active) {
            setTypingPeers((curr) => (curr.includes(who) ? curr : [...curr, who]));
            const timer = setTimeout(() => {
              typingTimersRef.current.delete(who);
              setTypingPeers((curr) => curr.filter((name) => name !== who));
            }, 3500);
            typingTimersRef.current.set(who, timer);
          } else {
            setTypingPeers((curr) => curr.filter((name) => name !== who));
          }
          break;
        }

        case 'react': {
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          setReactions((curr) => {
            const targetMap = curr[message.targetId] ?? {};
            return {
              ...curr,
              [message.targetId]: {
                ...targetMap,
                [message.emoji]: (targetMap[message.emoji] ?? 0) + 1,
              },
            };
          });
          break;
        }
      }
    },
    [clearAcceptRetryTimer, cleanupReceiveRecords, clearSendKeysForTransfer, drainSendQueue, enqueueSender, patchTransfer, resolveMembersAvatars],
  );

  const connect = useCallback(
    (nextRole: 'host' | 'guest', nextCode: string) => {
      cleanupSessionResources();

      setIncomingOffer(null);
      setPendingOfferCount(0);
      setTransfers([]);
      setMessages([]);
      setReactions({});
      setTypingPeers([]);
      setReceivedFiles({});
      setError(null);
      setNotice(null);
      setPeerName(null);
      setPeerCount(0);
      setMembers([]);
      setPendingGroupCount(0);
      setRole(nextRole);
      setCode(nextCode);
      setPhase('room');
      setStatus('signaling');

      const session = new LocalDropSession({
        Peer: PeerImpl,
        role: nextRole,
        code: nextCode,
        peerSig: peerSigRef.current,
        avatarCrop: avatarCropRef.current,
        peerOptions: getPeerOptions(customServer),
        iceServers,
        resourceStore: mobilePeerResourceStore,
        onStatus: (next) => {
          setStatus(next);
          if (next === 'connected') {
            touchActivityRef.current();
            const fallback =
              platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
            const label = displayNameRef.current?.trim() || fallback;
            session.sendControl(
              createHello(label, platform, session.selfId, avatarRef.current ?? undefined, {
                peerSig: peerSigRef.current,
                avatarCrop: avatarCropRef.current,
              }),
            );
            // Re-emit any unaccepted outgoing offers so reconnected peers receive waiting offers.
            outgoingOffersRef.current.forEach((outgoing) => {
              const inFlight =
                activeSendTargetRef.current?.transferId === outgoing.transferId ||
                sendQueueRef.current.some((q) => q.transferId === outgoing.transferId);
              if (inFlight) return;
              session.sendControl({
                t: 'offer',
                v: PROTOCOL_VERSION,
                transferId: outgoing.transferId,
                files: outgoing.files.map((f) => f.meta),
                totalBytes: outgoing.totalBytes,
                chunkSize: outgoing.chunkSize,
                targetPeerId: outgoing.targetPeerId,
                fromAvatar: compactAvatar(avatarRef.current),
              });
            });
          }
        },
        onControl: handleControl,
        onBinary: handleBinary,
        onError: (sessionError) => {
          setError(sessionError.message);
        },
        onGroupRequest: (count) => {
          if (hapticsRef.current) Vibration.vibrate([0, 90, 50, 90]);
          setPendingGroupCount(count);
        },
        onPeersChange: (count) => {
          setPeerCount(count);
        },
        onRosterChange: (nextMembers) => {
          resolveMembersAvatars(nextMembers, session);
        },
      });

      sessionRef.current = session;
      session.start();
      touchActivityRef.current();
    },
    [cleanupSessionResources, customServer, handleBinary, handleControl, resolveMembersAvatars],
  );

  const leave = useCallback(() => {
    cleanupSessionResources();

    setIncomingOffer(null);
    setPendingOfferCount(0);
    setTransfers([]);
    setMessages([]);
    setReactions({});
    setTypingPeers([]);
    setReceivedFiles({});
    setStatus('idle');
    setPeerName(null);
    setPeerCount(0);
    setMembers([]);
    setPendingGroupCount(0);
    setError(null);
    setNotice(null);
    setCode('');
    setPhase('home');
  }, [cleanupSessionResources]);

  const touchActivity = useCallback(() => {
    clearIdleTimer();
    if (!sessionRef.current) return;
    idleWarnTimerRef.current = setTimeout(() => {
      if (!sessionRef.current) return;
      setIdleWarning(true);
    }, IDLE_WARNING_MS);
    idleTimerRef.current = setTimeout(() => {
      if (!sessionRef.current) return;
      leave();
      setNotice('Room closed after 5 minutes of inactivity.');
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, leave]);
  touchActivityRef.current = touchActivity;

  const reconnect = useCallback(() => {
    if (phase !== 'room' || !code) return;
    connect(role, code);
  }, [code, connect, phase, role]);

  const startHosting = useCallback(() => {
    connect('host', generateRoomCode());
  }, [connect]);

  const startHostingWithCode = useCallback(
    (raw: string) => {
      const normalized = normalizeRoomCode(raw);
      if (isValidRoomCode(normalized)) connect('host', normalized);
      else connect('host', generateRoomCode());
    },
    [connect],
  );

  const join = useCallback(
    (raw: string) => {
      const normalized = normalizeRoomCode(raw);
      if (!isValidRoomCode(normalized)) {
        setError('That code should be six letters or numbers.');
        return;
      }
      if (sessionRef.current && code === normalized) {
        return;
      }
      connect('guest', normalized);
    },
    [code, connect],
  );

  const queueOutgoingPicked = useCallback(
    (picked: PickedFile[], targetPeerId?: string) => {
      const session = sessionRef.current;
      if (!session || picked.length === 0) {
        picked.forEach((entry) => entry.outgoing.dispose?.());
        return;
      }

      const transferId = createTransferId();
      const files = picked.map((entry) => entry.outgoing);
      const metas: FileMeta[] = picked.map((entry) => entry.meta);
      const totalBytes = metas.reduce((total, meta) => total + meta.size, 0);

      outgoingOffersRef.current.set(transferId, {
        transferId,
        files,
        totalBytes,
        chunkSize: DEFAULT_CHUNK_SIZE,
        targetPeerId,
      });
      touchActivity();
      if (totalBytes > LARGE_TRANSFER_BYTES) {
        setNotice('Large transfer (>500 MB) — keep both devices awake and on the same network.');
      }
      addTransfer({
        id: transferId,
        direction: 'send',
        files: metas.map((meta) => ({ name: meta.name, size: meta.size })),
        totalBytes,
        bytes: 0,
        status: 'offered',
      });

      session.sendControl({
        t: 'offer',
        v: PROTOCOL_VERSION,
        transferId,
        files: metas,
        totalBytes,
        chunkSize: DEFAULT_CHUNK_SIZE,
        targetPeerId,
        fromAvatar: compactAvatar(avatarRef.current),
      });
    },
    [addTransfer, touchActivity],
  );

  const chooseAndSend = useCallback(
    (targetPeerId?: string) => {
      void (async () => {
        try {
          if (!sessionRef.current) return;
          const picked = await pickFiles(0);
          queueOutgoingPicked(picked, targetPeerId);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Could not open the file picker.');
        }
      })();
    },
    [queueOutgoingPicked],
  );

  const sendSharedFiles = useCallback(
    (
      items: readonly { uri: string; name: string; size?: number | null; mime?: string | null }[],
      targetPeerId?: string,
    ) => {
      if (!sessionRef.current || items.length === 0) return;
      const picked = buildOutgoingFromUris(items, 0);
      queueOutgoingPicked(picked, targetPeerId);
    },
    [queueOutgoingPicked],
  );

  const sendChat = useCallback((rawText: string) => {
    const session = sessionRef.current;
    const text = rawText.trim().slice(0, 4000);
    if (!session || !text) return;
    const id = createTransferId();
    const ts = Date.now();
    const fallback =
      platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
    const label = displayNameRef.current?.trim() || fallback;
    const inlineAvatar = compactAvatar(avatarRef.current);
    session.sendControl({
      t: 'chat',
      id,
      text,
      ts,
      fromName: label,
      fromPeerId: session.selfId,
      fromAvatar: inlineAvatar,
    });
    setMessages((current) => [
      ...current,
      { id, sender: 'me', senderAvatar: avatarRef.current ?? undefined, text, ts },
    ]);
    touchActivity();
  }, [touchActivity]);

  const sendReaction = useCallback(
    (targetId: string, emoji: string) => {
      const session = sessionRef.current;
      if (!session || !targetId || !emoji) return;
      const fallback =
        platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
      const label = displayNameRef.current?.trim() || fallback;
      session.sendControl({ t: 'react', targetId, emoji, fromName: label, fromPeerId: session.selfId });
      setReactions((curr) => {
        const targetMap = curr[targetId] ?? {};
        return {
          ...curr,
          [targetId]: {
            ...targetMap,
            [emoji]: (targetMap[emoji] ?? 0) + 1,
          },
        };
      });
      touchActivity();
    },
    [touchActivity],
  );

  const sendTyping = useCallback((active: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    const now = Date.now();
    const prev = lastTypingSentRef.current;
    if (active && prev.active && now - prev.at < 1500) return;
    if (!active && !prev.active) return;
    lastTypingSentRef.current = { active, at: now };
    const fallback =
      platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
    const label = displayNameRef.current?.trim() || fallback;
    session.sendControl({ t: 'typing', active, fromName: label, fromPeerId: session.selfId });
  }, []);

  const requestFiles = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    const fallback =
      platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
    const label = displayNameRef.current?.trim() || fallback;
    session.sendControl({
      t: 'request-drop',
      fromName: label,
      fromAvatar: compactAvatar(avatarRef.current),
    });
    setNotice('Sent a file request to the other device.');
    touchActivity();
  }, [touchActivity]);

  const startReceivingOfferRef = useRef<(offer: OfferMessage, alreadyAdded?: boolean) => void>(() => undefined);

  const drainAcceptQueue = useCallback(() => {
    if (receiverRef.current) return;
    const next = acceptQueueRef.current.shift();
    if (!next) return;
    startReceivingOfferRef.current(next, true);
  }, []);

  const startReceivingOffer = useCallback((offer: OfferMessage, alreadyAdded = false) => {
    const session = sessionRef.current;
    if (!session) return;

    if (receiverRef.current) {
      if (!acceptQueueRef.current.some((o) => o.transferId === offer.transferId)) {
        acceptQueueRef.current.push(offer);
        if (!alreadyAdded) {
          addTransfer({
            id: offer.transferId,
            direction: 'receive',
            files: offer.files.map((file) => ({ name: file.name, size: file.size })),
            totalBytes: offer.totalBytes,
            bytes: 0,
            status: 'offered',
          });
        }
      }
      return;
    }

    clearAcceptRetryTimer();
    receivedRecordsRef.current[offer.transferId] = [];

    if (offer.totalBytes > LARGE_TRANSFER_BYTES) {
      setNotice('Large transfer (>500 MB) — keep both devices awake and on the same network.');
    }

    let receivedAnyBytes = false;
    const receiver = new TransferReceiver({
      createSink: (meta) =>
        createReceiveSink(meta, (record) => {
          const list = receivedRecordsRef.current[offer.transferId] ?? [];
          list.push(record);
          receivedRecordsRef.current[offer.transferId] = list;
        }),
      onProgress: (progress) => {
        if (sessionRef.current !== session) return;
        if (!receivedAnyBytes && progress.totalBytesReceived > 0) {
          receivedAnyBytes = true;
          clearAcceptRetryTimer();
        }
        const now = Date.now();
        if (now - lastProgressTouchRef.current >= PROGRESS_TOUCH_THROTTLE_MS) {
          lastProgressTouchRef.current = now;
          touchActivityRef.current();
        }
        patchTransfer(offer.transferId, { bytes: progress.totalBytesReceived, status: 'active' });
      },
      onDone: () => {
        if (sessionRef.current !== session) return;
        clearAcceptRetryTimer();
        receiverRef.current = null;
        const count = receivedRecordsRef.current[offer.transferId]?.length ?? 0;
        setReceivedFiles((current) => ({ ...current, [offer.transferId]: count }));
        patchTransfer(offer.transferId, { status: 'done' });
        drainAcceptQueue();
      },
      onIncomplete: (file, received) => {
        if (sessionRef.current !== session) return;
        setError(`"${file.name}" arrived incomplete (${received} of ${file.size} bytes).`);
      },
      onError: (cause) => {
        if (sessionRef.current !== session) return;
        clearAcceptRetryTimer();
        receiverRef.current = null;
        cleanupReceiveRecords(offer.transferId);
        patchTransfer(offer.transferId, {
          status: 'failed',
          error: cause instanceof Error ? cause.message : 'Receiving failed.',
        });
        setError(cause instanceof Error ? cause.message : 'Receiving failed.');
        drainAcceptQueue();
      },
    });

    receiver.setFiles(offer.files, offer.chunkSize);
    receiverRef.current = { transferId: offer.transferId, receiver };

    if (alreadyAdded) {
      patchTransfer(offer.transferId, { bytes: 0, status: 'active' });
    } else {
      addTransfer({
        id: offer.transferId,
        direction: 'receive',
        files: offer.files.map((file) => ({ name: file.name, size: file.size })),
        totalBytes: offer.totalBytes,
        bytes: 0,
        status: 'active',
      });
    }

    session.ensureAlive();
    session.sendControl({
      t: 'accept',
      transferId: offer.transferId,
      targetPeerId: offer.fromPeerId,
    });

    let retries = 0;
    acceptRetryTimerRef.current = setInterval(() => {
      if (
        sessionRef.current !== session ||
        receiverRef.current?.transferId !== offer.transferId ||
        receivedAnyBytes ||
        retries >= ACCEPT_MAX_RETRIES
      ) {
        clearAcceptRetryTimer();
        return;
      }
      retries += 1;
      session.ensureAlive();
      session.sendControl({
        t: 'accept',
        transferId: offer.transferId,
        targetPeerId: offer.fromPeerId,
      });
    }, ACCEPT_RETRY_INTERVAL_MS);
  }, [addTransfer, cleanupReceiveRecords, clearAcceptRetryTimer, drainAcceptQueue, patchTransfer]);
  startReceivingOfferRef.current = startReceivingOffer;
  acceptOfferForRef.current = startReceivingOffer;

  const acceptOffer = useCallback(() => {
    const offer = offerQueueRef.current.shift();
    if (!offer || !sessionRef.current) return;
    setIncomingOffer(offerQueueRef.current[0] ?? null);
    setPendingOfferCount(offerQueueRef.current.length);
    startReceivingOffer(offer);
  }, [startReceivingOffer]);

  const declineOffer = useCallback(() => {
    const offer = offerQueueRef.current.shift();
    const session = sessionRef.current;
    if (!offer || !session) return;
    setIncomingOffer(offerQueueRef.current[0] ?? null);
    setPendingOfferCount(offerQueueRef.current.length);
    session.sendControl({
      t: 'reject',
      transferId: offer.transferId,
      targetPeerId: offer.fromPeerId,
      reason: 'declined',
    });
    patchTransfer(offer.transferId, { status: 'declined' });
  }, [patchTransfer]);

  const cancelTransfer = useCallback(
    (id: string) => {
      sendQueueRef.current = sendQueueRef.current.filter((q) => q.transferId !== id);
      clearSendKeysForTransfer(id);
      if (offerQueueRef.current.some((o) => o.transferId === id)) {
        offerQueueRef.current = offerQueueRef.current.filter((o) => o.transferId !== id);
        setIncomingOffer(offerQueueRef.current[0] ?? null);
        setPendingOfferCount(offerQueueRef.current.length);
      }
      if (acceptQueueRef.current.some((o) => o.transferId === id)) {
        acceptQueueRef.current = acceptQueueRef.current.filter((o) => o.transferId !== id);
      }
      if (outgoingOffersRef.current.has(id)) {
        const cancelled = outgoingOffersRef.current.get(id);
        cancelled?.files.forEach((f) => f.dispose?.());
        outgoingOffersRef.current.delete(id);
        if (activeSendTargetRef.current?.transferId === id) {
          const activeSender = senderRef.current;
          senderRef.current = null;
          activeSendTargetRef.current = null;
          activeSender?.cancel();
          void drainSendQueue();
        }
      }
      if (receiverRef.current?.transferId === id) {
        clearAcceptRetryTimer();
        const activeReceiver = receiverRef.current;
        receiverRef.current = null;
        activeReceiver.receiver.dispose(new Error('cancelled'));
        cleanupReceiveRecords(id);
        drainAcceptQueue();
      }
      sessionRef.current?.sendControl({ t: 'cancel', transferId: id, reason: 'cancelled by user' });
      patchTransfer(id, { status: 'cancelled' });
    },
    [cleanupReceiveRecords, clearAcceptRetryTimer, clearSendKeysForTransfer, drainAcceptQueue, drainSendQueue, patchTransfer],
  );

  const saveReceived = useCallback((id: string) => {
    const records = receivedRecordsRef.current[id] ?? [];
    void saveFilesToDevice(records)
      .then((res) => {
        if (res.canceled) return;
        setNotice(
          res.savedCount === 1
            ? `Saved "${records[0]?.name ?? 'file'}" to your chosen folder.`
            : `Saved ${res.savedCount} files to your chosen folder.`,
        );
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : 'Could not save the received files.');
      });
  }, []);

  const shareReceived = useCallback((id: string) => {
    const records = receivedRecordsRef.current[id] ?? [];
    void shareFiles(records).catch(() => {
      setError('Could not open the share sheet for the received files.');
    });
  }, []);

  const shareCode = useCallback(() => {
    if (!code) return;
    const message = webAppUrl
      ? `Join my LocalDrop: ${roomJoinUrl(webAppUrl, code)}`
      : `Join my LocalDrop drop — code ${formatRoomCode(code)}`;
    void Share.share({ message }).catch(() => undefined);
  }, [code]);

  const respondGroupRequest = useCallback((allow: boolean) => {
    sessionRef.current?.allowGroup(allow);
    setPendingGroupCount(0);
    if (allow) setNotice('Group link enabled — multiple devices can receive & chat here.');
  }, []);

  const reportError = useCallback((message: string) => {
    setError(message);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  useEffect(() => {
    const session = sessionRef.current;
    if (!session || status !== 'connected') return;
    const fallback =
      platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
    const label = displayName?.trim() || fallback;
    session.sendControl(
      createHello(label, platform, session.selfId, avatar ?? undefined, {
        peerSig: peerSigRef.current,
        avatarCrop: avatarCrop ?? undefined,
      }),
    );
  }, [avatar, avatarCrop, displayName, status]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        sessionRef.current?.ensureAlive();
      }
    });
    return () => {
      sub.remove();
      cleanupSessionResources();
    };
  }, [cleanupSessionResources]);

  return useMemo(
    () => ({
      phase,
      role,
      code,
      status,
      error,
      notice,
      peerName,
      peerCount,
      members,
      pendingGroupCount,
      idleWarning,
      respondGroupRequest,
      incomingOffer,
      pendingOfferCount,
      transfers,
      messages,
      reactions,
      typingPeers,
      receivedFiles,
      startHosting,
      startHostingWithCode,
      join,
      reconnect,
      leave,
      keepAlive: touchActivity,
      chooseAndSend,
      sendSharedFiles,
      sendChat,
      sendReaction,
      sendTyping,
      requestFiles,
      acceptOffer,
      declineOffer,
      cancelTransfer,
      saveReceived,
      shareReceived,
      shareCode,
      reportError,
      dismissError,
      dismissNotice,
    }),
    [
      acceptOffer,
      cancelTransfer,
      chooseAndSend,
      code,
      declineOffer,
      dismissError,
      dismissNotice,
      error,
      idleWarning,
      incomingOffer,
      join,
      leave,
      members,
      messages,
      notice,
      peerCount,
      peerName,
      pendingGroupCount,
      pendingOfferCount,
      phase,
      reactions,
      receivedFiles,
      reconnect,
      reportError,
      requestFiles,
      respondGroupRequest,
      role,
      saveReceived,
      sendChat,
      sendReaction,
      sendSharedFiles,
      sendTyping,
      shareCode,
      shareReceived,
      startHosting,
      startHostingWithCode,
      status,
      touchActivity,
      transfers,
      typingPeers,
    ],
  );
}
