import type { GroupMember, SessionStatus } from '@localdrop/core';
import { useEffect, useState } from 'react';
import type { TransferView } from '../lib/types';
import type { SessionChatMessage } from '../lib/use-local-drop';
import { CodePanel } from './CodePanel';
import { DropZone } from './DropZone';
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
  transfers: TransferView[];
  messages: SessionChatMessage[];
  connected: boolean;
  autoCopyCode: boolean;
  onSendFiles: (files: File[], targetPeerId?: string) => void;
  onSendChat: (text: string) => void;
  onRequestFiles: () => void;
  onCancel: (id: string) => void;
  onSave: (id: string) => void;
  onShare: (id: string) => void;
  canSave: (id: string) => boolean;
  onLeave: () => void;
}

export function Room({
  code,
  role,
  status,
  peerName,
  peerCount,
  members,
  transfers,
  messages,
  connected,
  autoCopyCode,
  onSendFiles,
  onSendChat,
  onRequestFiles,
  onCancel,
  onSave,
  onShare,
  canSave,
  onLeave,
}: RoomProps) {
  const [windowDragging, setWindowDragging] = useState(false);
  const [targetPeerId, setTargetPeerId] = useState<string>('all');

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

  const hint = connected
    ? 'or click to browse — any file type, any size'
    : status === 'reconnecting'
      ? 'Reconnecting to the session…'
      : 'Waiting for the other device to join this code';

  return (
    <div className="room fade-in">
      <StepIndicator status={status} transfers={transfers} />

      {!connected && (
        <div className="info-banner fade-in">
          <span className="dot dot-wait" aria-hidden />
          <span>
            {role === 'host'
              ? 'Share the 6-character code or QR below with your other device. The connection opens automatically.'
              : 'Connecting to the host device. Keep this tab open until pairing completes.'}
          </span>
        </div>
      )}

      <div className="room-grid">
        <div className="card pair-card">
          <CodePanel
            code={code}
            connected={connected}
            peerName={peerName}
            peerCount={peerCount}
            role={role}
            autoCopy={autoCopyCode}
          />
        </div>

        <div className="card send-card">
          <div className="card-head row-head">
            <div>
              <span className="eyebrow">Transfer</span>
              <h2>{connected ? 'Send files' : 'Standing by'}</h2>
            </div>
            {connected && (
              <button type="button" className="btn ghost btn-sm" onClick={onRequestFiles}>
                Request files
              </button>
            )}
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
          />
        </div>
      </div>

      <TempChat
        messages={messages}
        peerName={peerName}
        connected={connected}
        onSend={onSendChat}
      />

      <div className="room-footer">
        <button type="button" className="btn ghost" onClick={onLeave}>
          Leave this drop
        </button>
      </div>

      {windowDragging && (
        <div className="drag-overlay fade-in" aria-hidden>
          <div className="drag-overlay-card">
            <div className="drag-overlay-icon">↑</div>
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
