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
  type ControlMessage,
  type FileMeta,
  type GroupMember,
  type OfferMessage,
  type OutgoingFile,
  type SessionStatus,
} from '@localdrop/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Share, Vibration } from 'react-native';
import { getPeerOptions, iceServers, platform, webAppUrl } from '../lib/env';
import {
  buildOutgoingFromUris,
  cleanupCachedFiles,
  createReceiveSink,
  pickFiles,
  saveFilesToDevice,
  shareFiles,
  type PickedFile,
  type ReceivedFileRecord,
} from '../lib/files';
import { PeerImpl } from '../lib/peer';
import type { TransferView } from '../lib/types';

interface OutgoingOffer {
  transferId: string;
  files: OutgoingFile[];
  totalBytes: number;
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
  senderPeerId?: string;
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
  respondGroupRequest: (allow: boolean) => void;
  incomingOffer: OfferMessage | null;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  receivedFiles: Record<string, number>;
  startHosting: () => void;
  startHostingWithCode: (code: string) => void;
  join: (code: string) => void;
  leave: (destroyRoom?: boolean) => void;
  chooseAndSend: (targetPeerId?: string) => void;
  sendSharedFiles: (
    items: readonly { uri: string; name: string; size?: number | null; mime?: string | null }[],
    targetPeerId?: string,
  ) => void;
  sendChat: (text: string) => void;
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

export function useDrop(displayName?: string, customServer?: string, avatar?: string): UseDropResult {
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
  const [incomingOffer, setIncomingOffer] = useState<OfferMessage | null>(null);
  const [transfers, setTransfers] = useState<TransferView[]>([]);
  const [messages, setMessages] = useState<SessionChatMessage[]>([]);
  const [receivedFiles, setReceivedFiles] = useState<Record<string, number>>({});

  const sessionRef = useRef<LocalDropSession | null>(null);
  const senderRef = useRef<TransferSender | null>(null);
  const activeSendTargetRef = useRef<{ transferId: string; targetPeerId?: string } | null>(null);
  const sendQueueRef = useRef<Array<{ transferId: string; targetPeerId?: string }>>([]);
  const queuedSendKeysRef = useRef<Set<string>>(new Set());
  const outgoingOffersRef = useRef<Map<string, OutgoingOffer>>(new Map());
  const receiverRef = useRef<ActiveReceiver | null>(null);
  const incomingRef = useRef<OfferMessage | null>(null);
  const receivedRecordsRef = useRef<Record<string, ReceivedFileRecord[]>>({});
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchActivityRef = useRef<() => void>(() => undefined);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const cleanupSessionResources = useCallback((destroyRoom = false) => {
    clearIdleTimer();
    sessionRef.current?.close(destroyRoom);
    senderRef.current?.cancel();
    receiverRef.current?.receiver.dispose();

    sessionRef.current = null;
    senderRef.current = null;
    activeSendTargetRef.current = null;
    sendQueueRef.current = [];
    queuedSendKeysRef.current.clear();
    receiverRef.current = null;
    outgoingOffersRef.current.forEach((offer) => offer.files.forEach((f) => f.dispose?.()));
    outgoingOffersRef.current.clear();
    incomingRef.current = null;

    Object.values(receivedRecordsRef.current).forEach((records) => cleanupCachedFiles(records));
    receivedRecordsRef.current = {};
  }, []);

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
          patchTransfer(next.transferId, { bytes: progress.totalBytesSent, status: 'active' });
        },
        onDone: () => {
          session.sendControl({ t: 'complete', transferId: next.transferId, targetPeerId });
          senderRef.current = null;
          activeSendTargetRef.current = null;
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
      await sender.start();
      return;
    }
  }, [patchTransfer]);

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
          if (incomingRef.current && sessionRef.current) {
            sessionRef.current.sendControl({
              t: 'reject',
              transferId: incomingRef.current.transferId,
              targetPeerId: incomingRef.current.fromPeerId,
              reason: 'superseded',
            });
          }
          Vibration.vibrate([0, 100, 60, 100]);
          incomingRef.current = message;
          setIncomingOffer(message);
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
          if (!isSendingThis && outgoing && (outgoing.targetPeerId || members.length <= 1)) {
            outgoing.files.forEach((f) => f.dispose?.());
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
          sendQueueRef.current = sendQueueRef.current.filter((q) => q.transferId !== message.transferId);
          if (outgoingOffersRef.current.has(message.transferId)) {
            const cancelled = outgoingOffersRef.current.get(message.transferId);
            cancelled?.files.forEach((f) => f.dispose?.());
            outgoingOffersRef.current.delete(message.transferId);
            if (activeSendTargetRef.current?.transferId === message.transferId) {
              senderRef.current?.cancel();
              senderRef.current = null;
              activeSendTargetRef.current = null;
              void drainSendQueue();
            }
          }
          if (receiverRef.current?.transferId === message.transferId) {
            receiverRef.current.receiver.dispose(new Error('cancelled by peer'));
            receiverRef.current = null;
          }
          patchTransfer(message.transferId, { status: 'cancelled' });
          break;

        case 'progress':
        case 'ping':
          break;

        case 'request-drop':
          touchActivityRef.current();
          Vibration.vibrate([0, 100, 60, 100]);
          setNotice(`${message.fromName} requested you to send a file.`);
          break;

        case 'chat':
          touchActivityRef.current();
          Vibration.vibrate(40);
          setMessages((current) => [
            ...current,
            {
              id: message.id,
              sender: 'peer',
              senderName: message.fromName,
              senderAvatar: message.fromAvatar,
              senderPeerId: message.fromPeerId,
              text: message.text,
              ts: message.ts,
            },
          ]);
          break;

        case 'roster':
          setMembers(message.peers.filter((m) => m.id !== sessionRef.current?.selfId));
          break;
      }
    },
    [drainSendQueue, enqueueSender, members.length, patchTransfer],
  );

  const connect = useCallback(
    (nextRole: 'host' | 'guest', nextCode: string) => {
      cleanupSessionResources();

      setIncomingOffer(null);
      setTransfers([]);
      setMessages([]);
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
        peerOptions: getPeerOptions(customServer),
        iceServers,
        onStatus: (next) => {
          setStatus(next);
          if (next === 'connected') {
            setError(null);
            touchActivityRef.current();
            const fallback =
              platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
            const label = displayNameRef.current?.trim() || fallback;
            session.sendControl(createHello(label, platform, session.selfId, avatarRef.current));
          }
        },
        onControl: handleControl,
        onBinary: handleBinary,
        onError: (sessionError) => {
          setError(sessionError.message);
        },
        onGroupRequest: (count) => {
          Vibration.vibrate([0, 90, 50, 90]);
          setPendingGroupCount(count);
        },
        onPeersChange: (count) => {
          setPeerCount(count);
        },
        onRosterChange: (nextMembers) => {
          setMembers(nextMembers.filter((m) => m.id !== session.selfId));
        },
        onRoleChange: (nextRole) => {
          setRole(nextRole);
          if (nextRole === 'host') {
            setNotice('Host left — you are now the room host.');
          }
        },
        onRoomClosed: () => {
          clearIdleTimer();
          senderRef.current?.cancel();
          receiverRef.current?.receiver.dispose();
          sessionRef.current = null;
          senderRef.current = null;
          activeSendTargetRef.current = null;
          sendQueueRef.current = [];
          queuedSendKeysRef.current.clear();
          receiverRef.current = null;
          outgoingOffersRef.current.forEach((offer) => offer.files.forEach((f) => f.dispose?.()));
          outgoingOffersRef.current.clear();
          incomingRef.current = null;
          Object.values(receivedRecordsRef.current).forEach((records) => cleanupCachedFiles(records));
          receivedRecordsRef.current = {};
          setIncomingOffer(null);
          setTransfers([]);
          setMessages([]);
          setReceivedFiles({});
          setStatus('idle');
          setPeerName(null);
          setPeerCount(0);
          setMembers([]);
          setPendingGroupCount(0);
          setError(null);
          setCode('');
          setPhase('home');
          setNotice('The host ended the room.');
        },
      });

      sessionRef.current = session;
      session.start();
      touchActivityRef.current();
    },
    [cleanupSessionResources, clearIdleTimer, customServer, handleBinary, handleControl],
  );

  const leave = useCallback((destroyRoom = false) => {
    cleanupSessionResources(destroyRoom);

    setIncomingOffer(null);
    setTransfers([]);
    setMessages([]);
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
    idleTimerRef.current = setTimeout(() => {
      if (!sessionRef.current) return;
      leave();
      setNotice('Room closed after 5 minutes of inactivity.');
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, leave]);
  touchActivityRef.current = touchActivity;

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
      if (!session || picked.length === 0) return;

      const transferId = createTransferId();
      const files = picked.map((entry) => entry.outgoing);
      const metas: FileMeta[] = picked.map((entry) => entry.meta);
      const totalBytes = metas.reduce((total, meta) => total + meta.size, 0);

      outgoingOffersRef.current.set(transferId, { transferId, files, totalBytes, targetPeerId });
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
    session.sendControl({
      t: 'chat',
      id,
      text,
      ts,
      fromName: label,
      fromPeerId: session.selfId,
      fromAvatar: avatarRef.current,
    });
    setMessages((current) => [...current, { id, sender: 'me', text, ts }]);
    touchActivity();
  }, [touchActivity]);

  const requestFiles = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    const fallback =
      platform === 'ios' ? 'iPhone' : platform === 'android' ? 'Android phone' : 'Mobile device';
    const label = displayNameRef.current?.trim() || fallback;
    session.sendControl({ t: 'request-drop', fromName: label });
    setNotice('Sent a file request to the other device.');
    touchActivity();
  }, [touchActivity]);

  const acceptOffer = useCallback(() => {
    const offer = incomingRef.current;
    const session = sessionRef.current;
    if (!offer || !session) return;
    incomingRef.current = null;
    setIncomingOffer(null);

    receiverRef.current?.receiver.dispose(new Error('superseded'));
    receiverRef.current = null;
    receivedRecordsRef.current[offer.transferId] = [];

    const receiver = new TransferReceiver({
      createSink: (meta) =>
        createReceiveSink(meta, (record) => {
          const list = receivedRecordsRef.current[offer.transferId] ?? [];
          list.push(record);
          receivedRecordsRef.current[offer.transferId] = list;
        }),
      onProgress: (progress) => {
        patchTransfer(offer.transferId, { bytes: progress.totalBytesReceived, status: 'active' });
      },
      onDone: () => {
        receiverRef.current = null;
        const count = receivedRecordsRef.current[offer.transferId]?.length ?? 0;
        setReceivedFiles((current) => ({ ...current, [offer.transferId]: count }));
        patchTransfer(offer.transferId, { status: 'done' });
      },
      onIncomplete: (file, received) => {
        setError(`"${file.name}" arrived incomplete (${received} of ${file.size} bytes).`);
      },
      onError: (cause) => {
        setError(cause instanceof Error ? cause.message : 'Receiving failed.');
      },
    });

    receiver.setFiles(offer.files, offer.chunkSize);
    receiverRef.current = { transferId: offer.transferId, receiver };

    addTransfer({
      id: offer.transferId,
      direction: 'receive',
      files: offer.files.map((file) => ({ name: file.name, size: file.size })),
      totalBytes: offer.totalBytes,
      bytes: 0,
      status: 'active',
    });

    session.sendControl({
      t: 'accept',
      transferId: offer.transferId,
      targetPeerId: offer.fromPeerId,
    });
  }, [addTransfer, patchTransfer]);

  const declineOffer = useCallback(() => {
    const offer = incomingRef.current;
    const session = sessionRef.current;
    if (!offer || !session) return;
    incomingRef.current = null;
    setIncomingOffer(null);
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
      if (outgoingOffersRef.current.has(id)) {
        const cancelled = outgoingOffersRef.current.get(id);
        cancelled?.files.forEach((f) => f.dispose?.());
        outgoingOffersRef.current.delete(id);
        if (activeSendTargetRef.current?.transferId === id) {
          senderRef.current?.cancel();
          senderRef.current = null;
          activeSendTargetRef.current = null;
          void drainSendQueue();
        }
      }
      if (receiverRef.current?.transferId === id) {
        receiverRef.current.receiver.dispose(new Error('cancelled'));
        receiverRef.current = null;
      }
      sessionRef.current?.sendControl({ t: 'cancel', transferId: id, reason: 'cancelled by user' });
      patchTransfer(id, { status: 'cancelled' });
    },
    [drainSendQueue, patchTransfer],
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

  return {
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
    respondGroupRequest,
    incomingOffer,
    transfers,
    messages,
    receivedFiles,
    startHosting,
    startHostingWithCode,
    join,
    leave,
    chooseAndSend,
    sendSharedFiles,
    sendChat,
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
  };
}
