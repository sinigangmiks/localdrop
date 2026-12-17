import { sanitizeRoomInput } from '@localdrop/core';
import { useState, type FormEvent } from 'react';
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

const FEATURES = [
  {
    title: 'Direct & encrypted',
    body: 'Files travel straight between devices over DTLS-encrypted WebRTC. Nothing is uploaded to the cloud.',
  },
  {
    title: 'No limits or logins',
    body: 'No accounts, no compression, no upload caps. Drop photos, videos, or whole project folders.',
  },
  {
    title: 'Live status at a glance',
    body: 'Always know when you are visible, paired, waiting for acceptance, or transferring bytes.',
  },
];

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
  const [code, setCode] = useState('');
  const ready = code.length === 6;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready) onJoin(code);
  };

  return (
    <div className="home fade-in">
      <section className="hero">
        <span className="eyebrow">Peer to peer · no accounts</span>
        <h1>
          Share files directly,
          <br />
          with zero friction.
        </h1>
        <p className="lede">
          Expose your device so others can request a drop, or pair in seconds with a six-character
          code or QR scan. Bytes stay directly between you.
        </p>
      </section>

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

      <div className="home-grid">
        <section className="card start-card fade-in">
          <div className="card-head">
            <span className="eyebrow">Start a drop</span>
            <h2>Share this device</h2>
          </div>
          <p className="card-copy">
            Generate a private six-character code and QR. Open LocalDrop on the other device to
            connect immediately.
          </p>
          <button type="button" className="btn primary wide" onClick={onHost}>
            Create a code
          </button>
          <p className="card-footnote">Direct connection opens as soon as the peer joins.</p>
        </section>

        <form className="card join-card fade-in" onSubmit={submit}>
          <div className="card-head">
            <span className="eyebrow">Have a code?</span>
            <h2>Join a drop</h2>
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
            {ready ? 'Join this drop' : 'Enter all six characters'}
          </button>
        </form>
      </div>

      <ul className="features">
        {FEATURES.map((feature) => (
          <li key={feature.title} className="fade-in">
            <h3>{feature.title}</h3>
            <p>{feature.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
