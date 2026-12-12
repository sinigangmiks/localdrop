import { formatBytes, formatPercent } from '@localdrop/core';
import type { TransferStatus, TransferView } from '../lib/types';

const STATUS_TEXT: Record<TransferStatus, string> = {
  offered: 'Waiting for the other device to accept',
  active: 'Transferring',
  done: 'Complete',
  declined: 'Declined',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

interface TransferListProps {
  transfers: TransferView[];
  onCancel: (id: string) => void;
}

export function TransferList({ transfers, onCancel }: TransferListProps) {
  if (transfers.length === 0) {
    return (
      <p className="empty-state">
        Nothing yet. Files you send or receive during this session show up here.
      </p>
    );
  }

  return (
    <ul className="transfer-list">
      {transfers.map((transfer) => {
        const percent = transfer.totalBytes > 0 ? (transfer.bytes / transfer.totalBytes) * 100 : 0;
        const title =
          transfer.files.length === 1
            ? transfer.files[0]?.name ?? 'File'
            : `${transfer.files.length} files`;
        const active = transfer.status === 'offered' || transfer.status === 'active';

        return (
          <li key={transfer.id} className={`transfer transfer-${transfer.status}`}>
            <div className={`transfer-badge ${transfer.direction}`} aria-hidden>
              {transfer.direction === 'send' ? '↑' : '↓'}
            </div>

            <div className="transfer-body">
              <div className="transfer-top">
                <span className="transfer-name" title={transfer.files.map((file) => file.name).join(', ')}>
                  {title}
                </span>
                <span className="transfer-size">{formatBytes(transfer.totalBytes)}</span>
              </div>

              <div className="progress" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
                <span
                  className={`progress-fill ${transfer.status}`}
                  style={{ width: `${transfer.status === 'done' ? 100 : percent}%` }}
                />
              </div>

              <div className="transfer-meta">
                <span>
                  {STATUS_TEXT[transfer.status]}
                  {transfer.status === 'active' &&
                    ` · ${formatBytes(transfer.bytes)} of ${formatBytes(transfer.totalBytes)} (${formatPercent(percent)})`}
                  {transfer.error ? ` · ${transfer.error}` : ''}
                </span>
                {active && (
                  <button type="button" className="link-button" onClick={() => onCancel(transfer.id)}>
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
