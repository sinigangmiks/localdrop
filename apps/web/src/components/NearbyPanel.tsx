import type { RadarStatus } from '@localdrop/core';
import { memo, useEffect, useState } from 'react';
import { avatarCropStyle, resolveAvatarSrc } from '../lib/avatar-cache';
import type { NearbyPeer } from '../lib/use-nearby';
import { DiceIcon, RadarIcon, RefreshIcon, UsersIcon } from './Icons';

interface NearbyPanelProps {
  deviceName: string;
  onDeviceNameChange: (value: string) => void;
  onRandomizeName: () => void;
  avatarDataUrl?: string;
  visible: boolean;
  onVisibleChange: (value: boolean) => void;
  radarStatus?: RadarStatus;
  peers: NearbyPeer[];
  onRequestDrop: (peer: NearbyPeer) => void;
  onRefresh?: () => void;
  supported: boolean;
}

function peerPosition(id: string, index: number, total: number): { x: number; y: number } {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const baseAngle = ((index + 0.5) / Math.max(1, total)) * Math.PI * 2;
  const jitter = ((Math.abs(hash) % 40) - 20) * (Math.PI / 180);
  const angle = baseAngle + jitter - Math.PI / 2;
  const radiusPct = 28 + (Math.abs(hash >> 4) % 13);
  return {
    x: Math.min(80, Math.max(20, 50 + Math.cos(angle) * radiusPct)),
    y: Math.min(76, Math.max(24, 50 + Math.sin(angle) * radiusPct)),
  };
}

export const NearbyPanel = memo(function NearbyPanel({
  deviceName,
  onDeviceNameChange,
  onRandomizeName,
  avatarDataUrl,
  visible,
  onVisibleChange,
  radarStatus = 'online',
  peers,
  onRequestDrop,
  onRefresh,
  supported,
}: NearbyPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, true>>({});

  useEffect(() => {
    if (peers.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !peers.some((p) => p.id === selectedId)) {
      setSelectedId(peers[0]!.id);
    }
  }, [peers, selectedId]);

  const selectedPeer = peers.find((p) => p.id === selectedId) ?? null;
  const groupCount = peers.filter((p) => Boolean(p.room)).length;

  return (
    <section className="card nearby-card fade-in" aria-label="Nearby radar map">
      <div className="nearby-head">
        <div>
          <span className="eyebrow">
            <RadarIcon size={13} /> Nearby radar
          </span>
          <h2>
            {visible
              ? peers.length > 0
                ? groupCount > 0
                  ? `${peers.length} active · ${groupCount} ${groupCount === 1 ? 'room' : 'rooms'}`
                  : `${peers.length} ${peers.length === 1 ? 'device' : 'devices'} in range`
                : 'Scanning for devices & groups'
              : 'Radar paused'}
          </h2>
        </div>

        <div className="nearby-head-controls">
          {visible && onRefresh && (
            <button
              type="button"
              className={`refresh-btn ${spinning ? 'is-spinning' : ''}`}
              onClick={() => {
                setSpinning(true);
                onRefresh();
                window.setTimeout(() => setSpinning(false), 650);
              }}
              aria-label="Refresh nearby radar"
              title="Refresh nearby radar"
            >
              <RefreshIcon size={16} />
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={visible}
            className={`switch ${visible ? 'is-on' : ''}`}
            onClick={() => onVisibleChange(!visible)}
          >
            <span className="switch-label">{visible ? 'Visible' : 'Hidden'}</span>
            <span className="switch-track">
              <span className="switch-thumb" />
            </span>
          </button>
        </div>
      </div>

      <div className="nearby-identity">
        <label className="inline-field">
          <span>Your device name (updates after pause)</span>
          <div className="name-input-row">
            <input
              type="text"
              value={deviceName}
              maxLength={32}
              placeholder="e.g. Ember Fox"
              onChange={(event) => onDeviceNameChange(event.target.value)}
            />
            <button
              type="button"
              className="dice-btn"
              onClick={onRandomizeName}
              aria-label="Randomize device name"
              title="Randomize device name"
            >
              <DiceIcon size={18} />
            </button>
          </div>
        </label>
        <div className={`radar-pill ${visible ? 'is-active' : ''}`} aria-live="polite">
          <span
            className={`dot ${
              !visible ? 'dot-off' : radarStatus === 'connecting' ? 'dot-wait' : 'dot-live dot-pulse'
            }`}
            aria-hidden
          />
          {!visible
            ? 'Discovery off'
            : radarStatus === 'connecting'
              ? 'Linking radar…'
              : `${peers.length} detected`}
        </div>
      </div>

      <div className="radar-layout">
        <div className={`radar-map ${visible ? 'is-scanning' : ''}`} role="region" aria-label="Interactive proximity map">
          <div className="radar-grid-lines" aria-hidden />
          {visible && (
            <>
              <span className="radar-ring radar-ring-1" aria-hidden />
              <span className="radar-ring radar-ring-2" aria-hidden />
              <span className="radar-ring radar-ring-3" aria-hidden />
            </>
          )}

          <div className="radar-self" title={deviceName || 'You'}>
            {avatarDataUrl ? (
              <img src={resolveAvatarSrc(avatarDataUrl)} alt="You" className="radar-self-avatar" />
            ) : (
              <span className="radar-self-dot" />
            )}
            <span className="radar-self-label">You</span>
          </div>

          {peers.map((peer, index) => {
            const pos = peerPosition(peer.id, index, peers.length);
            const selected = peer.id === selectedId;
            const hasRoom = Boolean(peer.room);
            const isGroup = Boolean(peer.room?.isGroup);
            return (
              <button
                key={peer.id}
                type="button"
                className={`radar-node ${selected ? 'is-selected' : ''} ${hasRoom ? 'is-group' : ''}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                onClick={() => setSelectedId(peer.id)}
                aria-pressed={selected}
                aria-label={
                  peer.room
                    ? `Select ${peer.name} (${isGroup ? `Group of ${peer.room.memberCount}` : 'Open room'})`
                    : `Select ${peer.name} (${peer.platform})`
                }
              >
                <span className="radar-node-pulse" aria-hidden />
                <span className="radar-node-avatar" aria-hidden>
                  {hasRoom ? (
                    <UsersIcon size={16} />
                  ) : peer.avatar && !brokenAvatars[peer.id] ? (
                    <img
                      src={resolveAvatarSrc(peer.avatar)}
                      alt=""
                      className="radar-node-avatar-img"
                      style={avatarCropStyle(peer.avatarCrop)}
                      onError={() =>
                        setBrokenAvatars((prev) => (prev[peer.id] ? prev : { ...prev, [peer.id]: true }))
                      }
                    />
                  ) : (
                    peer.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <span className="radar-node-name">
                  {peer.name}
                  {peer.room ? ` · ${isGroup ? `${peer.room.memberCount} in group` : 'Room'}` : ''}
                </span>
              </button>
            );
          })}
        </div>

        <div className="radar-inspector">
          {!supported ? (
            <p className="nearby-empty">
              Your browser does not support BroadcastChannel discovery. Use a room code or QR to pair.
            </p>
          ) : selectedPeer ? (
            <div className="peer-detail fade-in">
              <div className="peer-info">
                <span
                  className={`peer-avatar peer-avatar-lg ${selectedPeer.room ? 'is-group' : ''}`}
                  aria-hidden
                >
                  {selectedPeer.room ? (
                    <UsersIcon size={20} />
                  ) : selectedPeer.avatar && !brokenAvatars[selectedPeer.id] ? (
                    <img
                      src={resolveAvatarSrc(selectedPeer.avatar)}
                      alt=""
                      className="peer-avatar-img"
                      style={avatarCropStyle(selectedPeer.avatarCrop)}
                      onError={() =>
                        setBrokenAvatars((prev) =>
                          prev[selectedPeer.id] ? prev : { ...prev, [selectedPeer.id]: true },
                        )
                      }
                    />
                  ) : (
                    selectedPeer.name.slice(0, 1).toUpperCase()
                  )}
                </span>
                <div>
                  <div className="peer-name">{selectedPeer.name}</div>
                  <div className="peer-meta">
                    <span className="dot dot-live dot-pulse" aria-hidden />
                    {selectedPeer.room
                      ? `${selectedPeer.room.isGroup ? `Group (${selectedPeer.room.memberCount} devices)` : 'Active room'} · ${selectedPeer.room.code}`
                      : `${selectedPeer.platform} · Online now`}
                  </div>
                </div>
              </div>
              <p className="peer-detail-copy">
                {selectedPeer.room ? (
                  <>
                    <strong>{selectedPeer.name}</strong> has an active{' '}
                    {selectedPeer.room.isGroup ? 'group drop' : 'drop room'}. Tap below to request to
                    join directly.
                  </>
                ) : (
                  <>
                    Select <strong>Link &amp; request drop</strong> to open a private room and invite{' '}
                    <strong>{selectedPeer.name}</strong> directly.
                  </>
                )}
              </p>
              <button
                type="button"
                className="btn primary wide"
                onClick={() => onRequestDrop(selectedPeer)}
              >
                {selectedPeer.room
                  ? selectedPeer.room.isGroup
                    ? 'Request to join group'
                    : 'Request to join room'
                  : 'Link & request drop'}
              </button>
            </div>
          ) : (
            <div className="nearby-empty">
              {visible
                ? 'Scanning for nearby devices and active groups. Open LocalDrop on another device or tab to link instantly.'
                : 'Turn on visibility to appear on nearby radar maps and discover groups.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
