import { BellIcon, CloseIcon } from './Icons';

export interface OverAppNotification {
  id: string;
  title: string;
  body: string;
  tone?: 'accent' | 'live' | 'warn';
  actionLabel?: string;
  onAction?: () => void;
}

interface OverAppNotifProps {
  notification: OverAppNotification | null;
  onDismiss: () => void;
}

export function OverAppNotif({ notification, onDismiss }: OverAppNotifProps) {
  if (!notification) return null;
  const tone = notification.tone ?? 'accent';

  return (
    <div className="over-notif-wrap" role="status" aria-live="polite">
      <div className={`over-notif over-notif-${tone}`}>
        <span className="over-notif-icon" aria-hidden>
          <BellIcon size={16} />
        </span>
        <div className="over-notif-copy">
          <div className="over-notif-title">{notification.title}</div>
          <div className="over-notif-body">{notification.body}</div>
        </div>
        {notification.actionLabel && notification.onAction && (
          <button
            type="button"
            className="btn primary btn-sm"
            onClick={() => {
              notification.onAction?.();
              onDismiss();
            }}
          >
            {notification.actionLabel}
          </button>
        )}
        <button
          type="button"
          className="over-notif-close"
          onClick={onDismiss}
          aria-label="Dismiss notification"
        >
          <CloseIcon size={14} />
        </button>
      </div>
    </div>
  );
}
