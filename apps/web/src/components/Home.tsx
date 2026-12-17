import type { NearbyPeer } from '../lib/use-nearby';
import { GuideBanner } from './GuideBanner';
import { NearbyPanel } from './NearbyPanel';

interface HomeProps {
  error: string | null;
  onDismissError: () => void;
  onHost: () => void;
  onJoin: (code: string) => void;
  onOpenScanner: () => void;
  deviceName: string;
  onDeviceNameChange: (value: string) => void;
  visible: boolean;
  onVisibleChange: (value: boolean) => void;
  peers: NearbyPeer[];
  onRequestDrop: (peer: NearbyPeer) => void;
  nearbySupported: boolean;
  guideDismissed: boolean;
  onDismissGuide: () => void;
}

export function Home({
  error,
  onDismissError,
  onHost,
  onJoin,
  onOpenScanner,
  deviceName,
  onDeviceNameChange,
  visible,
  onVisibleChange,
  peers,
  onRequestDrop,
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

      <GuideBanner dismissed={guideDismissed} onDismiss={onDismissGuide} />

      <NearbyPanel
        deviceName={deviceName}
        onDeviceNameChange={onDeviceNameChange}
        visible={visible}
        onVisibleChange={onVisibleChange}
        peers={peers}
        onRequestDrop={onRequestDrop}
        supported={nearbySupported}
      />

      <JoinCodeCard onHost={onHost} onJoin={onJoin} onOpenScanner={onOpenScanner} />
    </div>
  );
}

import { sanitizeRoomInput } from '@localdrop/core';
import { useState, type FormEvent } from 'react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, QrScanIcon } from './Icons';

function JoinCodeCard({
  onHost,
  onJoin,
  onOpenScanner,
}: {
  onHost: () => void;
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
    <div className="home-grid">
      <section className="card start-card fade-in">
        <div className="card-head">
          <span className="eyebrow">Instant room</span>
          <h2>Create a drop code</h2>
        </div>
        <p className="card-copy">
          Generate a 6-character code and QR. Files stream directly between devices over encrypted
          WebRTC.
        </p>
        <button type="button" className="btn primary wide" onClick={onHost}>
          <ArrowUpRightIcon size={17} /> Create drop
        </button>
      </section>

      <form className="card join-card fade-in" onSubmit={submit}>
        <div className="card-head">
          <span className="eyebrow">Connect</span>
          <h2>Join with a code</h2>
        </div>
        <label className="field">
          <span>Six-character code</span>
          <input
            value={code}
            onChange={(event) => setCode(sanitizeRoomInput(event.target.value))}
            placeholder="K7M-2QA"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={6}
            inputMode="text"
            aria-label="Room code"
          />
        </label>
        <div className="join-actions">
          <button type="submit" className="btn" disabled={!ready}>
            <ArrowDownLeftIcon size={17} /> {ready ? 'Join drop' : 'Enter 6 characters'}
          </button>
          <button type="button" className="btn ghost" onClick={onOpenScanner}>
            <QrScanIcon size={18} /> Scan QR
          </button>
        </div>
      </form>
    </div>
  );
}
