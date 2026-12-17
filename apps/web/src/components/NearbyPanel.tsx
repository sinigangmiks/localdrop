import type { NearbyPeer } from '../lib/use-nearby';

interface NearbyPanelProps {
  deviceName: string;
  onDeviceNameChange: (value: string) => void;
  visible: boolean;
  onVisibleChange: (value: boolean) => void;
  peers: NearbyPeer[];
  onRequestDrop: (peer: NearbyPeer) => void;
  supported: boolean;
}

export function NearbyPanel({
  deviceName,
  onDeviceNameChange,
  visible,
  onVisibleChange,
  peers,
  onRequestDrop,
  supported,
}: NearbyPanelProps) {
  return (
    <section className="card nearby-card fade-in">
      <div className="nearby-head">
        <div>
          <span className="eyebrow">Nearby discovery</span>
          <h2>{visible ? 'Visible to others' : 'Hidden from nearby'}</h2>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={visible}
          className={`switch ${visible ? 'is-on' : ''}`}
          onClick={() => onVisibleChange(!visible)}
        >
          <span className="switch-thumb" />
          <span className="switch-label">{visible ? 'Visible' : 'Hidden'}</span>
        </button>
      </div>

      <div className="nearby-identity">
        <label className="inline-field">
          <span>Your display name</span>
          <input
            type="text"
            value={deviceName}
            maxLength={32}
            placeholder="e.g. Alex’s Laptop"
            onChange={(event) => onDeviceNameChange(event.target.value)}
          />
        </label>
        <div className={`radar-pill ${visible ? 'is-active' : ''}`} aria-live="polite">
          <span className={`dot ${visible ? 'dot-live dot-pulse' : 'dot-off'}`} aria-hidden />
          {visible ? 'Broadcasting locally' : 'Discovery paused'}
        </div>
      </div>

      {!supported ? (
        <p className="nearby-empty">
          Your browser does not support BroadcastChannel discovery. Use a room code or QR to pair.
        </p>
      ) : peers.length === 0 ? (
        <p className="nearby-empty">
          {visible
            ? 'Listening for visible tabs and windows on this device. Open LocalDrop in another window to test instant Request Drop, or pair any device globally with a code or QR.'
            : 'Turn on visibility so nearby sessions can see you and request a drop.'}
        </p>
      ) : (
        <ul className="peer-list">
          {peers.map((peer) => (
            <li key={peer.id} className="peer-item fade-in">
              <div className="peer-info">
                <span className="peer-avatar" aria-hidden>
                  {peer.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <div className="peer-name">{peer.name}</div>
                  <div className="peer-meta">
                    <span className="dot dot-live" aria-hidden />
                    {peer.platform} · Ready for drop
                  </div>
                </div>
              </div>
              <button type="button" className="btn primary btn-sm" onClick={() => onRequestDrop(peer)}>
                Request drop
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
