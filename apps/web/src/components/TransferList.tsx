import { formatBytes, formatPercent } from '@localdrop/core';
import { memo, useEffect, useRef, useState } from 'react';
import type { TransferStatus, TransferView } from '../lib/types';
import { SparklesIcon } from './Icons';

const REACTION_EMOJIS = ['👍', '❤️', '🔥', '🎉', '⚡'] as const;

const LARGE_TRANSFER_BYTES = 500 * 1024 * 1024;

function formatEta(remainingBytes: number, speedBps: number): string {
  if (remainingBytes <= 0 || speedBps <= 0) return '';
  const secs = Math.ceil(remainingBytes / speedBps);
  if (secs < 60) return `~${secs}s left`;
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  if (mins < 60) return remSecs > 0 ? `~${mins}m ${remSecs}s left` : `~${mins}m left`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `~${hrs}h ${remMins}m left` : `~${hrs}h left`;
}

const STATUS_TEXT: Record<TransferStatus, string> = {
  offered: 'Waiting for the other device to accept',
  active: 'Transferring',
  done: 'Complete',
  declined: 'Declined',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

interface TransferListProps {
  transfers: TransferView[];
  onCancel: (id: string) => void;
  onSave?: (id: string) => void;
  onShare?: (id: string) => void;
  canSave?: (id: string) => boolean;
  reactions?: Record<string, Record<string, number>>;
  onReact?: (targetId: string, emoji: string) => void;
}

export const TransferList = memo(function TransferList({
  transfers,
  onCancel,
  onSave,
  onShare,
  canSave,
  reactions,
  onReact,
}: TransferListProps) {
  const startedAtRef = useRef<Record<string, number>>({});
  const [, setTick] = useState(0);
  const [openPickerId, setOpenPickerId] = useState<string | null>(null);

  const hasActive = transfers.some((t) => t.status === 'active');

  useEffect(() => {
    const now = Date.now();
    const activeIds = new Set<string>();
    for (const t of transfers) {
      activeIds.add(t.id);
      if (t.status === 'active' && !startedAtRef.current[t.id]) {
        startedAtRef.current[t.id] = now;
      }
    }
    for (const id of Object.keys(startedAtRef.current)) {
      if (!activeIds.has(id)) {
        delete startedAtRef.current[id];
      }
    }
  }, [transfers]);

  useEffect(() => {
    if (!hasActive) return;
    const timer = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [hasActive]);

  if (transfers.length === 0) {
    return (
      <p className="empty-state">
        Nothing yet. Files you send or receive during this session show up here.
      </p>
    );
  }

  return (
    <ul className="transfer-list">
      {transfers.map((transfer) => {
        const percent = transfer.totalBytes > 0 ? (transfer.bytes / transfer.totalBytes) * 100 : 0;
        const title =
          transfer.files.length === 1
            ? transfer.files[0]?.name ?? 'File'
            : `${transfer.files.length} files`;
        const active = transfer.status === 'offered' || transfer.status === 'active';

        const startedAt = startedAtRef.current[transfer.id];
        const elapsedSec = startedAt ? Math.max(0.4, (Date.now() - startedAt) / 1000) : 0;
        const speedBps =
          transfer.status === 'active' && elapsedSec > 0 && transfer.bytes > 0
            ? transfer.bytes / elapsedSec
            : 0;
        const remainingBytes = Math.max(0, transfer.totalBytes - transfer.bytes);
        const etaText = speedBps > 0 ? formatEta(remainingBytes, speedBps) : '';
        const isLarge = transfer.totalBytes > LARGE_TRANSFER_BYTES && active;

        return (
          <li key={transfer.id} className={`transfer transfer-${transfer.status} fade-in`}>
            <div className={`transfer-badge ${transfer.direction}`} aria-hidden>
              {transfer.direction === 'send' ? '↑' : '↓'}
            </div>

            <div className="transfer-body">
              <div className="transfer-top">
                <span className="transfer-name" title={transfer.files.map((file) => file.name).join(', ')}>
                  {title}
                </span>
                <span className="transfer-size">{formatBytes(transfer.totalBytes)}</span>
              </div>

              <div
                className="progress"
                role="progressbar"
                aria-valuenow={Math.round(percent)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span
                  className={`progress-fill ${transfer.status}`}
                  style={{ width: `${transfer.status === 'done' ? 100 : percent}%` }}
                />
              </div>

              <div className="transfer-meta">
                <span>
                  {STATUS_TEXT[transfer.status]}
                  {transfer.status === 'active' &&
                    ` · ${formatBytes(transfer.bytes)} / ${formatBytes(transfer.totalBytes)} (${formatPercent(percent)})${
                      speedBps > 0 ? ` · ${formatBytes(speedBps)}/s` : ''
                    }${etaText ? ` · ${etaText}` : ''}`}
                  {transfer.error ? ` · ${transfer.error}` : ''}
                </span>
                {active && (
                  <button type="button" className="link-button" onClick={() => onCancel(transfer.id)}>
                    Cancel
                  </button>
                )}
                {!active &&
                  transfer.direction === 'receive' &&
                  transfer.status === 'done' &&
                  (!canSave || canSave(transfer.id)) && (
                    <span className="transfer-actions">
                      {onShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                        <button
                          type="button"
                          className="btn ghost btn-xs"
                          onClick={() => onShare(transfer.id)}
                        >
                          Share
                        </button>
                      )}
                      {onSave && (
                        <button
                          type="button"
                          className="btn primary btn-xs"
                          onClick={() => onSave(transfer.id)}
                        >
                          Save file
                        </button>
                      )}
                    </span>
                  )}
              </div>

              {isLarge && (
                <p className="sheet-note" style={{ marginTop: 6, fontSize: 12 }}>
                  Large transfer (&gt;500 MB) — keep this tab open and your device awake until finished.
                </p>
              )}

              {transfer.status === 'done' && onReact && (() => {
                const bucket = reactions?.[transfer.id] ?? {};
                const activeEmojis = REACTION_EMOJIS.filter((emoji) => (bucket[emoji] ?? 0) > 0);
                const pickerOpen = openPickerId === transfer.id;
                return (
                  <div className="reaction-bar transfer-reactions" role="group" aria-label="Transfer reactions">
                    {activeEmojis.map((emoji) => {
                      const count = bucket[emoji] ?? 0;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          className="reaction-pill has-count"
                          onClick={() => onReact(transfer.id, emoji)}
                          aria-label={`React with ${emoji} (${count})`}
                        >
                          <span>{emoji}</span>
                          <span className="reaction-count">{count}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`reaction-pill reaction-add ${pickerOpen ? 'is-open' : ''}`}
                      onClick={() => setOpenPickerId(pickerOpen ? null : transfer.id)}
                      aria-expanded={pickerOpen}
                      aria-label="Add reaction"
                      title="Add reaction"
                    >
                      <SparklesIcon size={13} />
                    </button>
                    {pickerOpen && (
                      <div className="reaction-tray fade-in" role="group" aria-label="Pick a reaction">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className="reaction-pill"
                            onClick={() => {
                              onReact(transfer.id, emoji);
                              setOpenPickerId(null);
                            }}
                            aria-label={`React with ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </li>
        );
      })}
    </ul>
  );
});
