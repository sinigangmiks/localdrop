import type { NearbyPeer } from '../lib/use-nearby';
import { GuideBanner } from './GuideBanner';
import { NearbyPanel } from './NearbyPanel';

interface HomeProps {
  error: string | null;
  onDismissError: () => void;
  onHost: () => void;
  onJoin: (code: string) => void;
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

      <JoinCodeCard onHost={onHost} onJoin={onJoin} />
    </div>
  );
}

import { sanitizeRoomInput } from '@localdrop/core';
import { useState, type FormEvent } from 'react';

function JoinCodeCard({ onHost, onJoin }: { onHost: () => void; onJoin: (code: string) => void }) {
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
          <span className="eyebrow">Instant Room</span>
          <h2>Create a private drop</h2>
        </div>
        <p className="card-copy">
          Generate a 6-character code &amp; QR. Files stream directly between devices over
          DTLS-encrypted WebRTC.
        </p>
        <button type="button" className="btn primary wide" onClick={onHost}>
          ↗ Create a drop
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
        <button type="submit" className="btn wide" disabled={!ready}>
          {ready ? '↘ Join this drop' : 'Enter all six characters'}
        </button>
      </form>
    </div>
  );
}
