import { formatRoomCode, roomJoinUrl } from '@localdrop/core';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';
import { copyText } from '../lib/clipboard';
import { CheckIcon, CopyIcon } from './Icons';

interface CodePanelProps {
  code: string;
  connected: boolean;
  peerName: string | null;
  peerCount?: number;
  role: 'host' | 'guest';
  autoCopy?: boolean;
}

type Copied = 'code' | 'link' | null;

export function CodePanel({
  code,
  connected,
  peerName,
  peerCount = 1,
  role,
  autoCopy = false,
}: CodePanelProps) {
  const [copied, setCopied] = useState<Copied>(null);
  const [showQr, setShowQr] = useState(false);
  const autoCopiedRef = useRef<string>('');
  const joinUrl = roomJoinUrl(window.location.origin, code);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!autoCopy || role !== 'host' || !code || autoCopiedRef.current === code) return;
    autoCopiedRef.current = code;
    void copyText(code).then((ok) => {
      if (ok) setCopied('code');
    });
  }, [autoCopy, code, role]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = async (value: string, kind: Exclude<Copied, null>) => {
    if (await copyText(value)) setCopied(kind);
  };

  const handleNativeShare = async () => {
    if (!canShare) return;
    try {
      await navigator.share({
        title: 'LocalDrop',
        text: `Join my LocalDrop (${formatRoomCode(code)})`,
        url: joinUrl,
      });
    } catch {
      // User cancelled share sheet.
    }
  };

  return (
    <section className="pair">
      <div className="pair-head">
        <span className="eyebrow">{role === 'host' ? 'Your code' : 'You joined'}</span>
        <h2>{connected ? 'Paired' : 'Pair with this code'}</h2>
      </div>

      <div className={`code-display ${connected ? 'is-connected' : ''}`} aria-live="polite">
        {formatRoomCode(code)}
      </div>

      {(!connected || showQr) && (
        <div className="qr-frame fade-in">
          <QRCodeSVG value={joinUrl} size={168} bgColor="#ffffff" fgColor="#1a0e0b" level="M" />
        </div>
      )}

      <div className="pair-actions">
        <button type="button" className="btn" onClick={() => void handleCopy(code, 'code')}>
          {copied === 'code' ? (
            <>
              <CheckIcon size={15} /> Code copied
            </>
          ) : (
            <>
              <CopyIcon size={15} /> Copy code
            </>
          )}
        </button>
        <button type="button" className="btn ghost" onClick={() => void handleCopy(joinUrl, 'link')}>
          {copied === 'link' ? (
            <>
              <CheckIcon size={15} /> Link copied
            </>
          ) : (
            <>
              <CopyIcon size={15} /> Copy link
            </>
          )}
        </button>
        {connected && (
          <button
            type="button"
            className="btn ghost"
            onClick={() => setShowQr((prev) => !prev)}
            aria-expanded={showQr}
          >
            {showQr ? 'Hide QR' : 'Show QR'}
          </button>
        )}
        {canShare && (
          <button type="button" className="btn ghost" onClick={() => void handleNativeShare()}>
            Share
          </button>
        )}
      </div>

      <p className="pair-status">
        {connected ? (
          <>
            <span className="dot dot-live" aria-hidden />
            {peerCount > 1
              ? `Group link · ${peerCount} devices connected`
              : `Connected to ${peerName ?? 'the other device'}`}
          </>
        ) : (
          <>
            <span className="dot dot-wait" aria-hidden />
            Open LocalDrop on the other device and enter this code, or scan the QR.
          </>
        )}
      </p>
    </section>
  );
}
