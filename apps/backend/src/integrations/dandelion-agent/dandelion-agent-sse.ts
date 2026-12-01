// SSE 중계 (ADR-0021 결정 4, 명세 반영 9-1).
// 위쪽(단델리온 GET /runs/{id}/events) 바이트를 이벤트 단위로 나누고, 이벤트마다 허용 필드만 다시 만들어
// 아래쪽(브라우저)에 `event: <종류>\ndata: <JSON 한 줄>\n\n`으로 쓴다. 원본 바이트를 그대로 흘리지 않는다.
// - 아래쪽으로 10초마다 `: ping`
// - 위쪽에서 30초 넘게 아무 바이트도 안 오면 위쪽을 끊고 아래쪽에 stream_closed(다시 붙기)를 보내고 끝낸다
// - 위쪽 error stream_closed → 아래쪽 stream_closed(reconnect: true). 같은 주소로 다시 붙으면 snapshot부터 온다
// - 위쪽 error unauthenticated → 아래쪽 agent_auth_failed(reconnect: false) + 운영 로그
// - 아래쪽이 닫히면 위쪽을 바로 끊는다. 아래쪽 쓰기가 막히면(write false) 위쪽 읽기를 멈춘다(역압)
// 다시 붙기는 브라우저가 한다(서버가 혼자 위쪽에 다시 붙지 않는다).
import type { Response } from 'express';
import {
  SSE_MAX_CONNECTION_MS,
  SSE_MAX_EVENT_BYTES,
  SSE_PING_INTERVAL_MS,
  SSE_UPSTREAM_IDLE_MS,
} from './dandelion-agent-constants';
import { writeAgentLog } from './dandelion-agent-log';
import { sanitizeEvent, TEXT_MAX } from './dandelion-agent-sanitize';

// ─────────────────────────────── 파서 ───────────────────────────────

export type SseItem =
  | { kind: 'event'; type: string; data: string }
  | { kind: 'comment' }
  | { kind: 'oversized' };

/** text/event-stream 파서(WHATWG 규칙의 필요한 부분). id·retry 필드는 쓰지 않는다. */
export class SseParser {
  private buffer = '';
  private type = '';
  private data: string[] = [];
  private size = 0;
  private oversized = false;

  constructor(private readonly maxEventBytes = SSE_MAX_EVENT_BYTES) {}

  push(text: string): SseItem[] {
    this.buffer += text;
    const items: SseItem[] = [];

    for (;;) {
      const index = this.buffer.search(/[\r\n]/);

      if (index < 0) {
        // 줄 끝이 안 온 채 한도를 넘으면 버린다(메모리에 쌓지 않는다).
        if (this.size + this.buffer.length > this.maxEventBytes) {
          this.oversized = true;
          this.buffer = '';
        }

        return items;
      }

      // \r 뒤에 \n이 올 수 있으므로 \r이 끝 글자면 다음 조각을 기다린다.
      if (this.buffer[index] === '\r' && index === this.buffer.length - 1) {
        return items;
      }

      const line = this.buffer.slice(0, index);
      const skip = this.buffer[index] === '\r' && this.buffer[index + 1] === '\n' ? 2 : 1;
      this.buffer = this.buffer.slice(index + skip);
      const item = this.line(line);

      if (item) {
        items.push(item);
      }
    }
  }

  private line(line: string): SseItem | null {
    if (line === '') {
      return this.dispatch();
    }

    if (line.startsWith(':')) {
      return { kind: 'comment' };
    }

    this.size += line.length + 1;

    if (this.size > this.maxEventBytes) {
      this.oversized = true;
      this.data = [];
      return null;
    }

    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);

    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      this.type = value;
    } else if (field === 'data' && !this.oversized) {
      this.data.push(value);
    }

    return null;
  }

  private dispatch(): SseItem | null {
    const item: SseItem | null = this.oversized
      ? { kind: 'oversized' }
      : this.data.length > 0
        ? { data: this.data.join('\n'), kind: 'event', type: this.type || 'message' }
        : null;

    this.type = '';
    this.data = [];
    this.size = 0;
    this.oversized = false;
    return item;
  }
}

// ─────────────────────────────── 아래쪽 ───────────────────────────────

/** 아래쪽 연결. 시험에서 가짜로 바꿀 수 있게 Express 응답을 감싼다. */
export type SseSink = {
  write(chunk: string): boolean;
  /** 쓰기가 다시 가능해지거나 연결이 닫히면 풀린다 */
  waitDrain(): Promise<void>;
  end(): void;
  onClose(listener: () => void): void;
  readonly closed: boolean;
};

export function expressSink(res: Response): SseSink {
  return {
    get closed() {
      return res.writableEnded || res.destroyed;
    },
    end: () => {
      if (!res.writableEnded) {
        res.end();
      }
    },
    onClose: (listener) => {
      res.on('close', listener);
    },
    waitDrain: () =>
      new Promise((resolve) => {
        const done = () => {
          res.off('drain', done);
          res.off('close', done);
          resolve();
        };
        res.on('drain', done);
        res.on('close', done);
      }),
    write: (chunk) => res.write(chunk),
  };
}

/** 아래쪽 SSE 응답 헤더 (ADR-0021 4-1, 4-2). 프록시가 모아 두지 않게 한다. */
export const SSE_RESPONSE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-transform',
  'Content-Type': 'text/event-stream; charset=utf-8',
  'X-Accel-Buffering': 'no',
};

/**
 * 아래쪽 error 이벤트 code (soine 계약).
 * - agent_failed: 실행 실패(중지 포함). 뒤에 done이 온다. message는 단델리온의 사용자용 문장
 * - stream_closed: 연결만 닫힘(10분, 무활동, 서버 재시작). 같은 주소로 바로 다시 붙는다
 * - agent_auth_failed: 키 폐기·연동 꺼짐. 다시 붙지 않는다
 * - stream_replaced: 같은 직원의 연결이 한도(3개)를 넘어 가장 오래된 이 연결을 닫음. 자동으로 다시 붙지 않는다
 * - event_too_large: 이벤트 하나가 너무 커서 버림. 연결은 계속된다
 */
export type RelayErrorCode =
  | 'agent_failed'
  | 'stream_closed'
  | 'agent_auth_failed'
  | 'stream_replaced'
  | 'event_too_large';

const RELAY_ERROR_MESSAGES: Record<RelayErrorCode, string> = {
  /* biome-ignore-start lint/style/useNamingConvention: 오류 code를 그대로 키로 쓴다. */
  agent_auth_failed: '지금은 에이전트를 쓸 수 없습니다. 운영 담당자에게 알려 주세요.',
  agent_failed: '답을 만들지 못했습니다.',
  event_too_large: '내용이 너무 커서 일부를 보여 주지 못했습니다.',
  stream_closed: '연결을 다시 잇습니다.',
  stream_replaced: '다른 창에서 이 대화를 열어 연결을 닫았습니다.',
  /* biome-ignore-end lint/style/useNamingConvention: 위와 같음 */
};

const RECONNECT: Record<RelayErrorCode, boolean> = {
  /* biome-ignore-start lint/style/useNamingConvention: 위와 같음 */
  agent_auth_failed: false,
  agent_failed: false,
  event_too_large: false,
  stream_closed: true,
  stream_replaced: false,
  /* biome-ignore-end lint/style/useNamingConvention: 위와 같음 */
};

export function formatSseEvent(type: string, data: unknown): string {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function relayError(code: RelayErrorCode, message?: string | null): string {
  return formatSseEvent('error', {
    code,
    message: message?.slice(0, TEXT_MAX) || RELAY_ERROR_MESSAGES[code],
    reconnect: RECONNECT[code],
  });
}

// ─────────────────────────────── 중계 ───────────────────────────────

export type RelayEndReason =
  | 'done'
  | 'downstream_closed'
  | 'upstream_closed'
  | 'upstream_ended'
  | 'upstream_idle'
  | 'upstream_error'
  | 'unauthenticated'
  | 'max_duration'
  | 'replaced';

export type RelayOptions = {
  upstream: ReadableStream<Uint8Array>;
  abortUpstream: () => void;
  sink: SseSink;
  /** 위쪽 unauthenticated 이벤트(키 폐기·연동 꺼짐) */
  onAuthFailure?: () => void;
  /** 연결 한도에서 이 연결을 밀어낼 함수를 받는다 */
  registerKick?: (kick: () => void) => void;
  pingMs?: number;
  idleMs?: number;
  maxConnectionMs?: number;
  maxEventBytes?: number;
};

export type RelayResult = { reason: RelayEndReason; events: number };

type UpstreamError = { code: string | null; message: string | null };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function upstreamError(data: unknown): UpstreamError {
  const source = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  return {
    code: typeof source.code === 'string' ? source.code : null,
    message: typeof source.message === 'string' ? source.message : null,
  };
}

/** 위쪽 스트림을 아래쪽으로 중계한다. 어느 쪽이든 끝나면 둘 다 정리하고 끝난 이유를 돌려준다. */
export function relaySse(options: RelayOptions): Promise<RelayResult> {
  const pingMs = options.pingMs ?? SSE_PING_INTERVAL_MS;
  const idleMs = options.idleMs ?? SSE_UPSTREAM_IDLE_MS;
  const maxMs = options.maxConnectionMs ?? SSE_MAX_CONNECTION_MS;
  const { sink } = options;
  const reader = options.upstream.getReader();
  const parser = new SseParser(options.maxEventBytes);
  const decoder = new TextDecoder();
  let events = 0;
  let finished = false;
  let idleTimer: NodeJS.Timeout | undefined;
  let resolveResult: (result: RelayResult) => void = () => undefined;
  const result = new Promise<RelayResult>((resolve) => {
    resolveResult = resolve;
  });

  const finish = (reason: RelayEndReason, lastChunk?: string) => {
    if (finished) {
      return;
    }

    finished = true;
    clearInterval(pingTimer);
    clearTimeout(idleTimer);
    clearTimeout(maxTimer);

    if (lastChunk && !sink.closed) {
      sink.write(lastChunk);
    }

    sink.end();
    options.abortUpstream();
    reader.cancel().catch(() => undefined);
    resolveResult({ events, reason });
  };

  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => finish('upstream_idle', relayError('stream_closed')), idleMs);
  };

  const pingTimer = setInterval(() => {
    if (!sink.closed) {
      sink.write(': ping\n\n');
    }
  }, pingMs);
  const maxTimer = setTimeout(() => finish('max_duration', relayError('stream_closed')), maxMs);

  sink.onClose(() => finish('downstream_closed'));
  options.registerKick?.(() => finish('replaced', relayError('stream_replaced')));
  resetIdle();

  /** 위쪽 error 이벤트. 끝내야 하면 true. */
  const handleError = (data: unknown): boolean => {
    const error = upstreamError(data);

    if (error.code === 'agent_failed') {
      // 실행 실패. 단델리온 message는 사용자용 한국어 문장(명세). 뒤에 done이 온다.
      sink.write(relayError('agent_failed', error.message));
      return false;
    }

    if (error.code === 'unauthenticated') {
      options.onAuthFailure?.();
      finish('unauthenticated', relayError('agent_auth_failed'));
      return true;
    }

    // stream_closed와 모르는 code: 연결만 닫힌 것으로 보고 다시 붙게 한다.
    finish('upstream_closed', relayError('stream_closed'));
    return true;
  };

  /** 이벤트 하나를 처리한다. 끝내야 하면 true. */
  const handle = async (item: SseItem): Promise<boolean> => {
    if (item.kind === 'comment') {
      return false;
    }

    if (item.kind === 'oversized') {
      sink.write(relayError('event_too_large'));
      return false;
    }

    const data = parseJson(item.data);

    if (item.type === 'error') {
      return handleError(data);
    }

    const sanitized = sanitizeEvent(item.type, data);

    if (!sanitized) {
      writeAgentLog('dandelion_agent.event_dropped', { reason: item.type.slice(0, 40) });
      return false;
    }

    events += 1;

    if (!sink.write(formatSseEvent(item.type, sanitized))) {
      await sink.waitDrain();
    }

    if (item.type === 'done') {
      finish('done');
      return true;
    }

    return false;
  };

  /** 위쪽 조각 하나. 읽기 실패·끝이면 정리하고 null. */
  const read = async (): Promise<Uint8Array | null> => {
    try {
      const chunk = await reader.read();

      if (chunk.done && !finished) {
        // done 없이 끝남: 다시 붙으면 snapshot부터 이어 받는다.
        finish('upstream_ended', relayError('stream_closed'));
      }

      return chunk.done || finished ? null : chunk.value;
    } catch {
      finish('upstream_error', relayError('stream_closed'));
      return null;
    }
  };

  const pump = async () => {
    for (let value = await read(); value !== null; value = await read()) {
      resetIdle();

      for (const item of parser.push(decoder.decode(value, { stream: true }))) {
        if (finished || (await handle(item))) {
          return;
        }
      }
    }
  };

  void pump();
  return result;
}
