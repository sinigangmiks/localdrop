import { formatRoomCode, type SessionStatus } from '@localdrop/core';
import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/clipboard';
import type { Phase } from '../lib/types';
import { ArrowUpRightIcon, CheckIcon, CloseIcon, CopyIcon, QrScanIcon } from './Icons';

interface QuickDropWidgetProps {
  visible: boolean;
  phase: Phase;
  code: string;
  status: SessionStatus;
  connected: boolean;
  nearbyCount: number;
  onCreateDrop: () => void;
  onScanQr: () => void;
  onSendFiles: (files: File[]) => void;
  onHide: () => void;
}

export function QuickDropWidget({
  visible,
  phase,
  code,
  status,
  connected,
  nearbyCount,
  onCreateDrop,
  onScanQr,
  onSendFiles,
  onHide,
}: QuickDropWidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!visible) return null;

  const statusText =
    phase === 'room'
      ? connected
        ? `Room ${formatRoomCode(code)} · Live`
        : `Room ${formatRoomCode(code)} · ${status === 'reconnecting' ? 'Reconnecting' : 'Waiting'}`
      : `${nearbyCount} nearby`;

  const dotClass =
    phase === 'room'
      ? connected
        ? 'dot-live dot-pulse'
        : status === 'error' || status === 'closed'
          ? 'dot-bad'
          : 'dot-wait'
      : nearbyCount > 0
        ? 'dot-live dot-pulse'
        : 'dot-off';

  return (
    <aside className="quick-widget" aria-label="Quick-Drop widget">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length > 0) onSendFiles(files);
        }}
      />

      {expanded ? (
        <div className="quick-widget-card fade-in">
          <div className="quick-widget-head">
            <span className="quick-widget-status">
              <span className={`dot ${dotClass}`} aria-hidden />
              <span>{statusText}</span>
            </span>
            <div className="quick-widget-head-actions">
              <button
                type="button"
                className="quick-widget-icon-btn"
                onClick={() => setExpanded(false)}
                aria-label="Collapse Quick-Drop widget"
                title="Collapse"
              >
                −
              </button>
              <button
                type="button"
                className="quick-widget-icon-btn"
                onClick={onHide}
                aria-label="Hide Quick-Drop widget"
                title="Hide widget (re-enable in Settings)"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          </div>

          <div className="quick-widget-actions">
            {phase === 'home' ? (
              <>
                <button
                  type="button"
                  className="btn primary btn-sm"
                  onClick={() => {
                    onCreateDrop();
                    setExpanded(false);
                  }}
                >
                  <ArrowUpRightIcon size={15} /> Create drop
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onScanQr();
                    setExpanded(false);
                  }}
                >
                  <QrScanIcon size={15} /> Scan QR
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn primary btn-sm"
                  disabled={!connected}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ArrowUpRightIcon size={15} /> Send files
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void copyText(code).then((ok) => {
                      if (ok) setCopied(true);
                    });
                  }}
                >
                  {copied ? (
                    <>
                      <CheckIcon size={14} /> Copied
                    </>
                  ) : (
                    <>
                      <CopyIcon size={14} /> Copy code
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="quick-widget-pill"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          aria-label={`Open Quick-Drop widget (${statusText})`}
        >
          <span className={`dot ${dotClass}`} aria-hidden />
          <span className="quick-widget-pill-label">Quick Drop</span>
          <span className="quick-widget-pill-meta">{statusText}</span>
        </button>
      )}
    </aside>
  );
}
