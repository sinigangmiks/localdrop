import {
  DEFAULT_CHUNK_SIZE,
  IDLE_TIMEOUT_MS,
  LocalDropSession,
  PROTOCOL_VERSION,
  TransferReceiver,
  TransferSender,
  createHello,
  createTransferId,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  type AvatarCrop,
  type ControlMessage,
  type FileMeta,
  type GroupMember,
  type OfferMessage,
  type OutgoingFile,
  type SessionStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PeerImpl, getPeerOptions, iceServers } from './env';
import { selfPeerSig, webPeerResourceStore } from './known-peers';
import type { Phase, TransferView } from './types';
import {
  createBrowserOutgoingFile,
  createDownloadSink,
  saveFileBlobs,
  shareFileBlobs,
  type SavedFileBlob,
} from './web-files';

interface OutgoingOffer {
  transferId: string;
  files: OutgoingFile[];
  metas: FileMeta[];
  totalBytes: number;
  targetPeerId?: string;
  acceptedCount: number;
}

interface ActiveReceiver {
  transferId: string;
  receiver: TransferReceiver;
}

export interface SessionChatMessage {
  id: string;
  sender: 'me' | 'peer';
  senderId?: string;
  senderName?: string;
  senderAvatar?: string;
  senderAvatarCrop?: AvatarCrop;
  text: string;
  ts: number;
}

export interface LocalDropController {
  phase: Phase;
  role: 'host' | 'guest';
  code: string;
  status: SessionStatus;
  error: string | null;
  peerName: string | null;
  peerCount: number;
  members: GroupMember[];
  pendingGroupCount: number;
  respondGroupRequest: (allow: boolean) => void;
  incomingOffer: OfferMessage | null;
  pendingOfferCount: number;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  reactions: Record<string, Record<string, number>>;
  typingPeers: string[];
  startHosting: () => void;
  startHostingWithCode: (code: string) => void;
  join: (code: string) => void;
  leave: () => void;
  sendFiles: (files: File[], targetPeerId?: string) => void;
  sendChat: (text: string) => void;
  sendReaction: (targetId: string, emoji: string) => void;
  sendTyping: (active: boolean) => void;
  requestFiles: () => void;
  acceptOffer: () => void;
  declineOffer: () => void;
  cancelTransfer: (id: string) => void;
  saveTransfer: (id: string) => void;
  shareTransfer: (id: string) => void;
  hasSavedFiles: (id: string) => boolean;
  dismissError: () => void;
  notice: string | null;
  dismissNotice: () => void;
  idleWarning: boolean;
  keepAlive: () => void;
  reconnect: () => void;
}

const IDLE_WARNING_MS = 4 * 60 * 1000;
const MAX_INLINE_AVATAR_LENGTH = 16_000;
const PROGRESS_TOUCH_THROTTLE_MS = 15_000;
const ACCEPT_RETRY_INTERVAL_MS = 2_500;
const ACCEPT_MAX_RETRIES = 4;

function compactAvatar(avatar?: string): string | undefined {
  return avatar && avatar.length <= MAX_INLINE_AVATAR_LENGTH ? avatar : undefined;
}

export function useLocalDrop(
  displayName?: string,
  customServer?: string,
  autoAccept = false,
  avatarDataUrl?: string,
): LocalDropController {
  const [phase, setPhase] = useState<Phase>('home');
  const [role, setRole] = useState<'host' | 'guest'>('host');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [idleWarning, setIdleWarning] = useState(false);
  const [peerName, setPeerName] = useState<string | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [pendingGroupCount, setPendingGroupCount] = useState(0);
  const [incomingOffer, setIncomingOffer] = useState<OfferMessage | null>(null);
  const [pendingOfferCount, setPendingOfferCount] = useState(0);
  const [transfers, setTransfers] = useState<TransferView[]>([]);
  const [messages, setMessages] = useState<SessionChatMessage[]>([]);
  const [reactions, setReactions] = useState<Record<string, Record<string, number>>>({});
  const [typingPeers, setTypingPeers] = useState<string[]>([]);

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const autoAcceptRef = useRef(autoAccept);
  autoAcceptRef.current = autoAccept;
  const avatarRef = useRef(avatarDataUrl);
  avatarRef.current = avatarDataUrl;
  const idleTimerRef = useRef<number | null>(null);
  const idleWarnTimerRef = useRef<number | null>(null);
  const typingPeersRef = useRef<Map<string, { name: string; timer: number }>>(new Map());
  const lastTypingSentRef = useRef<{ active: boolean; ts: number }>({ active: false, ts: 0 });
  const stopTypingTimerRef = useRef<number | null>(null);

  const clearTypingState = useCallback(() => {
    for (const entry of typingPeersRef.current.values()) {
      window.clearTimeout(entry.timer);
    }
    typingPeersRef.current.clear();
    setTypingPeers([]);
    if (stopTypingTimerRef.current) {
      window.clearTimeout(stopTypingTimerRef.current);
      stopTypingTimerRef.current = null;
    }
    lastTypingSentRef.current = { active: false, ts: 0 };
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleWarnTimerRef.current) {
      window.clearTimeout(idleWarnTimerRef.current);
      idleWarnTimerRef.current = null;
    }
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    setIdleWarning(false);
  }, []);

  const sessionRef = useRef<LocalDropSession | null>(null);
  const senderRef = useRef<TransferSender | null>(null);
  const activeSendTargetRef = useRef<{ transferId: string; targetPeerId?: string } | null>(null);
  const sendQueueRef = useRef<Array<{ transferId: string; targetPeerId?: string }>>([]);
  const queuedSendKeysRef = useRef<Set<string>>(new Set());
  const outgoingOffersRef = useRef<Map<string, OutgoingOffer>>(new Map());
  const receiverRef = useRef<ActiveReceiver | null>(null);
  const offerQueueRef = useRef<OfferMessage[]>([]);
  const acceptQueueRef = useRef<OfferMessage[]>([]);
  const seenOfferIdsRef = useRef<Set<string>>(new Set());
  const acceptRetryTimerRef = useRef<number | null>(null);
  const lastProgressTouchRef = useRef(0);
  const membersRef = useRef<GroupMember[]>([]);
  const autoJoinedRef = useRef(false);
  const savedBlobsRef = useRef<Record<string, SavedFileBlob[]>>({});

  membersRef.current = members;

  const syncOfferQueue = useCallback(() => {
    setIncomingOffer(offerQueueRef.current[0] ?? null);
    setPendingOfferCount(offerQueueRef.current.length);
  }, []);

  const clearAcceptRetry = useCallback(() => {
    if (acceptRetryTimerRef.current) {
      window.clearInterval(acceptRetryTimerRef.current);
      acceptRetryTimerRef.current = null;
    }
  }, []);

  const patchTransfer = useCallback((id: string, patch: Partial<TransferView>) => {
    setTransfers((current) =>
      current.map((transfer) => (transfer.id === id ? { ...transfer, ...patch } : transfer)),
    );
  }, []);

  const addTransfer = useCallback((transfer: TransferView) => {
    setTransfers((current) => [transfer, ...current]);
  }, []);

  const leave = useCallback(() => {
    clearIdleTimer();
    clearAcceptRetry();
    sessionRef.current?.close();
    senderRef.current?.cancel();
    receiverRef.current?.receiver.dispose();

    sessionRef.current = null;
    senderRef.current = null;
    activeSendTargetRef.current = null;
    sendQueueRef.current = [];
    queuedSendKeysRef.current.clear();
    receiverRef.current = null;
    outgoingOffersRef.current.clear();
    offerQueueRef.current = [];
    acceptQueueRef.current = [];
    seenOfferIdsRef.current.clear();
    savedBlobsRef.current = {};

    setIncomingOffer(null);
    setPendingOfferCount(0);
    setTransfers([]);
    setMessages([]);
    setReactions({});
    clearTypingState();
    setStatus('idle');
    setPeerName(null);
    setPeerCount(0);
    setMembers([]);
    setPendingGroupCount(0);
    setError(null);
    setCode('');
    setPhase('home');
  }, [clearAcceptRetry, clearIdleTimer, clearTypingState]);

  const touchActivity = useCallback(() => {
    clearIdleTimer();
    if (!sessionRef.current) return;
    idleWarnTimerRef.current = window.setTimeout(() => {
      if (!sessionRef.current) return;
      setIdleWarning(true);
    }, IDLE_WARNING_MS);
    idleTimerRef.current = window.setTimeout(() => {
      if (!sessionRef.current) return;
      leave();
      setNotice('Room closed after 5 minutes of inactivity.');
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, leave]);

  const touchProgressActivity = useCallback(() => {
    const now = Date.now();
    if (now - lastProgressTouchRef.current >= PROGRESS_TOUCH_THROTTLE_MS) {
      lastProgressTouchRef.current = now;
      touchActivity();
    }
  }, [touchActivity]);

  const startReceivingOfferRef = useRef<(offer: OfferMessage, session: LocalDropSession) => void>(() => {});

  const drainAcceptQueue = useCallback(() => {
    if (receiverRef.current) return;
    const session = sessionRef.current;
    if (!session) return;
    const next = acceptQueueRef.current.shift();
    if (!next) return;
    startReceivingOfferRef.current(next, session);
  }, []);

  const startReceivingOffer = useCallback(
    (offer: OfferMessage, session: LocalDropSession) => {
      if (receiverRef.current) {
        if (!acceptQueueRef.current.some((q) => q.transferId === offer.transferId)) {
          acceptQueueRef.current.push(offer);
          addTransfer({
            id: offer.transferId,
            direction: 'receive',
            files: offer.files.map((file) => ({ name: file.name, size: file.size })),
            totalBytes: offer.totalBytes,
            bytes: 0,
            status: 'offered',
          });
        }
        return;
      }

      clearAcceptRetry();
      let receivedAnyBytes = false;
      let retryCount = 0;

      const receiver = new TransferReceiver({
        createSink: (meta) =>
          createDownloadSink(meta, (saved) => {
            const list = savedBlobsRef.current[offer.transferId] ?? [];
            list.push(saved);
            savedBlobsRef.current[offer.transferId] = list;
          }),
        onProgress: (progress) => {
          if (!receivedAnyBytes) {
            receivedAnyBytes = true;
            clearAcceptRetry();
          }
          touchProgressActivity();
          patchTransfer(offer.transferId, { bytes: progress.totalBytesReceived, status: 'active' });
        },
        onDone: () => {
          clearAcceptRetry();
          receiverRef.current = null;
          patchTransfer(offer.transferId, { bytes: offer.totalBytes, status: 'done' });
          drainAcceptQueue();
        },
        onIncomplete: (file, received) => {
          setError(`"${file.name}" arrived incomplete (${received} of ${file.size} bytes).`);
        },
        onError: (cause) => {
          clearAcceptRetry();
          if (receiverRef.current?.transferId === offer.transferId) {
            receiverRef.current = null;
          }
          const msg = cause instanceof Error ? cause.message : 'Receiving failed.';
          setError(msg);
          patchTransfer(offer.transferId, { status: 'failed', error: msg });
          drainAcceptQueue();
        },
      });

      receiver.setFiles(offer.files, offer.chunkSize);
      receiverRef.current = { transferId: offer.transferId, receiver };
      touchActivity();

      setTransfers((current) => {
        if (current.some((t) => t.id === offer.transferId)) {
          return current.map((t) =>
            t.id === offer.transferId ? { ...t, bytes: 0, status: 'active' } : t,
          );
        }
        return [
          {
            id: offer.transferId,
            direction: 'receive',
            files: offer.files.map((file) => ({ name: file.name, size: file.size })),
            totalBytes: offer.totalBytes,
            bytes: 0,
            status: 'active',
          },
          ...current,
        ];
      });

      session.ensureAlive();
      session.sendControl({
        t: 'accept',
        transferId: offer.transferId,
        targetPeerId: offer.fromPeerId,
      });

      acceptRetryTimerRef.current = window.setInterval(() => {
        if (
          receivedAnyBytes ||
          receiverRef.current?.transferId !== offer.transferId ||
          sessionRef.current !== session ||
          retryCount >= ACCEPT_MAX_RETRIES
        ) {
          clearAcceptRetry();
          return;
        }
        retryCount += 1;
        session.ensureAlive();
        session.sendControl({
          t: 'accept',
          transferId: offer.transferId,
          targetPeerId: offer.fromPeerId,
        });
      }, ACCEPT_RETRY_INTERVAL_MS);
    },
    [addTransfer, clearAcceptRetry, drainAcceptQueue, patchTransfer, touchActivity, touchProgressActivity],
  );
  startReceivingOfferRef.current = startReceivingOffer;

  const handleBinary = useCallback((payload: ArrayBuffer) => {
    receiverRef.current?.receiver.handleFrame(payload);
  }, []);

  const drainSendQueue = useCallback(async () => {
    if (senderRef.current) return;
    while (sendQueueRef.current.length > 0) {
      const next = sendQueueRef.current.shift()!;
      const outgoing = outgoingOffersRef.current.get(next.transferId);
      const session = sessionRef.current;
      const sendKey = `${next.transferId}:${next.targetPeerId ?? 'all'}`;
      if (!outgoing || !session) {
        queuedSendKeysRef.current.delete(sendKey);
        continue;
      }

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
          touchProgressActivity();
          patchTransfer(next.transferId, { bytes: progress.totalBytesSent, status: 'active' });
        },
        onDone: () => {
          session.sendControl({ t: 'complete', transferId: next.transferId, targetPeerId });
          senderRef.current = null;
          activeSendTargetRef.current = null;
          const moreQueued = sendQueueRef.current.some((q) => q.transferId === next.transferId);
          if (
            !moreQueued &&
            (outgoing.targetPeerId || (session.peerCount <= 1 && membersRef.current.length <= 1))
          ) {
            outgoingOffersRef.current.delete(next.transferId);
            for (const key of queuedSendKeysRef.current) {
              if (key.startsWith(`${next.transferId}:`)) {
                queuedSendKeysRef.current.delete(key);
              }
            }
          }
          patchTransfer(next.transferId, { bytes: outgoing.totalBytes, status: 'done' });
          void drainSendQueue();
        },
        onError: (cause) => {
          session.sendControl({
            t: 'cancel',
            transferId: next.transferId,
            targetPeerId,
            reason: 'sender failed',
          });
          queuedSendKeysRef.current.delete(sendKey);
          senderRef.current = null;
          activeSendTargetRef.current = null;
          const moreQueued = sendQueueRef.current.some((q) => q.transferId === next.transferId);
          if (!moreQueued) {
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
        if (senderRef.current === sender) {
          queuedSendKeysRef.current.delete(sendKey);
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
  }, [patchTransfer, touchProgressActivity]);

  const enqueueSender = useCallback(
    (transferId: string, fromPeerId?: string) => {
      const outgoing = outgoingOffersRef.current.get(transferId);
      if (!outgoing) return;
      outgoing.acceptedCount += 1;
      const targetPeerId = fromPeerId ?? outgoing.targetPeerId;
      const key = `${transferId}:${targetPeerId ?? 'all'}`;
      if (queuedSendKeysRef.current.has(key)) return;
      queuedSendKeysRef.current.add(key);
      sendQueueRef.current.push({ transferId, targetPeerId });
      void drainSendQueue();
    },
    [drainSendQueue],
  );

  const resyncPendingOffers = useCallback((session: LocalDropSession) => {
    for (const outgoing of outgoingOffersRef.current.values()) {
      if (outgoing.acceptedCount > 0) continue;
      session.sendControl({
        t: 'offer',
        v: PROTOCOL_VERSION,
        transferId: outgoing.transferId,
        files: outgoing.metas,
        totalBytes: outgoing.totalBytes,
        chunkSize: DEFAULT_CHUNK_SIZE,
        targetPeerId: outgoing.targetPeerId,
        fromAvatar: compactAvatar(avatarRef.current),
      });
    }
  }, []);

  const handleControl = useCallback(
    (message: ControlMessage) => {
      switch (message.t) {
        case 'hello':
          setPeerName(message.name);
          if (sessionRef.current && sessionRef.current.peerCount > 0) {
            resyncPendingOffers(sessionRef.current);
          }
          break;

        case 'offer':
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          if (seenOfferIdsRef.current.has(message.transferId)) break;
          seenOfferIdsRef.current.add(message.transferId);
          touchActivity();
          if (autoAcceptRef.current && sessionRef.current) {
            startReceivingOffer(message, sessionRef.current);
          } else {
            offerQueueRef.current.push(message);
            syncOfferQueue();
          }
          break;

        case 'accept':
          touchActivity();
          enqueueSender(message.transferId, message.fromPeerId);
          break;

        case 'reject': {
          const isSendingThis =
            activeSendTargetRef.current?.transferId === message.transferId ||
            sendQueueRef.current.some((q) => q.transferId === message.transferId);
          const outgoing = outgoingOffersRef.current.get(message.transferId);
          const session = sessionRef.current;
          if (
            !isSendingThis &&
            outgoing &&
            (outgoing.targetPeerId ||
              ((session?.peerCount ?? 0) <= 1 && membersRef.current.length <= 1))
          ) {
            outgoingOffersRef.current.delete(message.transferId);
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
          if (offerQueueRef.current.some((o) => o.transferId === message.transferId)) {
            offerQueueRef.current = offerQueueRef.current.filter(
              (o) => o.transferId !== message.transferId,
            );
            syncOfferQueue();
          }
          acceptQueueRef.current = acceptQueueRef.current.filter(
            (o) => o.transferId !== message.transferId,
          );
          sendQueueRef.current = sendQueueRef.current.filter((q) => q.transferId !== message.transferId);
          for (const key of queuedSendKeysRef.current) {
            if (key.startsWith(`${message.transferId}:`)) {
              queuedSendKeysRef.current.delete(key);
            }
          }
          if (outgoingOffersRef.current.delete(message.transferId)) {
            if (activeSendTargetRef.current?.transferId === message.transferId) {
              senderRef.current?.cancel();
              senderRef.current = null;
              activeSendTargetRef.current = null;
              void drainSendQueue();
            }
          }
          if (receiverRef.current?.transferId === message.transferId) {
            clearAcceptRetry();
            receiverRef.current.receiver.dispose(new Error('cancelled by peer'));
            receiverRef.current = null;
            drainAcceptQueue();
          }
          patchTransfer(message.transferId, { status: 'cancelled' });
          break;

        case 'progress':
        case 'ping':
          break;

        case 'request-drop':
          touchActivity();
          setNotice(`${message.fromName} requested you to send a file.`);
          break;

        case 'chat':
          touchActivity();
          if (message.fromPeerId) {
            const existing = typingPeersRef.current.get(message.fromPeerId);
            if (existing) {
              window.clearTimeout(existing.timer);
              typingPeersRef.current.delete(message.fromPeerId);
              setTypingPeers(Array.from(typingPeersRef.current.values(), (v) => v.name));
            }
          }
          setMessages((current) => [
            ...current,
            {
              id: message.id,
              sender: 'peer',
              senderId: message.fromPeerId,
              senderName: message.fromName,
              senderAvatar: message.fromAvatar,
              senderAvatarCrop: message.fromAvatarCrop,
              text: message.text,
              ts: message.ts,
            },
          ]);
          break;

        case 'typing': {
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          const key = message.fromPeerId ?? message.fromName ?? 'peer';
          const label = message.fromName || 'Peer';
          const prev = typingPeersRef.current.get(key);
          if (prev) window.clearTimeout(prev.timer);
          if (message.active) {
            const timer = window.setTimeout(() => {
              typingPeersRef.current.delete(key);
              setTypingPeers(Array.from(typingPeersRef.current.values(), (v) => v.name));
            }, 4000);
            typingPeersRef.current.set(key, { name: label, timer });
          } else {
            typingPeersRef.current.delete(key);
          }
          setTypingPeers(Array.from(typingPeersRef.current.values(), (v) => v.name));
          break;
        }

        case 'react': {
          if (message.fromPeerId && message.fromPeerId === sessionRef.current?.selfId) break;
          touchActivity();
          setReactions((current) => {
            const bucket = current[message.targetId] ?? {};
            return {
              ...current,
              [message.targetId]: {
                ...bucket,
                [message.emoji]: (bucket[message.emoji] ?? 0) + 1,
              },
            };
          });
          break;
        }

        case 'roster':
          setMembers(message.peers.filter((m) => m.id !== sessionRef.current?.selfId));
          break;
      }
    },
    [
      clearAcceptRetry,
      drainAcceptQueue,
      drainSendQueue,
      enqueueSender,
      patchTransfer,
      resyncPendingOffers,
      startReceivingOffer,
      syncOfferQueue,
      touchActivity,
    ],
  );

  const connect = useCallback(
    (nextRole: 'host' | 'guest', nextCode: string) => {
      sessionRef.current?.close();
      senderRef.current?.cancel();
      receiverRef.current?.receiver.dispose();
      clearAcceptRetry();

      sessionRef.current = null;
      senderRef.current = null;
      activeSendTargetRef.current = null;
      sendQueueRef.current = [];
      queuedSendKeysRef.current.clear();
      receiverRef.current = null;
      outgoingOffersRef.current.clear();
      offerQueueRef.current = [];
      acceptQueueRef.current = [];
      seenOfferIdsRef.current.clear();
      savedBlobsRef.current = {};

      setIncomingOffer(null);
      setPendingOfferCount(0);
      setTransfers([]);
      setMessages([]);
      setReactions({});
      clearTypingState();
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
        peerSig: selfPeerSig,
        peerOptions: getPeerOptions(customServer),
        iceServers,
        resourceStore: webPeerResourceStore,
        onStatus: (next) => {
          setStatus(next);
          if (next === 'connected') {
            const label = displayNameRef.current?.trim() || 'Web browser';
            session.sendControl(createHello(label, 'web', session.selfId, avatarRef.current || undefined));
            resyncPendingOffers(session);
          }
        },
        onControl: handleControl,
        onBinary: handleBinary,
        onError: (sessionError) => {
          setError(sessionError.message);
        },
        onGroupRequest: (count) => {
          setPendingGroupCount(count);
        },
        onPeersChange: (count) => {
          setPeerCount(count);
        },
        onRosterChange: (nextMembers) => {
          setMembers(nextMembers.filter((m) => m.id !== session.selfId));
        },
      });

      sessionRef.current = session;
      session.start();
    },
    [clearAcceptRetry, customServer, clearTypingState, handleBinary, handleControl, resyncPendingOffers],
  );

  const startHosting = useCallback(() => {
    connect('host', generateRoomCode());
  }, [connect]);

  const startHostingWithCode = useCallback(
    (rawCode: string) => {
      const normalized = normalizeRoomCode(rawCode);
      if (isValidRoomCode(normalized)) connect('host', normalized);
      else connect('host', generateRoomCode());
    },
    [connect],
  );

  const sendChat = useCallback((rawText: string) => {
    const session = sessionRef.current;
    const text = rawText.trim().slice(0, 4000);
    if (!session || !text) return;
    const id = createTransferId();
    const ts = Date.now();
    const label = displayNameRef.current?.trim() || 'Web browser';
    const avatar = compactAvatar(avatarRef.current);
    session.sendControl({
      t: 'chat',
      id,
      text,
      ts,
      fromName: label,
      fromPeerId: session.selfId,
      fromAvatar: avatar,
    });
    setMessages((current) => [
      ...current,
      { id, sender: 'me', senderAvatar: avatarRef.current || undefined, text, ts },
    ]);
    touchActivity();
  }, [touchActivity]);

  const sendReaction = useCallback(
    (targetId: string, emoji: string) => {
      const session = sessionRef.current;
      if (!session || !targetId || !emoji) return;
      const label = displayNameRef.current?.trim() || 'Web browser';
      setReactions((current) => {
        const bucket = current[targetId] ?? {};
        return {
          ...current,
          [targetId]: {
            ...bucket,
            [emoji]: (bucket[emoji] ?? 0) + 1,
          },
        };
      });
      session.sendControl({
        t: 'react',
        targetId,
        emoji,
        fromName: label,
        fromPeerId: session.selfId,
      });
      touchActivity();
    },
    [touchActivity],
  );

  const sendTyping = useCallback((active: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    const now = Date.now();
    const label = displayNameRef.current?.trim() || 'Web browser';

    if (active) {
      if (stopTypingTimerRef.current) window.clearTimeout(stopTypingTimerRef.current);
      stopTypingTimerRef.current = window.setTimeout(() => {
        stopTypingTimerRef.current = null;
        if (lastTypingSentRef.current.active && sessionRef.current) {
          lastTypingSentRef.current = { active: false, ts: Date.now() };
          sessionRef.current.sendControl({
            t: 'typing',
            active: false,
            fromName: displayNameRef.current?.trim() || 'Web browser',
            fromPeerId: sessionRef.current.selfId,
          });
        }
      }, 2800);

      if (lastTypingSentRef.current.active && now - lastTypingSentRef.current.ts < 1500) {
        return;
      }
      lastTypingSentRef.current = { active: true, ts: now };
      session.sendControl({ t: 'typing', active: true, fromName: label, fromPeerId: session.selfId });
    } else {
      if (stopTypingTimerRef.current) {
        window.clearTimeout(stopTypingTimerRef.current);
        stopTypingTimerRef.current = null;
      }
      if (!lastTypingSentRef.current.active) return;
      lastTypingSentRef.current = { active: false, ts: now };
      session.sendControl({ t: 'typing', active: false, fromName: label, fromPeerId: session.selfId });
    }
  }, []);

  useEffect(() => {
    const session = sessionRef.current;
    if (!session || status !== 'connected') return;
    const label = displayName?.trim() || 'Web browser';
    session.sendControl(createHello(label, 'web', session.selfId, avatarDataUrl || undefined));
  }, [avatarDataUrl, displayName, status]);

  const requestFiles = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    const label = displayNameRef.current?.trim() || 'Web browser';
    session.sendControl({
      t: 'request-drop',
      fromName: label,
      fromAvatar: compactAvatar(avatarRef.current),
    });
    setNotice('Sent a file request to the other device.');
    touchActivity();
  }, [touchActivity]);

  const join = useCallback(
    (raw: string) => {
      const normalized = normalizeRoomCode(raw);
      if (!isValidRoomCode(normalized)) {
        setError('That code should be six letters or numbers. Check it and try again.');
        return;
      }
      if (sessionRef.current && code === normalized && status !== 'closed' && status !== 'error') {
        return;
      }
      connect('guest', normalized);
    },
    [code, connect, status],
  );

  const sendFiles = useCallback(
    (files: File[], targetPeerId?: string) => {
      const session = sessionRef.current;
      if (!session || files.length === 0) return;

      const transferId = createTransferId();
      const metas: FileMeta[] = [];
      const outgoingFiles: OutgoingFile[] = [];

      files.forEach((file, index) => {
        const meta: FileMeta = {
          id: index,
          name: file.name || `file-${index + 1}`,
          size: file.size,
          mime: file.type || 'application/octet-stream',
        };
        metas.push(meta);
        outgoingFiles.push(createBrowserOutgoingFile(file, meta));
      });

      const totalBytes = metas.reduce((total, meta) => total + meta.size, 0);
      outgoingOffersRef.current.set(transferId, {
        transferId,
        files: outgoingFiles,
        metas,
        totalBytes,
        targetPeerId,
        acceptedCount: 0,
      });
      touchActivity();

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

  const acceptOffer = useCallback(() => {
    const offer = offerQueueRef.current.shift();
    const session = sessionRef.current;
    if (!offer || !session) return;
    syncOfferQueue();
    startReceivingOffer(offer, session);
  }, [startReceivingOffer, syncOfferQueue]);

  const declineOffer = useCallback(() => {
    const offer = offerQueueRef.current.shift();
    const session = sessionRef.current;
    if (!offer || !session) return;
    syncOfferQueue();
    session.sendControl({
      t: 'reject',
      transferId: offer.transferId,
      targetPeerId: offer.fromPeerId,
      reason: 'declined',
    });
    patchTransfer(offer.transferId, { status: 'declined' });
  }, [patchTransfer, syncOfferQueue]);

  const cancelTransfer = useCallback(
    (id: string) => {
      const session = sessionRef.current;
      if (offerQueueRef.current.some((o) => o.transferId === id)) {
        offerQueueRef.current = offerQueueRef.current.filter((o) => o.transferId !== id);
        syncOfferQueue();
      }
      acceptQueueRef.current = acceptQueueRef.current.filter((o) => o.transferId !== id);
      sendQueueRef.current = sendQueueRef.current.filter((q) => q.transferId !== id);
      for (const key of queuedSendKeysRef.current) {
        if (key.startsWith(`${id}:`)) {
          queuedSendKeysRef.current.delete(key);
        }
      }
      if (outgoingOffersRef.current.delete(id)) {
        if (activeSendTargetRef.current?.transferId === id) {
          senderRef.current?.cancel();
          senderRef.current = null;
          activeSendTargetRef.current = null;
          void drainSendQueue();
        }
      }
      if (receiverRef.current?.transferId === id) {
        clearAcceptRetry();
        receiverRef.current.receiver.dispose(new Error('cancelled'));
        receiverRef.current = null;
        drainAcceptQueue();
      }
      session?.sendControl({ t: 'cancel', transferId: id, reason: 'cancelled by user' });
      patchTransfer(id, { status: 'cancelled' });
    },
    [clearAcceptRetry, drainAcceptQueue, drainSendQueue, patchTransfer, syncOfferQueue],
  );

  const saveTransfer = useCallback((id: string) => {
    const files = savedBlobsRef.current[id];
    if (!files || files.length === 0) return;
    void saveFileBlobs(files);
  }, []);

  const shareTransfer = useCallback((id: string) => {
    const files = savedBlobsRef.current[id];
    if (!files || files.length === 0) return;
    void shareFileBlobs(files).then((shared) => {
      if (!shared) setNotice('Sharing files directly is not supported by this browser — use Save file.');
    });
  }, []);

  const hasSavedFiles = useCallback(
    (id: string) => (savedBlobsRef.current[id]?.length ?? 0) > 0,
    [],
  );

  const respondGroupRequest = useCallback((allow: boolean) => {
    sessionRef.current?.allowGroup(allow);
    setPendingGroupCount(0);
    if (allow) setNotice('Group link enabled — multiple devices can receive & chat here.');
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const reconnect = useCallback(() => {
    if (!code) return;
    connect(role, code);
  }, [code, connect, role]);

  // Deep link: /?room=abc123 joins immediately, so a shared link is one tap.
  useEffect(() => {
    if (autoJoinedRef.current) return;
    const room = new URLSearchParams(window.location.search).get('room');
    if (!room) return;
    autoJoinedRef.current = true;
    const normalized = normalizeRoomCode(room);
    if (isValidRoomCode(normalized)) {
      connect('guest', normalized);
    }
  }, [connect]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        sessionRef.current?.ensureAlive();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearIdleTimer();
      clearAcceptRetry();
      clearTypingState();
      senderRef.current?.cancel();
      receiverRef.current?.receiver.dispose();
      sessionRef.current?.close();
      savedBlobsRef.current = {};
    };
  }, [clearAcceptRetry, clearIdleTimer, clearTypingState]);

  return {
    phase,
    role,
    code,
    status,
    error,
    peerName,
    peerCount,
    members,
    pendingGroupCount,
    respondGroupRequest,
    incomingOffer,
    pendingOfferCount,
    transfers,
    messages,
    reactions,
    typingPeers,
    startHosting,
    startHostingWithCode,
    join,
    leave,
    sendFiles,
    sendChat,
    sendReaction,
    sendTyping,
    requestFiles,
    acceptOffer,
    declineOffer,
    cancelTransfer,
    saveTransfer,
    shareTransfer,
    hasSavedFiles,
    dismissError,
    notice,
    dismissNotice,
    idleWarning,
    keepAlive: touchActivity,
    reconnect,
  };
}
