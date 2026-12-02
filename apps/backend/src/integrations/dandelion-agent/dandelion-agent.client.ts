// 단델리온 외부 API HTTP 클라이언트 (ADR-0021 1-3, 3-4, 3-5, 8). // 사람이 확정해야 함: 인증 키 사용·401 재시도.
// - 키는 컨트롤러 상수 서비스로 고른다. Authorization 헤더는 이 파일 안에서만 붙인다.
// - 요청 헤더는 매번 새로 만든다(브라우저 헤더를 복사하지 않는다). 직원 헤더는 세션 값(buildActorHeaders).
// - 401이면 이전 키가 있을 때만 한 번 같은 요청(같은 Idempotency-Key)을 이전 키로 다시 보낸다.
// - GET만 429에서 Retry-After(최대 10초)만큼 기다렸다 한 번 다시. POST는 자동 재시도하지 않는다.
// - 시간 한도는 호출마다 정할 수 있다(기본 10초, 지표 자동 생성만 30초, ADR-0023 2).
// - 리다이렉트는 따라가지 않는다(키가 다른 주소로 새지 않게). 3xx는 502.
// - 키·주소·헤더·fetch 오류 객체는 로그·오류·응답에 넣지 않는다.
import { Inject, Injectable } from '@nestjs/common';
import type { AdminService } from '../../admin-session/admin-service';
import { type AgentActor, buildActorHeaders } from './dandelion-agent-actor';
import { type DandelionAgentConfig, isAgentAvailable } from './dandelion-agent-config';
import {
  AGENT_AUTH_FAILED_LOG_INTERVAL_MS,
  AGENT_GET_RETRY_MAX_WAIT_MS,
  AGENT_MAX_RESPONSE_BYTES,
  AGENT_REQUEST_TIMEOUT_MS,
} from './dandelion-agent-constants';
import { AgentError, mapUpstreamError, parseRetryAfter } from './dandelion-agent-errors';
import { writeAgentLog } from './dandelion-agent-log';

export const DANDELION_AGENT_CONFIG = Symbol('DANDELION_AGENT_CONFIG');
export const DANDELION_AGENT_FETCH = Symbol('DANDELION_AGENT_FETCH');
export const DANDELION_AGENT_SLEEP = Symbol('DANDELION_AGENT_SLEEP');
export const DANDELION_AGENT_CLOCK = Symbol('DANDELION_AGENT_CLOCK');

export type AgentFetch = (url: string, init: RequestInit) => Promise<Response>;
export type AgentSleep = (ms: number) => Promise<void>;

export const defaultSleep: AgentSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export type AgentCall = {
  service: AdminService;
  actor: AgentActor;
  /** 로그용 동작 이름(예: conversations.create) */
  op: string;
  method: 'GET' | 'POST';
  /** BASE_URL 뒤에 붙는 경로. agentPath()로 만든다. */
  path: string;
  /** 허용 목록을 거친 쿼리만 */
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  idempotencyKey?: string;
  /** 이 호출의 시간 한도(연결·응답 전체). 없으면 AGENT_REQUEST_TIMEOUT_MS(10초) */
  timeoutMs?: number;
  /**
   * 호출별 오류 대응(후속 평가, ADR-0023 8). null을 돌려주면 mapUpstreamError로 넘긴다.
   * 이 값이 있는 호출은 단델리온 400의 code를 로그에 남긴다(본문·message는 남기지 않는다).
   */
  mapError?: (status: number, code: string | null) => AgentError | null;
};

export type AgentJsonResult = {
  status: number;
  body: unknown;
  /** 단델리온이 같은 멱등 키의 저장된 응답을 돌려줬는지(Idempotent-Replayed: true) */
  replayed: boolean;
};

export type AgentStreamResult = {
  response: Response;
  /** 위쪽 연결을 끊는다(아래쪽이 닫혔을 때 등) */
  abort: () => void;
};

/** 경로 조각을 인코딩해 잇는다. agentPath('runs', id, 'events') → /runs/<id>/events */
export function agentPath(...segments: string[]): string {
  return `/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
}

/** 단델리온 오류 본문의 code(명세 목록의 짧은 영문). 형식이 다르면 null. */
export function upstreamErrorCode(body: unknown): string | null {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' && /^[a-z_]{1,40}$/.test(code) ? code : null;
}

class UpstreamTimeout extends Error {}

type Attempt = {
  response: Response;
  /** 시간 한도 타이머를 멈춘다(SSE는 헤더를 받은 뒤 멈춘다) */
  clearTimer: () => void;
  controller: AbortController;
  timedOut: () => boolean;
};

@Injectable()
export class DandelionAgentClient {
  private readonly lastAuthFailureLogAt = new Map<AdminService, number>();

  constructor(
    @Inject(DANDELION_AGENT_CONFIG) private readonly config: DandelionAgentConfig,
    @Inject(DANDELION_AGENT_FETCH) private readonly fetchFn: AgentFetch,
    @Inject(DANDELION_AGENT_SLEEP) private readonly sleep: AgentSleep,
    @Inject(DANDELION_AGENT_CLOCK) private readonly now: () => number,
  ) {}

  isAvailable(service: AdminService): boolean {
    return isAgentAvailable(this.config, service);
  }

  /** JSON 응답 호출. 2xx가 아니면 AgentError를 던진다. */
  async json(call: AgentCall): Promise<AgentJsonResult> {
    const first = await this.jsonOnce(call);

    if (first.kind === 'ok') {
      return first.result;
    }

    const error = first.error;

    // GET만 429 자동 재시도 1회(ADR-0021 8-1). Retry-After가 10초보다 길면 기다리지 않는다.
    if (call.method === 'GET' && error.status === 429) {
      const waitMs = (error.retryAfterSeconds ?? 1) * 1000;

      if (waitMs <= AGENT_GET_RETRY_MAX_WAIT_MS) {
        await this.sleep(waitMs);
        const second = await this.jsonOnce(call);

        if (second.kind === 'ok') {
          return second.result;
        }

        throw second.error;
      }
    }

    throw error;
  }

  /**
   * SSE 연결. 응답 헤더까지만 10초 한도. 200이 아니면 AgentError를 던진다(이때 아래쪽은 JSON 오류로 끝낸다).
   * signal: 아래쪽이 먼저 닫히면 연결 중인 위쪽도 끊는다.
   */
  async openStream(call: AgentCall, signal?: AbortSignal): Promise<AgentStreamResult> {
    const { attempt } = await this.send(call, 'text/event-stream', signal);
    const { response } = attempt;

    if (response.status !== 200 || !response.body) {
      // 오류 본문은 시간 한도 안에서 읽는다.
      const body = await readLimitedJson(response, attempt).catch(() => null);
      attempt.clearTimer();
      throw mapUpstreamError(
        response.status,
        upstreamErrorCode(body),
        parseRetryAfter(response.headers.get('retry-after')),
      );
    }

    // 헤더를 받았으므로 연결 한도 타이머를 멈춘다. 그 뒤 무활동 감시는 SSE 중계가 한다.
    attempt.clearTimer();
    return { abort: () => attempt.controller.abort(), response };
  }

  /** SSE 안에서 unauthenticated(키 폐기·연동 꺼짐)를 받았을 때 운영 로그(10분에 한 번). */
  reportAuthFailure(service: AdminService, op: string, code: string | null): void {
    const now = this.now();
    const last = this.lastAuthFailureLogAt.get(service);

    if (last !== undefined && now - last < AGENT_AUTH_FAILED_LOG_INTERVAL_MS) {
      return;
    }

    this.lastAuthFailureLogAt.set(service, now);
    writeAgentLog('dandelion_agent.auth_failed', {
      code: code ?? undefined,
      op,
      service,
      status: 401,
    });
  }

  private async jsonOnce(
    call: AgentCall,
  ): Promise<{ kind: 'ok'; result: AgentJsonResult } | { kind: 'error'; error: AgentError }> {
    const { attempt } = await this.send(call, 'application/json');

    try {
      const body = await readLimitedJson(attempt.response, attempt);
      const { status, headers } = attempt.response;

      if (status >= 200 && status < 300) {
        return {
          kind: 'ok',
          result: { body, replayed: headers.get('idempotent-replayed') === 'true', status },
        };
      }

      const code = upstreamErrorCode(body);

      if (call.mapError && status === 400) {
        writeAgentLog('dandelion_agent.invalid_request', {
          code: code ?? undefined,
          op: call.op,
          service: call.service,
        });
      }

      return {
        error:
          call.mapError?.(status, code) ??
          mapUpstreamError(status, code, parseRetryAfter(headers.get('retry-after'))),
        kind: 'error',
      };
    } catch (error) {
      if (error instanceof AgentError) {
        throw error;
      }

      const timedOut = attempt.timedOut() || error instanceof UpstreamTimeout;
      writeAgentLog('dandelion_agent.call_failed', {
        adminId: call.actor.id,
        op: call.op,
        reason: timedOut ? 'timeout' : 'body',
        service: call.service,
      });
      throw new AgentError(timedOut ? 'agent_timeout' : 'agent_upstream_error');
    } finally {
      attempt.clearTimer();
    }
  }

  /**
   * 현재 키로 보내고, 401이면 이전 키로 한 번 더(있을 때만). 두 번 다 401이면 agent_auth_failed.
   * 응답 본문은 읽지 않은 채 돌려준다(401 본문만 읽고 버린다).
   */
  private async send(
    call: AgentCall,
    accept: string,
    signal?: AbortSignal,
  ): Promise<{ attempt: Attempt; slot: number }> {
    const keys = this.config.keys[call.service];

    if (!this.isAvailable(call.service) || !keys) {
      throw new AgentError('agent_unavailable');
    }

    let lastCode: string | null = null;

    for (let slot = 0; slot < keys.length && slot < 2; slot += 1) {
      const startedAt = this.now();
      const attempt = await this.attempt(call, keys[slot], accept, signal);
      const { status, headers } = attempt.response;

      writeAgentLog('dandelion_agent.call', {
        adminId: call.actor.id,
        durationMs: Math.max(0, this.now() - startedAt),
        op: call.op,
        service: call.service,
        slot,
        status,
        upstreamRequestId: headers.get('x-request-id') ?? undefined,
      });

      if (status === 401) {
        lastCode = upstreamErrorCode(
          await readLimitedJson(attempt.response, attempt).catch(() => null),
        );
        attempt.clearTimer();
        continue;
      }

      // 사람이 확정해야 함: 이전 키로 성공하면 교체가 덜 끝난 것. 값은 남기지 않는다.
      if (slot > 0) {
        writeAgentLog('dandelion_agent.key_fallback', { op: call.op, service: call.service, slot });
      }

      return { attempt, slot };
    }

    this.reportAuthFailure(call.service, call.op, lastCode);
    throw new AgentError('agent_auth_failed');
  }

  private async attempt(
    call: AgentCall,
    key: string,
    accept: string,
    signal?: AbortSignal,
  ): Promise<Attempt> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, call.timeoutMs ?? AGENT_REQUEST_TIMEOUT_MS);
    const onOuterAbort = () => controller.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    const clearTimer = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
    };

    try {
      const response = await this.fetchFn(this.buildUrl(call), {
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        headers: this.buildHeaders(call, key, accept),
        method: call.method,
        redirect: 'manual',
        signal: controller.signal,
      });

      // 리다이렉트는 따라가지 않는다.
      if (response.status >= 300 && response.status < 400) {
        clearTimer();
        await response.body?.cancel().catch(() => undefined);
        writeAgentLog('dandelion_agent.call_failed', {
          op: call.op,
          reason: 'redirect',
          service: call.service,
          status: response.status,
        });
        throw new AgentError('agent_upstream_error');
      }

      return { clearTimer, controller, response, timedOut: () => timedOut };
    } catch (error) {
      clearTimer();

      if (error instanceof AgentError) {
        throw error;
      }

      // fetch 오류 객체(주소가 들어 있을 수 있음)는 남기지 않는다.
      writeAgentLog('dandelion_agent.call_failed', {
        adminId: call.actor.id,
        op: call.op,
        reason: timedOut ? 'timeout' : 'network',
        service: call.service,
      });
      throw new AgentError(timedOut ? 'agent_timeout' : 'agent_upstream_error');
    }
  }

  private buildUrl(call: AgentCall): string {
    const query = new URLSearchParams();

    for (const [name, value] of Object.entries(call.query ?? {})) {
      if (value !== undefined) {
        query.set(name, String(value));
      }
    }

    const search = query.toString();
    return `${this.config.baseUrl}${call.path}${search ? `?${search}` : ''}`;
  }

  private buildHeaders(call: AgentCall, key: string, accept: string): Record<string, string> {
    const headers: Record<string, string> = {
      ...buildActorHeaders(call.actor),
      accept,
      // 키는 여기서만 헤더에 붙인다. 헤더 객체는 로그·오류·응답에 넣지 않는다.
      authorization: `Bearer ${key}`,
    };

    if (call.body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    if (call.idempotencyKey !== undefined) {
      headers['idempotency-key'] = call.idempotencyKey;
    }

    return headers;
  }
}

/** 응답 본문을 1MiB까지 읽어 JSON으로. 넘거나 JSON이 아니면 AgentError(502). 빈 본문은 null. */
async function readLimitedJson(response: Response, attempt: Attempt): Promise<unknown> {
  if (!response.body) {
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      size += value.byteLength;

      if (size > AGENT_MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new AgentError('agent_upstream_error');
      }

      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof AgentError) {
      throw error;
    }

    throw attempt.timedOut() ? new UpstreamTimeout() : error;
  }

  const text = Buffer.concat(chunks).toString('utf8');

  if (text.trim() === '') {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AgentError('agent_upstream_error');
  }
}
