'use client';

import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import type { AdminService } from '@/lib/admin-auth-api';
import { runEventsUrl } from '@/lib/agent-api';
import { toAgentApiError } from '@/lib/agent-errors';
import {
  connectFailureAction,
  reconnectDelay,
  SseParser,
  STREAM_IDLE_MS,
  shouldReconnectOnClose,
  streamErrorAction,
  toStreamEvent,
} from '@/lib/agent-sse';
import type { AgentStreamEvent } from '@/lib/agent-types';

// 실행 이벤트 스트림 연결 (ADR-0021 4-3, docs/design/agent-chat.md 6절).
// fetch + ReadableStream으로 읽고, 30초 동안 아무것도(ping 포함) 안 오거나 done 없이 닫히면 같은 주소로 다시 붙는다.
// 간격 1·2·4·8·15·15초, 최대 6번. 그래도 안 되면 'failed'(→ "다시 연결" 버튼).
// stream_closed(10분마다 정상 닫힘)는 띠 없이 바로 다시 붙는다. 다시 붙으면 snapshot부터 온다.

/** 연결 띠 상태. idle·connected는 띠가 없다. */
export type AgentConnection =
  | { kind: 'idle' }
  | { kind: 'connected' }
  | { kind: 'reconnecting' }
  | { kind: 'reconnected' }
  | { kind: 'failed'; reason: 'network' | 'replaced' };

export type AgentStreamHandlers = {
  /** snapshot·status·query·action_request·clarification·answer·done */
  onEvent: (runId: string, event: AgentStreamEvent) => void;
  /** 실행 실패(agent_failed). 뒤에 done이 온다 */
  onTurnError: (runId: string) => void;
  /** 키 없음·키 거절 */
  onUnavailable: () => void;
  /** soine 로그인 만료 */
  onSessionExpired: () => void;
  /** 이벤트 하나가 너무 커서 버려짐 → 대화 상세를 다시 읽는다 */
  onReloadDetail: () => void;
  /** 다시 붙지 않고 끝남(400·403·404 등) */
  onGiveUp: (runId: string) => void;
};

type Session = {
  runId: string;
  controller: AbortController | null;
  timer: ReturnType<typeof setTimeout> | null;
  attempt: number;
  disposed: boolean;
};

/** 한 번 연결해서 끝날 때까지 읽은 결과 */
type ReadResult =
  | { kind: 'ended' }
  | { kind: 'reconnect'; silent: boolean; retryAfter: number | null }
  | { kind: 'stop' };

/** 화면 상태를 바꾸는 곳(모두 고정 값) */
type StreamContext = {
  service: AdminService;
  handlers: { current: AgentStreamHandlers };
  setConnection: Dispatch<SetStateAction<AgentConnection>>;
  setActiveRunId: Dispatch<SetStateAction<string | null>>;
  reconnectedTimer: { current: ReturnType<typeof setTimeout> | null };
};

function dispose(session: Session | null) {
  if (!session) {
    return;
  }

  session.disposed = true;
  session.controller?.abort();

  if (session.timer) {
    clearTimeout(session.timer);
  }
}

async function connectFailure(
  ctx: StreamContext,
  response: Response,
  session: Session,
): Promise<ReadResult> {
  const error = await toAgentApiError(response);
  const action = connectFailureAction(error.status, error.code);

  if (action === 'retry') {
    return { kind: 'reconnect', retryAfter: error.retryAfter, silent: false };
  }

  if (action === 'session') {
    ctx.handlers.current.onSessionExpired();
  } else if (action === 'unavailable') {
    ctx.handlers.current.onUnavailable();
  } else {
    ctx.handlers.current.onGiveUp(session.runId);
  }

  ctx.setConnection({ kind: 'idle' });
  return { kind: 'stop' };
}

function markConnected(ctx: StreamContext, session: Session) {
  if (session.attempt > 0) {
    ctx.setConnection({ kind: 'reconnected' });

    if (ctx.reconnectedTimer.current) {
      clearTimeout(ctx.reconnectedTimer.current);
    }

    // "다시 연결됐어요." 띠는 3초 뒤 사라진다.
    ctx.reconnectedTimer.current = setTimeout(() => {
      ctx.setConnection((current) =>
        current.kind === 'reconnected' ? { kind: 'connected' } : current,
      );
    }, 3000);
  } else {
    ctx.setConnection((current) =>
      current.kind === 'reconnected' ? current : { kind: 'connected' },
    );
  }

  session.attempt = 0;
}

/** 이벤트 하나. 연결을 끝내야 하면 결과, done이면 'terminal', 계속이면 null */
function handleEvent(
  ctx: StreamContext,
  event: AgentStreamEvent,
  session: Session,
): ReadResult | 'terminal' | null {
  const handlers = ctx.handlers.current;

  if (event.type !== 'error') {
    handlers.onEvent(session.runId, event);
    return event.type === 'done' ? 'terminal' : null;
  }

  switch (streamErrorAction(event.data.code, event.data.reconnect)) {
    case 'reconnect-silent':
      return { kind: 'reconnect', retryAfter: null, silent: true };
    case 'unavailable':
      handlers.onUnavailable();
      ctx.setConnection({ kind: 'idle' });
      return { kind: 'stop' };
    case 'replaced':
      ctx.setConnection({ kind: 'failed', reason: 'replaced' });
      return { kind: 'stop' };
    case 'reload-detail':
      handlers.onReloadDetail();
      return null;
    default:
      handlers.onTurnError(session.runId);
      return null;
  }
}

/** 조각 하나의 이벤트들. 연결을 끝내야 하면 결과, done을 봤으면 'terminal', 아니면 null */
function handleChunk(
  ctx: StreamContext,
  parser: SseParser,
  text: string,
  session: Session,
): ReadResult | 'terminal' | null {
  let outcome: ReadResult | 'terminal' | null = null;

  for (const item of parser.push(text)) {
    const event = toStreamEvent(item);
    const result = event && !session.disposed ? handleEvent(ctx, event, session) : null;

    if (result && result !== 'terminal') {
      return result;
    }

    outcome = result ?? outcome;
  }

  return outcome;
}

async function readBody(
  ctx: StreamContext,
  body: ReadableStream<Uint8Array>,
  session: Session,
  resetIdle: () => void,
): Promise<ReadResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let sawTerminal = false;

  for (;;) {
    const chunk = await reader.read();

    if (chunk.done || session.disposed) {
      break;
    }

    resetIdle();
    const outcome = handleChunk(
      ctx,
      parser,
      decoder.decode(chunk.value, { stream: true }),
      session,
    );

    if (outcome === 'terminal') {
      sawTerminal = true;
    } else if (outcome) {
      reader.cancel().catch(() => undefined);
      return outcome;
    }
  }

  if (session.disposed) {
    return { kind: 'stop' };
  }

  return shouldReconnectOnClose(sawTerminal)
    ? { kind: 'reconnect', retryAfter: null, silent: false }
    : { kind: 'ended' };
}

/** 연결 하나를 열어 끝날 때까지 읽는다. */
async function readOnce(ctx: StreamContext, session: Session): Promise<ReadResult> {
  const controller = new AbortController();
  session.controller = controller;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const resetIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
    }

    // 30초 무수신이면 끊고 다시 붙는다.
    idleTimer = setTimeout(() => controller.abort(), STREAM_IDLE_MS);
  };

  try {
    resetIdle();
    const response = await fetch(runEventsUrl(ctx.service, session.runId), {
      cache: 'no-store',
      credentials: 'include',
      headers: [['Accept', 'text/event-stream']],
      signal: controller.signal,
    });

    if (!response.ok || !response.body) {
      return await connectFailure(ctx, response, session);
    }

    markConnected(ctx, session);
    return await readBody(ctx, response.body, session, resetIdle);
  } catch {
    // 네트워크 오류, 30초 무수신(abort). 끊은 쪽이 화면이면(disposed) 그냥 끝낸다.
    return session.disposed
      ? { kind: 'stop' }
      : { kind: 'reconnect', retryAfter: null, silent: false };
  } finally {
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
  }
}

function wait(session: Session, delay: number): Promise<boolean> {
  return new Promise((resolve) => {
    session.timer = setTimeout(() => resolve(!session.disposed), delay);
  });
}

async function runSession(ctx: StreamContext, session: Session) {
  for (;;) {
    const result = await readOnce(ctx, session);

    if (session.disposed || result.kind === 'stop') {
      return;
    }

    if (result.kind === 'ended') {
      ctx.setConnection((current) => (current.kind === 'reconnected' ? current : { kind: 'idle' }));
      ctx.setActiveRunId((current) => (current === session.runId ? null : current));
      return;
    }

    // 10분마다 오는 stream_closed: 띠 없이 바로 다시 붙는다.
    if (result.silent) {
      continue;
    }

    const delay = reconnectDelay(session.attempt, result.retryAfter);

    if (delay === null) {
      ctx.setConnection({ kind: 'failed', reason: 'network' });
      return;
    }

    session.attempt += 1;
    ctx.setConnection({ kind: 'reconnecting' });

    if (!(await wait(session, delay))) {
      return;
    }
  }
}

export function useAgentStream(service: AdminService, handlers: AgentStreamHandlers) {
  const [connection, setConnection] = useState<AgentConnection>({ kind: 'idle' });
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const handlersRef = useRef(handlers);
  const sessionRef = useRef<Session | null>(null);
  const reconnectedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ctxRef = useRef<StreamContext>({
    handlers: handlersRef,
    reconnectedTimer: reconnectedTimerRef,
    service,
    setActiveRunId,
    setConnection,
  });

  useEffect(() => {
    handlersRef.current = handlers;
    ctxRef.current.service = service;
  });

  // 화면을 떠나면 연결을 끊는다.
  useEffect(
    () => () => {
      dispose(sessionRef.current);

      if (reconnectedTimerRef.current) {
        clearTimeout(reconnectedTimerRef.current);
      }
    },
    [],
  );

  const controls = useRef({
    /** 그 실행의 이벤트를 받기 시작한다. 이전 연결은 끊는다. attempt>0이면 붙었을 때 "다시 연결됐어요." */
    connect(runId: string, attempt = 0) {
      dispose(sessionRef.current);
      const session: Session = { attempt, controller: null, disposed: false, runId, timer: null };
      sessionRef.current = session;
      setActiveRunId(runId);

      if (attempt > 0) {
        setConnection({ kind: 'reconnecting' });
      }

      void runSession(ctxRef.current, session);
    },
    /** 연결을 끊는다(대화 바꾸기, 중지). */
    disconnect() {
      dispose(sessionRef.current);
      sessionRef.current = null;
      setActiveRunId(null);
      setConnection({ kind: 'idle' });
    },
    /** "다시 연결" 버튼. 붙으면 "다시 연결됐어요." 띠가 뜬다 */
    retry() {
      const runId = sessionRef.current?.runId;

      if (runId) {
        controls.current.connect(runId, 1);
      }
    },
  });

  return { activeRunId, connection, ...controls.current };
}
