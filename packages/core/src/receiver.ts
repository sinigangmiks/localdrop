import { chunkCount } from './chunking';
import { DEFAULT_CHUNK_SIZE, MIN_CHUNK_SIZE } from './constants';
import { decodeFrame, type FileMeta } from './protocol';

export interface FileSink {
  write(chunk: Uint8Array): Promise<void> | void;
  close(): Promise<void> | void;
  abort?(error?: unknown): Promise<void> | void;
}

export interface ReceiverProgress {
  file: FileMeta;
  fileBytesReceived: number;
  totalBytesReceived: number;
  totalBytes: number;
}

export interface ReceiverOptions {
  createSink: (file: FileMeta) => Promise<FileSink> | FileSink;
  throttleMs?: number;
  onProgress?: (progress: ReceiverProgress) => void;
  onFileComplete?: (file: FileMeta) => void;
  onDone?: () => void;
  onError?: (error: unknown, file?: FileMeta) => void;
  /** Fires when a file finished but its byte count does not match the offer. */
  onIncomplete?: (file: FileMeta, receivedBytes: number) => void;
}

interface FileState {
  meta: FileMeta;
  totalChunks: number;
  receivedChunks: number;
  nextChunkIndex: number;
  outOfOrderSeen: Set<number>;
  receivedBytes: number;
  sink: FileSink | null;
  chain: Promise<void>;
  settled: boolean;
  lastProgressAt: number;
}

/**
 * Reassembles incoming frames. Writes are serialized per file so an async sink
 * (e.g. mobile file writes) can never interleave chunk data.
 */
export class TransferReceiver {
  private readonly options: ReceiverOptions;
  private readonly throttleMs: number;
  private states = new Map<number, FileState>();
  private chunkSize = DEFAULT_CHUNK_SIZE;
  private totalBytes = 0;
  private totalBytesReceived = 0;
  private settledCount = 0;
  private completed = false;

  constructor(options: ReceiverOptions) {
    this.options = options;
    this.throttleMs = options.throttleMs ?? 120;
  }

  /** Registers the files announced in the offer. Must run before frames arrive. */
  setFiles(files: readonly FileMeta[], chunkSize: number = DEFAULT_CHUNK_SIZE): void {
    this.dispose();
    this.chunkSize = Math.max(MIN_CHUNK_SIZE, chunkSize);
    this.states = new Map();
    this.totalBytes = 0;
    this.totalBytesReceived = 0;
    this.settledCount = 0;
    this.completed = false;

    for (const meta of files) {
      this.totalBytes += meta.size;
      this.states.set(meta.id, {
        meta,
        totalChunks: chunkCount(meta.size, this.chunkSize),
        receivedChunks: 0,
        nextChunkIndex: 0,
        outOfOrderSeen: new Set(),
        receivedBytes: 0,
        sink: null,
        chain: Promise.resolve(),
        settled: false,
        lastProgressAt: 0,
      });
    }
  }

  handleFrame(buffer: ArrayBuffer): void {
    const frame = decodeFrame(buffer);
    if (!frame) {
      this.options.onError?.(new Error('Malformed frame header'));
      return;
    }

    const state = this.states.get(frame.fileId);
    if (!state || state.settled) return;
    if (frame.chunkIndex >= state.totalChunks) {
      this.fail(state, new Error(`Chunk index ${frame.chunkIndex} is out of range.`));
      return;
    }

    if (frame.chunkIndex < state.nextChunkIndex || state.outOfOrderSeen.has(frame.chunkIndex)) {
      return;
    }
    if (frame.chunkIndex === state.nextChunkIndex) {
      state.nextChunkIndex += 1;
      while (state.outOfOrderSeen.delete(state.nextChunkIndex)) {
        state.nextChunkIndex += 1;
      }
    } else {
      state.outOfOrderSeen.add(frame.chunkIndex);
    }

    const payload = frame.payload;
    state.chain = state.chain
      .then(() => this.consume(state, payload))
      .catch((error: unknown) => this.fail(state, error));
  }

  /** Resolves once every queued write has been flushed. */
  async flush(): Promise<void> {
    await Promise.all([...this.states.values()].map((state) => state.chain));
  }

  /**
   * Finalizes the transfer after the sender signals completion. Any file that
   * is still short of bytes is closed and reported as incomplete, so a dropped
   * frame can never leave the UI waiting forever.
   */
  async completeTransfer(): Promise<void> {
    await this.flush();

    for (const state of this.states.values()) {
      if (state.settled) continue;
      state.settled = true;
      this.settledCount += 1;

      if (state.receivedBytes !== state.meta.size) {
        this.options.onIncomplete?.(state.meta, state.receivedBytes);
      }

      try {
        await state.sink?.close();
      } catch (error) {
        this.options.onError?.(error, state.meta);
      }
      this.emitProgress(state);
    }

    this.maybeDone();
  }

  /** Aborts unfinished sinks, e.g. when the peer cancels or disconnects. */
  dispose(reason?: unknown): void {
    this.completed = true;
    for (const state of this.states.values()) {
      if (state.settled) continue;
      state.settled = true;
      try {
        void Promise.resolve(state.sink?.abort?.(reason)).catch(() => {
          // Ignore async abort rejections during teardown.
        });
      } catch {
        // Nothing useful to do while tearing down.
      }
    }
  }

  private async consume(state: FileState, payload: Uint8Array): Promise<void> {
    if (state.settled) return;

    if (!state.sink) {
      const sink = await this.options.createSink(state.meta);
      if (state.settled) {
        try {
          void sink.abort?.();
        } catch {
          // Ignore cleanup failures.
        }
        return;
      }
      state.sink = sink;
    }

    await state.sink.write(payload);
    if (state.settled) return;
    state.receivedChunks += 1;
    state.receivedBytes += payload.byteLength;
    this.totalBytesReceived += payload.byteLength;

    const now = Date.now();
    if (now - state.lastProgressAt >= this.throttleMs) {
      state.lastProgressAt = now;
      this.emitProgress(state);
    }

    if (state.receivedChunks >= state.totalChunks) {
      await this.finish(state);
    }
  }

  private async finish(state: FileState): Promise<void> {
    if (state.settled) return;
    state.settled = true;
    this.settledCount += 1;

    if (state.receivedBytes !== state.meta.size) {
      this.options.onIncomplete?.(state.meta, state.receivedBytes);
    }

    try {
      await state.sink?.close();
    } catch (error) {
      this.options.onError?.(error, state.meta);
    }

    this.emitProgress(state);
    this.options.onFileComplete?.(state.meta);
    this.maybeDone();
  }

  private fail(state: FileState, error: unknown): void {
    if (state.settled) return;
    state.settled = true;
    this.settledCount += 1;
    try {
      void state.sink?.abort?.(error);
    } catch {
      // Ignore cleanup failures.
    }
    this.options.onError?.(error, state.meta);
    this.maybeDone();
  }

  private emitProgress(state: FileState): void {
    this.options.onProgress?.({
      file: state.meta,
      fileBytesReceived: state.receivedBytes,
      totalBytesReceived: this.totalBytesReceived,
      totalBytes: this.totalBytes,
    });
  }

  private maybeDone(): void {
    if (this.completed) return;
    if (this.settledCount < this.states.size) return;
    this.completed = true;
    this.options.onDone?.();
  }
}
