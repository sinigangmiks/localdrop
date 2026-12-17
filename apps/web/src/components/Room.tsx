import type { SessionStatus } from '@localdrop/core';
import type { TransferView } from '../lib/types';
import { CodePanel } from './CodePanel';
import { DropZone } from './DropZone';
import { StepIndicator } from './StepIndicator';
import { TransferList } from './TransferList';

interface RoomProps {
  code: string;
  role: 'host' | 'guest';
  status: SessionStatus;
  peerName: string | null;
  transfers: TransferView[];
  connected: boolean;
  onSendFiles: (files: File[]) => void;
  onRequestFiles: () => void;
  onCancel: (id: string) => void;
  onLeave: () => void;
}

export function Room({
  code,
  role,
  status,
  peerName,
  transfers,
  connected,
  onSendFiles,
  onRequestFiles,
  onCancel,
  onLeave,
}: RoomProps) {
  const hint = connected
    ? 'or click to browse — any file type, any size'
    : status === 'reconnecting'
      ? 'Reconnecting to the session…'
      : 'Waiting for the other device to join this code';

  return (
    <div className="room fade-in">
      <StepIndicator status={status} transfers={transfers} />

      <div className="room-grid">
        <div className="card pair-card">
          <CodePanel code={code} connected={connected} peerName={peerName} role={role} />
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

          <DropZone onFiles={onSendFiles} disabled={!connected} hint={hint} />

          <div className="list-head">
            <span className="eyebrow">Activity</span>
          </div>
          <TransferList transfers={transfers} onCancel={onCancel} />
        </div>
      </div>

      <div className="room-footer">
        <button type="button" className="btn ghost" onClick={onLeave}>
          Leave this drop
        </button>
      </div>
    </div>
  );
}
