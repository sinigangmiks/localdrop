export type Phase = 'home' | 'room';

export type TransferStatus = 'offered' | 'active' | 'done' | 'declined' | 'cancelled' | 'failed';

export interface TransferFile {
  name: string;
  size: number;
}

export interface TransferView {
  id: string;
  direction: 'send' | 'receive';
  files: TransferFile[];
  totalBytes: number;
  bytes: number;
  status: TransferStatus;
  error?: string;
}
