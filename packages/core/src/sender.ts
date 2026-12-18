import { chunkCount, chunkLength } from './chunking';
import { DEFAULT_CHUNK_SIZE, DEFAULT_HIGH_WATER_MARK, MIN_CHUNK_SIZE } from './constants';
import { encodeFrame, type FileMeta } from './protocol';

export interface OutboundChannel {
  /** Queues one binary frame on the data channel. */
  send(frame: ArrayBuffer): void;
  /** Bytes queued in the transport that have not been flushed yet. */
  bufferedAmount(): number;
}

export interface OutgoingFile {
  meta: FileMeta;
  /**
   * Reads exactly `length` bytes starting at `offset`. The final chunk is
   * already sized to the remainder, so a short read is a hard error.
   */
  read(offset: number, length: number): Promise<ArrayBuffer>;
  /** Releases any platform resource held while reading (e.g. a file handle). */
  dispose?(): void;
}

export interface SenderProgress {
  file: FileMeta;
  fileBytesSent: number;
  totalBytesSent: number;
  totalBytes: number;
}

export interface SenderOptions {
  channel: OutboundChannel;
  files: readonly OutgoingFile[];
  chunkSize?: number;
  highWaterMark?: number;
  /** Minimum gap between progress callbacks, in milliseconds. */
  throttleMs?: number;
  /** Fail instead of hanging if the transport buffer never drains. */
  drainTimeoutMs?: number;
  /** Injected so tests do not wait on real timers. */
  sleep?: (ms: number) => Promise<void>;
  onProgress?: (progress: SenderProgress) => void;
  onFileDone?: (file: OutgoingFile) => void;
  onDone?: () => void;
  onError?: (error: unknown) => void;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Streams files through a WebRTC data channel, one frame at a time, pausing
 * whenever the transport buffer grows past the high-water mark. That back
 * pressure is what keeps multi-gigabyte transfers from ballooning memory.
 */
export class TransferSender {
  private readonly channel: OutboundChannel;
  private readonly files: readonly OutgoingFile[];
  private readonly chunkSize: number;
  private readonly highWaterMark: number;
  private readonly throttleMs: number;
  private readonly drainTimeoutMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly onProgress?: (progress: SenderProgress) => void;
  private readonly onFileDone?: (file: OutgoingFile) => void;
  private readonly onDone?: () => void;
  private readonly onError?: (error: unknown) => void;

  private cancelled = false;
  private started = false;

  readonly totalBytes: number;

  constructor(options: SenderOptions) {
    this.channel = options.channel;
    this.files = options.files;
    this.chunkSize = Math.max(MIN_CHUNK_SIZE, options.chunkSize ?? DEFAULT_CHUNK_SIZE);
    this.highWaterMark = Math.max(this.chunkSize, options.highWaterMark ?? DEFAULT_HIGH_WATER_MARK);
    this.throttleMs = options.throttleMs ?? 100;
    this.drainTimeoutMs = options.drainTimeoutMs ?? 30_000;
    this.sleep = options.sleep ?? defaultSleep;
    this.onProgress = options.onProgress;
    this.onFileDone = options.onFileDone;
    this.onDone = options.onDone;
    this.onError = options.onError;
    this.totalBytes = options.files.reduce(
      (total, file) => total + (Number.isFinite(file.meta.size) && file.meta.size > 0 ? file.meta.size : 0),
      0,
    );
  }

  get isCancelled(): boolean {
    return this.cancelled;
  }

  cancel(): void {
    this.cancelled = true;
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    let totalBytesSent = 0;
    try {
      for (const file of this.files) {
        if (this.cancelled) return;
        try {
          const totalChunks = chunkCount(file.meta.size, this.chunkSize);
          let fileBytesSent = 0;
          let lastProgressAt = 0;

          for (let index = 0; index < totalChunks; index += 1) {
            if (this.cancelled) return;

            const length = chunkLength(file.meta.size, this.chunkSize, index);
            const payload =
              length > 0
                ? await file.read(index * this.chunkSize, length)
                : new ArrayBuffer(0);

            if (payload.byteLength !== length) {
              throw new Error(
                `Reader returned ${payload.byteLength} bytes but ${length} were expected for "${file.meta.name}".`,
              );
            }

            const buffered = this.channel.bufferedAmount();
            if (buffered > this.highWaterMark) {
              await this.drain(buffered, this.highWaterMark, file.meta.name);
              if (this.cancelled) return;
            }

            this.channel.send(encodeFrame(file.meta.id, index, payload));
            fileBytesSent += length;
            totalBytesSent += length;

            const now = Date.now();
            if (now - lastProgressAt >= this.throttleMs || index === totalChunks - 1) {
              lastProgressAt = now;
              this.onProgress?.({
                file: file.meta,
                fileBytesSent,
                totalBytesSent,
                totalBytes: this.totalBytes,
              });
            }
          }
        } finally {
          file.dispose?.();
        }

        if (this.cancelled) return;
        this.onFileDone?.(file);
      }

      if (!this.cancelled) {
        const flushWaterMark = Math.min(this.highWaterMark, this.chunkSize * 2);
        const bufferedAfter = this.channel.bufferedAmount();
        if (bufferedAfter > flushWaterMark) {
          await this.drain(bufferedAfter, flushWaterMark, this.files.at(-1)?.meta.name);
        }
      }
      if (!this.cancelled) this.onDone?.();
    } catch (error) {
      this.onError?.(error);
    }
  }

  private async drain(
    initialBuffered?: number,
    waterMark = this.highWaterMark,
    fileName?: string,
  ): Promise<void> {
    let lastProgressAt = Date.now();
    let lastBuffered = initialBuffered ?? this.channel.bufferedAmount();
    while (!this.cancelled && lastBuffered > waterMark) {
      const now = Date.now();
      if (now - lastProgressAt > this.drainTimeoutMs) {
        const label = fileName ? ` while sending "${fileName}"` : '';
        throw new Error(`The connection stalled${label}: queued data never drained.`);
      }
      await this.sleep(lastBuffered > waterMark * 2 ? 10 : 3);
      if (this.cancelled) return;
      const buffered = this.channel.bufferedAmount();
      if (buffered < lastBuffered) {
        lastProgressAt = Date.now();
      }
      lastBuffered = buffered;
    }
  }
}
