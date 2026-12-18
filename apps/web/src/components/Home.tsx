import { sanitizeRoomInput, type RadarStatus } from '@localdrop/core';
import { useState, type FormEvent } from 'react';
import type { NearbyPeer } from '../lib/use-nearby';
import { GuideBanner } from './GuideBanner';
import { ArrowDownLeftIcon, QrScanIcon } from './Icons';
import { NearbyPanel } from './NearbyPanel';

interface HomeProps {
  error: string | null;
  onDismissError: () => void;
  onJoin: (code: string) => void;
  onOpenScanner: () => void;
  deviceName: string;
  onDeviceNameChange: (value: string) => void;
  onRandomizeName: () => void;
  avatarDataUrl?: string;
  visible: boolean;
  onVisibleChange: (value: boolean) => void;
  radarStatus: RadarStatus;
  peers: NearbyPeer[];
  onRequestDrop: (peer: NearbyPeer) => void;
  onRefresh?: () => void;
  nearbySupported: boolean;
  guideDismissed: boolean;
  onDismissGuide: () => void;
}

export function Home({
  error,
  onDismissError,
  onJoin,
  onOpenScanner,
  deviceName,
  onDeviceNameChange,
  onRandomizeName,
  avatarDataUrl,
  visible,
  onVisibleChange,
  radarStatus,
  peers,
  onRequestDrop,
  onRefresh,
  nearbySupported,
  guideDismissed,
  onDismissGuide,
}: HomeProps) {
  return (
    <div className="home fade-in">
      {error && (
        <div className="banner fade-in" role="alert">
          <span>{error}</span>
          <button type="button" className="link-button" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      )}

      <NearbyPanel
        deviceName={deviceName}
        onDeviceNameChange={onDeviceNameChange}
        onRandomizeName={onRandomizeName}
        avatarDataUrl={avatarDataUrl}
        visible={visible}
        onVisibleChange={onVisibleChange}
        radarStatus={radarStatus}
        peers={peers}
        onRequestDrop={onRequestDrop}
        onRefresh={onRefresh}
        supported={nearbySupported}
      />

      <JoinCodeCard onJoin={onJoin} onOpenScanner={onOpenScanner} />

      <GuideBanner dismissed={guideDismissed} onDismiss={onDismissGuide} />
    </div>
  );
}

function JoinCodeCard({
  onJoin,
  onOpenScanner,
}: {
  onJoin: (code: string) => void;
  onOpenScanner: () => void;
}) {
  const [code, setCode] = useState('');
  const ready = code.length === 6;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready) onJoin(code);
  };

  return (
    <form className="card join-card join-card-compact fade-in" onSubmit={submit}>
      <div className="card-head">
        <span className="eyebrow">Manual pairing</span>
        <h2>Join with a 6-character code</h2>
      </div>
      <div className="join-inline-row">
        <label className="field join-inline-field">
          <span className="sr-only">Six-character code</span>
          <input
            id="join-code-input"
            value={code}
            onChange={(event) => setCode(sanitizeRoomInput(event.target.value))}
            placeholder="K7M2QA"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={6}
            inputMode="text"
            aria-label="Room code"
          />
        </label>
        <div className="join-actions">
          <button type="submit" className="btn primary" disabled={!ready}>
            <ArrowDownLeftIcon size={17} /> {ready ? 'Join drop' : 'Enter 6 chars'}
          </button>
          <button type="button" className="btn ghost" onClick={onOpenScanner}>
            <QrScanIcon size={18} /> Scan QR
          </button>
        </div>
      </div>
    </form>
  );
}
