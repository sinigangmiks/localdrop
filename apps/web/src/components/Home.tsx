import { sanitizeRoomInput } from '@localdrop/core';
import { useState, type FormEvent } from 'react';

interface HomeProps {
  error: string | null;
  onDismissError: () => void;
  onHost: () => void;
  onJoin: (code: string) => void;
}

const FEATURES = [
  {
    title: 'Direct connection',
    body: 'Files move over an encrypted WebRTC channel between the two devices. The server only helps them find each other.',
  },
  {
    title: 'No limits to argue with',
    body: 'No upload caps, no compression, no account. Send a 4 GB video if your storage allows it.',
  },
  {
    title: 'Same Wi-Fi, no cloud',
    body: 'Typical transfers stay on your local network, so they keep working when the internet is slow.',
  },
];

export function Home({ error, onDismissError, onHost, onJoin }: HomeProps) {
  const [code, setCode] = useState('');
  const ready = code.length === 6;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ready) onJoin(code);
  };

  return (
    <div className="home">
      <section className="hero">
        <span className="eyebrow">Peer to peer · no accounts</span>
        <h1>
          Send a file without
          <br />
          sending it anywhere.
        </h1>
        <p className="lede">
          Pair two devices with a six-character code and the bytes travel straight between them —
          phone to laptop, laptop to phone. No uploads, no logins, no copy left behind.
        </p>
      </section>

      {error && (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button type="button" className="link-button" onClick={onDismissError}>
            Dismiss
          </button>
        </div>
      )}

      <div className="home-grid">
        <section className="card start-card">
          <div className="card-head">
            <span className="eyebrow">Start here</span>
            <h2>Share this device</h2>
          </div>
          <p className="card-copy">
            Create a code, then open LocalDrop on the other device and either type it or scan the QR.
          </p>
          <button type="button" className="btn primary wide" onClick={onHost}>
            Create a code
          </button>
          <p className="card-footnote">Nothing is created until the other device joins.</p>
        </section>

        <form className="card join-card" onSubmit={submit}>
          <div className="card-head">
            <span className="eyebrow">Already have one</span>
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
          <li key={feature.title}>
            <h3>{feature.title}</h3>
            <p>{feature.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
