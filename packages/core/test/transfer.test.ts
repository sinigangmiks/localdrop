import { describe, expect, it } from 'vitest';
import {
  TransferReceiver,
  TransferSender,
  chunkCount,
  chunkLength,
  encodeFrame,
  type FileMeta,
  type FileSink,
  type OutboundChannel,
  type OutgoingFile,
} from '../src/index';

function bytes(length: number, seed = 7): Uint8Array {
  const out = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    out[index] = (index * 31 + seed) % 256;
  }
  return out;
}

function makeFile(id: number, name: string, content: Uint8Array): OutgoingFile {
  const meta: FileMeta = { id, name, size: content.byteLength, mime: 'application/octet-stream' };
  return {
    meta,
    read: async (offset, length) => {
      const slice = new Uint8Array(length);
      slice.set(content.subarray(offset, offset + length));
      return slice.buffer;
    },
  };
}

interface CollectedFile {
  meta: FileMeta;
  chunks: Uint8Array[];
  closed: boolean;
  aborted: boolean;
}

function makeSinkStore() {
  const files = new Map<number, CollectedFile>();
  const createSink = (meta: FileMeta): FileSink => {
    const entry: CollectedFile = { meta, chunks: [], closed: false, aborted: false };
    files.set(meta.id, entry);
    return {
      write: (chunk) => {
        entry.chunks.push(new Uint8Array(chunk));
      },
      close: () => {
        entry.closed = true;
      },
      abort: () => {
        entry.aborted = true;
      },
    };
  };
  const assemble = (id: number): Uint8Array => {
    const entry = files.get(id);
    if (!entry) return new Uint8Array(0);
    const total = entry.chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of entry.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  };
  return { files, createSink, assemble };
}

class LoopbackChannel implements OutboundChannel {
  sentFrames = 0;
  private buffered: number;

  constructor(
    private readonly receiver: TransferReceiver,
    initialBuffer = 0,
    private readonly drainPerPoll = 0,
  ) {
    this.buffered = initialBuffer;
  }

  send(frame: ArrayBuffer): void {
    this.sentFrames += 1;
    this.receiver.handleFrame(frame);
    this.buffered += frame.byteLength;
  }

  bufferedAmount(): number {
    // Emulates a real transport flushing in the background between polls.
    this.buffered = Math.max(0, this.buffered - this.drainPerPoll);
    return this.buffered;
  }
}

function metaFor(id: number, name: string, size: number): FileMeta {
  return { id, name, size, mime: 'application/octet-stream' };
}

function wire(
  receiver: TransferReceiver,
  options: { initialBuffer?: number; drainPerPoll?: number } = {},
): LoopbackChannel {
  return new LoopbackChannel(
    receiver,
    options.initialBuffer ?? 0,
    options.drainPerPoll ?? Number.POSITIVE_INFINITY,
  );
}

describe('chunk math', () => {
  it('sizes chunks including the empty-file case', () => {
    expect(chunkCount(0, 1000)).toBe(1);
    expect(chunkCount(1, 1000)).toBe(1);
    expect(chunkCount(1000, 1000)).toBe(1);
    expect(chunkCount(1001, 1000)).toBe(2);
    expect(chunkLength(0, 1000, 0)).toBe(0);
    expect(chunkLength(1001, 1000, 1)).toBe(1);
    expect(chunkLength(1001, 1000, 2)).toBe(0);
  });
});

describe('transfer engine', () => {
  it('reassembles multiple files byte-for-byte', async () => {
    const chunkSize = 1024;
    const contents = [
      { id: 0, name: 'small.txt', data: bytes(300, 1) },
      { id: 1, name: 'empty.bin', data: new Uint8Array(0) },
      { id: 2, name: 'exact.bin', data: bytes(chunkSize, 2) },
      { id: 3, name: 'large.bin', data: bytes(chunkSize * 3 + 17, 3) },
    ];

    const store = makeSinkStore();
    let completed = false;
    const receiver = new TransferReceiver({
      createSink: store.createSink,
      onDone: () => {
        completed = true;
      },
    });
    const channel = wire(receiver);

    receiver.setFiles(
      contents.map((entry) => metaFor(entry.id, entry.name, entry.data.byteLength)),
      chunkSize,
    );

    const sender = new TransferSender({
      channel,
      files: contents.map((entry) => makeFile(entry.id, entry.name, entry.data)),
      chunkSize,
      throttleMs: 0,
    });

    await sender.start();
    await receiver.completeTransfer();

    for (const entry of contents) {
      expect(store.assemble(entry.id)).toEqual(entry.data);
      expect(store.files.get(entry.id)?.closed).toBe(true);
      expect(store.files.get(entry.id)?.aborted).toBe(false);
    }
    expect(completed).toBe(true);
    expect(channel.sentFrames).toBe(
      contents.reduce((total, entry) => total + chunkCount(entry.data.byteLength, chunkSize), 0),
    );
  });

  it('waits for the transport to drain before queueing more', async () => {
    const chunkSize = 512;
    const data = bytes(chunkSize * 4, 11);
    const sleepDelays: number[] = [];
    const store = makeSinkStore();
    const receiver = new TransferReceiver({ createSink: store.createSink });
    const channel = wire(receiver, { initialBuffer: 4096, drainPerPoll: 1536 });

    receiver.setFiles([metaFor(0, 'paced.bin', data.byteLength)], chunkSize);

    const sender = new TransferSender({
      channel,
      files: [makeFile(0, 'paced.bin', data)],
      chunkSize,
      highWaterMark: 2048,
      throttleMs: 0,
      sleep: async (ms) => {
        sleepDelays.push(ms);
      },
    });

    await sender.start();
    await receiver.completeTransfer();

    expect(sleepDelays.length).toBeGreaterThan(0);
    expect(store.assemble(0)).toEqual(data);
  });

  it('reports progress and finishes each file exactly once', async () => {
    const chunkSize = 256;
    const data = bytes(1000);
    const progress: number[] = [];
    const finished: string[] = [];

    const receiver = new TransferReceiver({
      createSink: () => ({ write: () => undefined, close: () => undefined }),
      throttleMs: 0,
      onProgress: (value) => progress.push(value.fileBytesReceived),
      onFileComplete: (file) => finished.push(file.name),
    });
    receiver.setFiles([metaFor(0, 'x.bin', data.byteLength)], chunkSize);
    const channel = wire(receiver);

    const sender = new TransferSender({
      channel,
      files: [makeFile(0, 'x.bin', data)],
      chunkSize,
      throttleMs: 0,
    });
    await sender.start();
    await receiver.completeTransfer();

    expect(progress.at(-1)).toBe(data.byteLength);
    expect(finished).toEqual(['x.bin']);
  });

  it('stops sending when cancelled', async () => {
    const chunkSize = 512;
    const data = bytes(chunkSize * 10);
    const store = makeSinkStore();
    const receiver = new TransferReceiver({ createSink: store.createSink });
    receiver.setFiles([metaFor(0, 'c.bin', data.byteLength)], chunkSize);
    const channel = wire(receiver);

    const sender = new TransferSender({
      channel,
      files: [makeFile(0, 'c.bin', data)],
      chunkSize,
      throttleMs: 0,
      onProgress: () => sender.cancel(),
    });
    await sender.start();
    await receiver.flush();

    expect(channel.sentFrames).toBe(1);
    expect(store.assemble(0).byteLength).toBe(chunkSize);
  });

  it('flags files that are missing frames when the transfer completes', async () => {
    const chunkSize = 512;
    const incomplete: FileMeta[] = [];
    const receiver = new TransferReceiver({
      createSink: () => ({ write: () => undefined, close: () => undefined }),
      onIncomplete: (file) => incomplete.push(file),
    });
    receiver.setFiles([metaFor(0, 'gap.bin', chunkSize * 3)], chunkSize);

    // Deliver chunks 0 and 2, skipping 1.
    receiver.handleFrame(encodeFrame(0, 0, new Uint8Array(chunkSize).fill(7)));
    receiver.handleFrame(encodeFrame(0, 2, new Uint8Array(chunkSize).fill(7)));
    await receiver.completeTransfer();

    expect(incomplete).toHaveLength(1);
    expect(incomplete[0]?.name).toBe('gap.bin');
  });

  it('aborts sinks when the transfer is disposed', async () => {
    const store = makeSinkStore();
    const receiver = new TransferReceiver({ createSink: store.createSink });
    receiver.setFiles([metaFor(0, 'half.bin', 1024)], 256);
    receiver.handleFrame(encodeFrame(0, 0, new Uint8Array(256).fill(1)));
    await receiver.flush();

    receiver.dispose(new Error('peer left'));

    expect(store.files.get(0)?.aborted).toBe(true);
  });

  it('disposes every outgoing reader, even when cancelled early', async () => {
    const chunkSize = 512;
    const data = bytes(chunkSize * 4);
    const disposed: string[] = [];
    const receiver = new TransferReceiver({
      createSink: () => ({ write: () => undefined, close: () => undefined }),
    });
    receiver.setFiles([metaFor(0, 'd.bin', data.byteLength)], chunkSize);
    const channel = wire(receiver);

    const file = makeFile(0, 'd.bin', data);
    file.dispose = () => disposed.push('d.bin');

    const sender = new TransferSender({
      channel,
      files: [file],
      chunkSize,
      throttleMs: 0,
      onProgress: () => sender.cancel(),
    });
    await sender.start();

    expect(disposed).toEqual(['d.bin']);
  });

  it('rejects frames for out-of-range chunks', async () => {
    const errors: unknown[] = [];
    const receiver = new TransferReceiver({
      createSink: () => ({ write: () => undefined, close: () => undefined }),
      onError: (error) => errors.push(error),
    });
    receiver.setFiles([metaFor(0, 'a.bin', 256)], 256);

    receiver.handleFrame(encodeFrame(9, 0, new Uint8Array(16)));
    receiver.handleFrame(encodeFrame(0, 5, new Uint8Array(16)));
    await receiver.flush();

    expect(errors).toHaveLength(1);
  });

  it('does not fire onFileDone or onDone when cancelled on the final chunk', async () => {
    const data = bytes(256);
    const receiver = new TransferReceiver({
      createSink: () => ({ write: () => undefined, close: () => undefined }),
    });
    receiver.setFiles([metaFor(0, 'last.bin', data.byteLength)], 256);
    const channel = wire(receiver);

    let fileDone = false;
    let done = false;
    const sender = new TransferSender({
      channel,
      files: [makeFile(0, 'last.bin', data)],
      chunkSize: 256,
      throttleMs: 0,
      onProgress: () => sender.cancel(),
      onFileDone: () => {
        fileDone = true;
      },
      onDone: () => {
        done = true;
      },
    });
    await sender.start();

    expect(fileDone).toBe(false);
    expect(done).toBe(false);
  });

  it('aborts an async sink if disposed while createSink is pending', async () => {
    let aborted = false;
    let written = false;
    let resolveSink!: (sink: FileSink) => void;
    const receiver = new TransferReceiver({
      createSink: () =>
        new Promise<FileSink>((resolve) => {
          resolveSink = resolve;
        }),
    });
    receiver.setFiles([metaFor(0, 'race.bin', 256)], 256);
    receiver.handleFrame(encodeFrame(0, 0, new Uint8Array(256)));
    await Promise.resolve();

    // Dispose while createSink is still pending.
    receiver.dispose(new Error('cancelled'));
    resolveSink({
      write: () => {
        written = true;
      },
      close: () => undefined,
      abort: () => {
        aborted = true;
      },
    });
    await receiver.flush();

    expect(aborted).toBe(true);
    expect(written).toBe(false);
  });

  it('drains remaining transport buffer down to 2*chunkSize before firing onDone', async () => {
    const chunkSize = 512;
    const data = bytes(chunkSize * 4, 5);
    const store = makeSinkStore();
    const receiver = new TransferReceiver({ createSink: store.createSink });
    let buffered = 0;
    const sleeps: number[] = [];
    const channel: OutboundChannel = {
      send(frame) {
        receiver.handleFrame(frame);
        buffered += frame.byteLength;
      },
      bufferedAmount() {
        buffered = Math.max(0, buffered - 256);
        return buffered;
      },
    };
    receiver.setFiles([metaFor(0, 'drain-end.bin', data.byteLength)], chunkSize);

    let doneBuffered = -1;
    const sender = new TransferSender({
      channel,
      files: [makeFile(0, 'drain-end.bin', data)],
      chunkSize,
      highWaterMark: 4096,
      throttleMs: 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      onDone: () => {
        doneBuffered = buffered;
      },
    });

    await sender.start();
    await receiver.completeTransfer();

    expect(sleeps.length).toBeGreaterThan(0);
    expect(doneBuffered).toBeLessThanOrEqual(chunkSize * 2);
    expect(store.assemble(0)).toEqual(data);
  });

  it('ignores duplicate chunk frames without corrupting file output', async () => {
    const chunkSize = 512;
    const part0 = bytes(512, 1);
    const part1 = bytes(128, 2);
    const store = makeSinkStore();
    const receiver = new TransferReceiver({ createSink: store.createSink });
    receiver.setFiles([metaFor(0, 'dup.bin', 640)], chunkSize);

    receiver.handleFrame(encodeFrame(0, 0, part0));
    receiver.handleFrame(encodeFrame(0, 0, part0)); // duplicate!
    receiver.handleFrame(encodeFrame(0, 1, part1));
    await receiver.completeTransfer();

    const expected = new Uint8Array(640);
    expected.set(part0, 0);
    expected.set(part1, 512);
    expect(store.assemble(0)).toEqual(expected);
  });
});
