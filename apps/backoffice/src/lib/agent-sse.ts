// 실행 이벤트 스트림 읽기 (ADR-0021 4-3, 9-1, docs/design/agent-chat.md 6절).
// 브라우저는 EventSource 대신 fetch + ReadableStream으로 읽는다(상태 코드를 보고, 30초 감시를 직접 한다).
// 이 파일은 파서와 "다시 붙을지" 판단만 둔다. 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).
import type { AgentStreamEvent } from './agent-types';

// ─────────────────────────────── 파서 ───────────────────────────────

export type SseItem = { kind: 'event'; type: string; data: string } | { kind: 'comment' };

/**
 * text/event-stream 파서(WHATWG 규칙 중 필요한 부분). 조각이 줄 중간에서 잘려 와도 다음 조각과 이어 읽는다.
 * id·retry 필드는 쓰지 않는다(명세: Last-Event-ID 없음, 언제나 snapshot부터).
 */
export class SseParser {
  private buffer = '';
  private type = '';
  private data: string[] = [];

  push(text: string): SseItem[] {
    this.buffer += text;
    const items: SseItem[] = [];

    for (;;) {
      const index = this.buffer.search(/[\r\n]/);

      if (index < 0) {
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

    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);

    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'event') {
      this.type = value;
    } else if (field === 'data') {
      this.data.push(value);
    }

    return null;
  }

  private dispatch(): SseItem | null {
    const item: SseItem | null =
      this.data.length > 0
        ? { data: this.data.join('\n'), kind: 'event', type: this.type || 'message' }
        : null;
    this.type = '';
    this.data = [];
    return item;
  }
}

const KNOWN_EVENTS = new Set([
  'snapshot',
  'status',
  'query',
  'action_request',
  'clarification',
  'answer',
  'done',
  'error',
]);

/** 파서가 낸 이벤트를 화면 이벤트로. 모르는 종류·깨진 JSON은 null(버린다). */
export function toStreamEvent(item: SseItem): AgentStreamEvent | null {
  if (item.kind !== 'event' || !KNOWN_EVENTS.has(item.type)) {
    return null;
  }

  try {
    const data = JSON.parse(item.data) as unknown;

    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return null;
    }

    return { data, type: item.type } as AgentStreamEvent;
  } catch {
    return null;
  }
}

// ─────────────────────────────── 다시 붙기 ───────────────────────────────

/** 이만큼 아무것도(ping 포함) 안 오면 끊긴 것으로 본다(명세 30초). */
export const STREAM_IDLE_MS = 30_000;

/** 다시 붙는 간격. 최대 6번(ADR-0021 4-3: 1·2·4·8·15초, 최대 15초). */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000, 15_000] as const;

/** attempt번째(0부터) 다시 붙기 전 기다릴 시간. 다 썼으면 null(→ "다시 연결" 버튼). */
export function reconnectDelay(attempt: number, retryAfterSeconds: number | null = null) {
  const delay = RECONNECT_DELAYS_MS[attempt];

  if (delay === undefined) {
    return null;
  }

  return retryAfterSeconds === null ? delay : Math.max(delay, retryAfterSeconds * 1000);
}

/**
 * 스트림 안 error 이벤트를 받았을 때 할 일.
 * - reconnect-silent: 띠 없이 같은 주소로 바로 다시 붙는다(stream_closed: 10분마다 오는 정상 닫힘)
 * - unavailable: 다시 붙지 않고 "지금은 에이전트를 쓸 수 없어요"(agent_auth_failed)
 * - replaced: 다시 붙지 않는다. 다른 창이 연결을 가져감(stream_replaced)
 * - reload-detail: 연결은 그대로 두고 대화 상세를 다시 읽는다(event_too_large)
 * - turn-error: 그 차례 끝에 오류. 연결은 그대로(뒤에 done이 온다, agent_failed)
 */
export type StreamErrorAction =
  | 'reconnect-silent'
  | 'unavailable'
  | 'replaced'
  | 'reload-detail'
  | 'turn-error';

export function streamErrorAction(code: string, reconnect: boolean): StreamErrorAction {
  switch (code) {
    case 'stream_closed':
      return 'reconnect-silent';
    case 'agent_auth_failed':
      return 'unavailable';
    case 'stream_replaced':
      return 'replaced';
    case 'event_too_large':
      return 'reload-detail';
    case 'agent_failed':
      return 'turn-error';
    default:
      // 모르는 code: 서버가 알려 준 reconnect를 따른다.
      return reconnect ? 'reconnect-silent' : 'turn-error';
  }
}

/**
 * 연결 자체가 실패했을 때(SSE 헤더 전 JSON 오류, 네트워크 오류) 할 일.
 * - retry: 간격을 두고 다시 붙는다(네트워크, 5xx, 429, 503 agent_busy)
 * - session: soine 로그인 만료
 * - unavailable: 키 없음·키 거절
 * - stop: 다시 붙지 않는다(400·403·404 등 4xx)
 */
export type ConnectFailureAction = 'retry' | 'session' | 'unavailable' | 'stop';

export function connectFailureAction(status: number, code: string | null): ConnectFailureAction {
  if (code === 'agent_unavailable' || code === 'agent_auth_failed') {
    return 'unavailable';
  }

  if (status === 401) {
    return 'session';
  }

  if (status === 0 || status === 429 || status >= 500) {
    return 'retry';
  }

  return 'stop';
}

/** 연결이 닫혔을 때: done(또는 끝내는 error) 없이 닫혔으면 다시 붙는다. */
export function shouldReconnectOnClose(sawTerminal: boolean): boolean {
  return !sawTerminal;
}
