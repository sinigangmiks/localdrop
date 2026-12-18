import { formatBytes, type GroupMember, type OfferMessage } from '@localdrop/core';
import { useEffect } from 'react';
import { avatarCropStyle, resolveAvatarSrc } from '../lib/avatar-cache';

interface IncomingOfferProps {
  offer: OfferMessage;
  members?: GroupMember[];
  pendingCount?: number;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingOffer({
  offer,
  members,
  pendingCount = 1,
  onAccept,
  onDecline,
}: IncomingOfferProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDecline();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDecline]);

  const sender = offer.fromPeerId ? members?.find((m) => m.id === offer.fromPeerId) : undefined;
  const senderAvatar = resolveAvatarSrc(offer.fromAvatar || sender?.avatar);
  const senderCrop = offer.fromAvatarCrop || sender?.avatarCrop;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="incoming-title">
      <div className="sheet">
        <div className="offer-head">
          {senderAvatar && (
            <img
              src={senderAvatar}
              alt=""
              className="offer-sender-avatar"
              style={avatarCropStyle(senderCrop)}
            />
          )}
          <div>
            <span className="eyebrow">
              {sender ? `From ${sender.name}` : 'Incoming'}
              {pendingCount > 1 ? ` · +${pendingCount - 1} waiting` : ''}
            </span>
            <h2 id="incoming-title">
              {offer.files.length === 1 ? 'One file' : `${offer.files.length} files`} ·{' '}
              {formatBytes(offer.totalBytes)}
            </h2>
          </div>
        </div>

        <ul className="file-list">
          {offer.files.map((file) => (
            <li key={file.id}>
              <span className="file-name" title={file.name}>
                {file.name}
              </span>
              <span className="file-size">{formatBytes(file.size)}</span>
            </li>
          ))}
        </ul>

        <p className="sheet-note">Accepted files download to this device. Nothing is stored on a server.</p>

        <div className="sheet-actions">
          <button type="button" className="btn primary" onClick={onAccept}>
            Accept
          </button>
          <button type="button" className="btn ghost" onClick={onDecline}>
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
