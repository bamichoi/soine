// SSE 파서·중계 시험. 위쪽은 직접 조종하는 ReadableStream, 아래쪽은 가짜 sink. 시간 값은 짧게 줄여 실제 타이머로 본다.
import { relaySse, SseParser, type SseSink } from './dandelion-agent-sse';

const ID = '11111111-1111-4111-8111-111111111111';

function upstream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const encoder = new TextEncoder();

  return {
    close: () => controller.close(),
    error: () => controller.error(new Error('broken')),
    send: (text: string) => controller.enqueue(encoder.encode(text)),
    stream,
  };
}

function fakeSink({ blocked = false } = {}) {
  const chunks: string[] = [];
  const closeListeners: (() => void)[] = [];
  let drain: (() => void) | null = null;
  const sink: SseSink & {
    chunks: string[];
    ended: boolean;
    closeFromBrowser: () => void;
    release: () => void;
  } = {
    chunks,
    closed: false,
    closeFromBrowser() {
      this.closed = true;
      for (const listener of closeListeners) {
        listener();
      }
    },
    end() {
      this.ended = true;
      this.closed = true;
    },
    ended: false,
    onClose: (listener) => closeListeners.push(listener),
    release: () => drain?.(),
    waitDrain: () =>
      new Promise<void>((resolve) => {
        drain = resolve;
      }),
    write: (chunk) => {
      chunks.push(chunk);
      return !blocked;
    },
  };

  return sink;
}

function events(chunks: string[]) {
  return chunks
    .filter((chunk) => chunk.startsWith('event:'))
    .map((chunk) => {
      const [, type] = /^event: (.+)$/m.exec(chunk)!;
      const [, data] = /^data: (.+)$/m.exec(chunk)!;
      return { data: JSON.parse(data) as Record<string, unknown>, type };
    });
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('SseParser', () => {
  it('splits events across chunks and line endings', () => {
    const parser = new SseParser();

    expect(parser.push('event: status\r\ndata: {"progress"')).toEqual([]);
    expect(parser.push(':"a"}\r')).toEqual([]);
    expect(parser.push('\n\r\n: ping\n\nevent: done\ndata: {}\ndata: x\n\n')).toEqual([
      { data: '{"progress":"a"}', kind: 'event', type: 'status' },
      { kind: 'comment' },
      { data: '{}\nx', kind: 'event', type: 'done' },
    ]);
  });

  it('drops an event over the size limit and keeps going', () => {
    const parser = new SseParser(64);

    expect(
      parser.push(`event: answer\ndata: ${'x'.repeat(100)}\n\nevent: done\ndata: {}\n\n`),
    ).toEqual([{ kind: 'oversized' }, { data: '{}', kind: 'event', type: 'done' }]);
  });

  it('does not buffer an endless line', () => {
    const parser = new SseParser(64);

    expect(parser.push(`data: ${'x'.repeat(200)}`)).toEqual([]);
    expect(parser.push('\n\n')).toEqual([{ kind: 'oversized' }]);
  });
});

describe('relaySse', () => {
  it('rebuilds events with allowed fields only and ends after done', async () => {
    const up = upstream();
    const sink = fakeSink();
    const abortUpstream = jest.fn();
    const result = relaySse({ abortUpstream, sink, upstream: up.stream });

    up.send(
      `event: snapshot\ndata: {"status":"running","progress":"시작","action_requests":[],"plan":"내부 계획"}\n\n`,
    );
    up.send(`event: tool_call\ndata: {"sql":"SELECT * FROM x"}\n\n`);
    up.send(
      `event: action_request\ndata: {"id":"${ID}","action_name":"예약 확정","action_log_id":"x","status":"pending","source":"recommendation","parameters":{},"recommendation":"r"}\n\n`,
    );
    up.send('event: done\ndata: {"status":"completed"}\n\n');

    await expect(result).resolves.toEqual({ events: 3, reason: 'done' });
    expect(events(sink.chunks)).toEqual([
      { data: { actionRequests: [], progress: '시작', status: 'running' }, type: 'snapshot' },
      {
        data: expect.objectContaining({
          actionName: '예약 확정',
          changes: [],
          id: ID,
          irreversible: false,
          target: null,
        }),
        type: 'action_request',
      },
      { data: { status: 'completed' }, type: 'done' },
    ]);
    const output = sink.chunks.join('');
    expect(output).not.toContain('SELECT');
    expect(output).not.toContain('내부 계획');
    expect(output).not.toContain('action_log_id');
    expect(sink.ended).toBe(true);
    expect(abortUpstream).toHaveBeenCalled();
  });

  it('sends a ping comment while the upstream is alive', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({ abortUpstream: jest.fn(), pingMs: 20, sink, upstream: up.stream });

    await wait(70);
    up.send('event: done\ndata: {"status":"completed"}\n\n');
    await result;

    expect(sink.chunks.filter((chunk) => chunk === ': ping\n\n').length).toBeGreaterThanOrEqual(2);
  });

  it('closes both sides with stream_closed after upstream silence', async () => {
    const up = upstream();
    const sink = fakeSink();
    const abortUpstream = jest.fn();
    const result = relaySse({ abortUpstream, idleMs: 50, pingMs: 1000, sink, upstream: up.stream });

    up.send(': ping\n\n');
    await wait(30);
    up.send(': ping\n\n');

    await expect(result).resolves.toMatchObject({ reason: 'upstream_idle' });
    expect(events(sink.chunks)).toEqual([
      { data: expect.objectContaining({ code: 'stream_closed', reconnect: true }), type: 'error' },
    ]);
    expect(abortUpstream).toHaveBeenCalled();
    expect(sink.ended).toBe(true);
  });

  it('tells the browser to reconnect on upstream stream_closed', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({ abortUpstream: jest.fn(), sink, upstream: up.stream });

    up.send('event: error\ndata: {"code":"stream_closed","message":"10분이 지났습니다"}\n\n');

    await expect(result).resolves.toMatchObject({ reason: 'upstream_closed' });
    expect(events(sink.chunks)).toEqual([
      {
        data: { code: 'stream_closed', message: '연결을 다시 잇습니다.', reconnect: true },
        type: 'error',
      },
    ]);
  });

  it('tells the browser not to reconnect on unauthenticated and reports it', async () => {
    const up = upstream();
    const sink = fakeSink();
    const onAuthFailure = jest.fn();
    const result = relaySse({ abortUpstream: jest.fn(), onAuthFailure, sink, upstream: up.stream });

    up.send('event: error\ndata: {"code":"unauthenticated","message":"키 폐기"}\n\n');

    await expect(result).resolves.toMatchObject({ reason: 'unauthenticated' });
    expect(onAuthFailure).toHaveBeenCalledTimes(1);
    expect(events(sink.chunks)).toEqual([
      {
        data: expect.objectContaining({ code: 'agent_auth_failed', reconnect: false }),
        type: 'error',
      },
    ]);
    expect(sink.chunks.join('')).not.toContain('키 폐기');
  });

  it('passes agent_failed with the user-facing message and waits for done', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({ abortUpstream: jest.fn(), sink, upstream: up.stream });

    up.send('event: error\ndata: {"code":"agent_failed","message":"분석을 중지했습니다."}\n\n');
    up.send('event: done\ndata: {"status":"failed"}\n\n');

    await expect(result).resolves.toMatchObject({ reason: 'done' });
    expect(events(sink.chunks).map((event) => event.data)).toEqual([
      { code: 'agent_failed', message: '분석을 중지했습니다.', reconnect: false },
      { status: 'failed' },
    ]);
  });

  it('asks to reconnect when the upstream ends without done', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({ abortUpstream: jest.fn(), sink, upstream: up.stream });

    up.send('event: status\ndata: {"progress":"조회 중"}\n\n');
    up.close();

    await expect(result).resolves.toMatchObject({ events: 1, reason: 'upstream_ended' });
    expect(events(sink.chunks).at(-1)?.data).toMatchObject({ code: 'stream_closed' });
  });

  it('aborts the upstream as soon as the browser leaves', async () => {
    const up = upstream();
    const sink = fakeSink();
    const abortUpstream = jest.fn();
    const result = relaySse({ abortUpstream, sink, upstream: up.stream });

    sink.closeFromBrowser();

    await expect(result).resolves.toMatchObject({ reason: 'downstream_closed' });
    expect(abortUpstream).toHaveBeenCalledTimes(1);
  });

  it('stops reading while the browser is slow (backpressure)', async () => {
    const up = upstream();
    const sink = fakeSink({ blocked: true });
    const result = relaySse({ abortUpstream: jest.fn(), sink, upstream: up.stream });

    up.send('event: status\ndata: {"progress":"1"}\n\nevent: status\ndata: {"progress":"2"}\n\n');
    await wait(20);
    expect(events(sink.chunks)).toHaveLength(1);

    sink.release();
    await wait(20);
    expect(events(sink.chunks)).toHaveLength(2);

    sink.closeFromBrowser();
    await result;
  });

  it('replaces an oversized event with event_too_large and keeps the stream', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({
      abortUpstream: jest.fn(),
      maxEventBytes: 100,
      sink,
      upstream: up.stream,
    });

    up.send(`event: answer\ndata: {"answer":"${'x'.repeat(500)}"}\n\n`);
    up.send('event: done\ndata: {"status":"completed"}\n\n');

    await expect(result).resolves.toMatchObject({ reason: 'done' });
    expect(events(sink.chunks).map((event) => event.data)).toEqual([
      expect.objectContaining({ code: 'event_too_large', reconnect: false }),
      { status: 'completed' },
    ]);
  });

  it('closes with stream_replaced when pushed out by the connection limit', async () => {
    const up = upstream();
    const sink = fakeSink();
    let kick: () => void = () => undefined;
    const result = relaySse({
      abortUpstream: jest.fn(),
      registerKick: (fn) => {
        kick = fn;
      },
      sink,
      upstream: up.stream,
    });

    kick();

    await expect(result).resolves.toMatchObject({ reason: 'replaced' });
    expect(events(sink.chunks)[0].data).toMatchObject({
      code: 'stream_replaced',
      reconnect: false,
    });
  });

  it('closes when the connection lasts too long', async () => {
    const up = upstream();
    const sink = fakeSink();
    const result = relaySse({
      abortUpstream: jest.fn(),
      maxConnectionMs: 30,
      sink,
      upstream: up.stream,
    });

    await expect(result).resolves.toMatchObject({ reason: 'max_duration' });
    expect(events(sink.chunks)[0].data).toMatchObject({ code: 'stream_closed', reconnect: true });
  });
});
