import { formatBytes, type GroupMember, type SessionStatus } from '@localdrop/core';
import { useEffect, useRef, useState } from 'react';
import { avatarCropStyle, resolveAvatarSrc } from '../lib/avatar-cache';
import type { TransferView } from '../lib/types';
import type { SessionChatMessage } from '../lib/use-local-drop';
import { CodePanel } from './CodePanel';
import { DropZone } from './DropZone';
import { UploadIcon } from './Icons';
import { StepIndicator } from './StepIndicator';
import { TempChat } from './TempChat';
import { TransferList } from './TransferList';

interface RoomProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  peerCount: number;
  members: GroupMember[];
  selfName?: string;
  selfAvatar?: string;
  transfers: TransferView[];
  messages: SessionChatMessage[];
  reactions: Record<string, Record<string, number>>;
  typingPeers: string[];
  connected: boolean;
  autoCopyCode: boolean;
  onSendFiles: (files: File[], targetPeerId?: string) => void;
  onSendChat: (text: string) => void;
  onReact: (targetId: string, emoji: string) => void;
  onTyping: (active: boolean) => void;
  onRequestFiles: () => void;
  onCancel: (id: string) => void;
  onSave: (id: string) => void;
  onShare: (id: string) => void;
  canSave: (id: string) => boolean;
  onLeave: () => void;
  idleWarning: boolean;
  onKeepAlive: () => void;
  onReconnect: () => void;
}

export function Room({
  code,
  role,
  status,
  peerName,
  peerCount,
  members,
  selfName,
  selfAvatar,
  transfers,
  messages,
  reactions,
  typingPeers,
  connected,
  autoCopyCode,
  onSendFiles,
  onSendChat,
  onReact,
  onTyping,
  onRequestFiles,
  onCancel,
  onSave,
  onShare,
  canSave,
  onLeave,
  idleWarning,
  onKeepAlive,
  onReconnect,
}: RoomProps) {
  const [windowDragging, setWindowDragging] = useState(false);
  const [targetPeerId, setTargetPeerId] = useState<string>('all');
  const [pastedText, setPastedText] = useState<{ text: string; seq: number } | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const prevDoneFilesRef = useRef(0);

  const hasPendingTransfer = transfers.some((t) => t.status === 'active' || t.status === 'offered');
  const doneTransfers = transfers.filter((t) => t.status === 'done');
  const doneFileCount = doneTransfers.reduce((sum, t) => sum + t.files.length, 0);
  const doneBytes = doneTransfers.reduce((sum, t) => sum + t.totalBytes, 0);

  useEffect(() => {
    if (doneFileCount > prevDoneFilesRef.current) {
      setCelebrate(true);
      const timer = window.setTimeout(() => setCelebrate(false), 1200);
      prevDoneFilesRef.current = doneFileCount;
      return () => window.clearTimeout(timer);
    }
    prevDoneFilesRef.current = doneFileCount;
  }, [doneFileCount]);

  useEffect(() => {
    if (!hasPendingTransfer && confirmLeaveOpen) {
      setConfirmLeaveOpen(false);
    }
  }, [confirmLeaveOpen, hasPendingTransfer]);

  useEffect(() => {
    if (!confirmLeaveOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmLeaveOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmLeaveOpen]);

  useEffect(() => {
    if (!connected) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length > 0) {
        event.preventDefault();
        onSendFiles(files, targetPeerId === 'all' ? undefined : targetPeerId);
        return;
      }
      const active = document.activeElement;
      const isEditing =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (isEditing) return;
      const text = event.clipboardData?.getData('text')?.trim();
      if (text) {
        event.preventDefault();
        setPastedText({ text, seq: Date.now() });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [connected, onSendFiles, targetPeerId]);

  useEffect(() => {
    if (targetPeerId !== 'all' && !members.some((m) => m.id === targetPeerId)) {
      setTargetPeerId('all');
    }
  }, [members, targetPeerId]);

  const sendWithTarget = (files: File[]) => {
    onSendFiles(files, targetPeerId === 'all' ? undefined : targetPeerId);
  };

  useEffect(() => {
    if (!connected) {
      setWindowDragging(false);
      return;
    }

    let depth = 0;
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      depth += 1;
      setWindowDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
    };
    const onDragLeave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setWindowDragging(false);
    };
    const resetDrag = () => {
      depth = 0;
      setWindowDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      resetDrag();
      if (!event.dataTransfer?.files?.length) return;
      event.preventDefault();
      onSendFiles(Array.from(event.dataTransfer.files), targetPeerId === 'all' ? undefined : targetPeerId);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('blur', resetDrag);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('blur', resetDrag);
    };
  }, [connected, onSendFiles, targetPeerId]);

function formatPlatform(platform?: string): string {
  if (!platform || platform === 'unknown') return 'Device';
  if (platform === 'ios') return 'iOS';
  return platform.charAt(0).toUpperCase() + platform.slice(1);
}

  const hint = connected
    ? 'or click to browse — any file type, any size'
    : status === 'reconnecting'
      ? 'Reconnecting to the session…'
      : 'Waiting for the other device to join this code';

  return (
    <div className="room fade-in">
      <StepIndicator status={status} transfers={transfers} />

      {idleWarning && (
        <div className="banner fade-in" role="alert">
          <span>This room will close in under 1 minute due to inactivity.</span>
          <button type="button" className="btn primary btn-sm" onClick={onKeepAlive}>
            Keep open
          </button>
        </div>
      )}

      {!connected && (
        <div className="info-banner fade-in">
          <span className={`dot ${status === 'closed' || status === 'error' ? 'dot-bad' : 'dot-wait'}`} aria-hidden />
          <span style={{ flex: 1 }}>
            {status === 'closed' || status === 'error'
              ? 'Connection lost. Reconnect to resume pairing in this room.'
              : role === 'host'
                ? 'Share the 6-character code or QR below with your other device. The connection opens automatically.'
                : 'Connecting to the host device. Keep this tab open until pairing completes.'}
          </span>
          {(status === 'closed' || status === 'error') && (
            <button type="button" className="btn primary btn-sm" onClick={onReconnect}>
              Reconnect
            </button>
          )}
        </div>
      )}

      <div className="room-grid">
        <div className="room-col-main">
          <div className="card send-card">
            <div className="card-head row-head">
              <div>
                <span className="eyebrow">Transfer</span>
                <h2>{connected ? 'Send files' : 'Standing by'}</h2>
              </div>
              <div className="row-head-actions">
                {doneFileCount > 0 && (
                  <span className={`session-stats-badge ${celebrate ? 'is-celebrating' : ''}`}>
                    {doneFileCount} {doneFileCount === 1 ? 'file' : 'files'} · {formatBytes(doneBytes)} transferred
                  </span>
                )}
                {connected && (
                  <button type="button" className="btn ghost btn-sm" onClick={onRequestFiles}>
                    Request files
                  </button>
                )}
              </div>
            </div>

            {connected && members.length > 1 && (
              <div className="recipient-row" role="group" aria-label="Choose recipient">
                <span className="recipient-label">Send to:</span>
                <button
                  type="button"
                  className={`seg-btn ${targetPeerId === 'all' ? 'is-selected' : ''}`}
                  onClick={() => setTargetPeerId('all')}
                >
                  Everyone ({members.length})
                </button>
                {members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`seg-btn ${targetPeerId === m.id ? 'is-selected' : ''}`}
                    onClick={() => setTargetPeerId(m.id)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}

            <DropZone onFiles={sendWithTarget} disabled={!connected} hint={hint} />

            <div className="list-head">
              <span className="eyebrow">Activity</span>
            </div>
            <TransferList
              transfers={transfers}
              onCancel={onCancel}
              onSave={onSave}
              onShare={onShare}
              canSave={canSave}
              reactions={reactions}
              onReact={onReact}
            />
          </div>
        </div>

        <div className="room-col-side">
          <div className="card pair-card">
            <CodePanel
              code={code}
              connected={connected}
              peerName={peerName}
              peerCount={peerCount}
              role={role}
              autoCopy={autoCopyCode}
            />

            <div className="room-participants" aria-label="In this room">
              <div className="room-participants-head">
                <span className="eyebrow">In this room</span>
                <span className="room-participants-count">{members.length + 1}</span>
              </div>
              <ul className="participant-list">
                <li className="participant-chip">
                  {selfAvatar ? (
                    <img src={resolveAvatarSrc(selfAvatar)} alt="" className="participant-avatar" />
                  ) : (
                    <span className="participant-avatar-fallback" aria-hidden>
                      {(selfName || 'Y').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="participant-name">{selfName || 'You'}</span>
                  <span className="participant-badge">Web</span>
                  {role === 'host' && <span className="participant-badge is-host">Host</span>}
                </li>
                {members.map((m, index) => (
                  <li key={m.id} className="participant-chip">
                    {m.avatar ? (
                      <img
                        src={resolveAvatarSrc(m.avatar)}
                        alt=""
                        className="participant-avatar"
                        style={avatarCropStyle(m.avatarCrop)}
                      />
                    ) : (
                      <span className="participant-avatar-fallback" aria-hidden>
                        {m.name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="participant-name">{m.name}</span>
                    <span className="participant-badge">{formatPlatform(m.platform)}</span>
                    {role === 'guest' && index === 0 && (
                      <span className="participant-badge is-host">Host</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <TempChat
            messages={messages}
            peerName={peerName}
            selfAvatar={selfAvatar}
            members={members}
            connected={connected}
            onSend={onSendChat}
            reactions={reactions}
            onReact={onReact}
            typingPeers={typingPeers}
            onTyping={onTyping}
            pastedText={pastedText}
          />
        </div>
      </div>

      <div className="room-footer">
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            if (hasPendingTransfer) setConfirmLeaveOpen(true);
            else onLeave();
          }}
        >
          Leave this drop
        </button>
      </div>

      {confirmLeaveOpen && (
        <div
          className="overlay fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-confirm-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmLeaveOpen(false);
          }}
        >
          <div className="sheet">
            <span className="eyebrow">Transfer in progress</span>
            <h2 id="leave-confirm-title">Leave this room?</h2>
            <p className="sheet-note" style={{ marginTop: 10 }}>
              You have an active or pending file transfer. Leaving now will cancel it.
            </p>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  onLeave();
                }}
              >
                Leave room
              </button>
              <button type="button" className="btn ghost" onClick={() => setConfirmLeaveOpen(false)}>
                Stay
              </button>
            </div>
          </div>
        </div>
      )}

      {windowDragging && (
        <div className="drag-overlay fade-in" aria-hidden>
          <div className="drag-overlay-card">
            <div className="drag-overlay-icon">
              <UploadIcon size={28} />
            </div>
            <h3>Drop files anywhere to send</h3>
            <p>
              {members.length > 1
                ? targetPeerId === 'all'
                  ? `Sending to everyone (${members.length} devices)`
                  : `Sending to ${members.find((m) => m.id === targetPeerId)?.name ?? 'selected device'}`
                : `Sending directly to ${peerName ?? 'your connected device'}`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
