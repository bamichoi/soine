// 에이전트·후속 평가 API (packages/api-contract/openapi.yaml, ADR-0021 1-2).
// 요청은 next.config.ts의 rewrite로 백엔드 `/admin/*`에 간다. 실행 이벤트(SSE)만 Route Handler가 중계한다.
// 쓰기(새 대화, 다음 질문, 승인, 거절, 후속 평가 시작 2개)는 Idempotency-Key(UUID)가 필수다.
// 부르는 쪽이 클릭마다 newIdempotencyKey()로 만들고, 같은 클릭의 재시도에는 같은 값을 넘긴다.
import type { AdminService } from '@/lib/admin-auth-api';
import { AgentApiError, toAgentApiError } from '@/lib/agent-errors';
import type {
  AgentAddMessageResponse,
  AgentCancelResponse,
  AgentConversationDetail,
  AgentConversationList,
  AgentCreateConversationResponse,
  AgentDecisionResponse,
  AgentMe,
  CreateFollowUpInput,
  FollowUpCandidateList,
  FollowUpDetail,
  FollowUpList,
  FollowUpStartResponse,
  MetricObjects,
  MetricSuggestion,
  MetricSuggestionInput,
} from '@/lib/agent-types';

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function agentBasePath(service: AdminService): string {
  return `/api/admin/${service}/agent`;
}

/** 실행 이벤트 주소(SSE, Route Handler) */
export function runEventsUrl(service: AdminService, runId: string): string {
  return `${agentBasePath(service)}/runs/${encodeURIComponent(runId)}/events`;
}

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
};

async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers([['Accept', 'application/json']]);

  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  let response: Response;

  try {
    response = await fetch(url, {
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      credentials: 'include',
      headers,
      method: options.method ?? 'GET',
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new AgentApiError(0, null);
  }

  if (!response.ok) {
    throw await toAgentApiError(response);
  }

  return (await response.json()) as T;
}

/** 연결 확인. 503 agent_unavailable·agent_auth_failed면 "지금은 에이전트를 쓸 수 없어요". */
export function getAgentMe(service: AdminService): Promise<AgentMe> {
  return requestJson(`${agentBasePath(service)}/me`);
}

export function listAgentConversations(
  service: AdminService,
  cursor: string | null,
): Promise<AgentConversationList> {
  const params = new URLSearchParams({ limit: '20' });

  if (cursor) {
    params.set('cursor', cursor);
  }

  return requestJson(`${agentBasePath(service)}/conversations?${params}`);
}

export function getAgentConversation(
  service: AdminService,
  conversationId: string,
): Promise<AgentConversationDetail> {
  return requestJson(
    `${agentBasePath(service)}/conversations/${encodeURIComponent(conversationId)}`,
  );
}

export function createAgentConversation(
  service: AdminService,
  message: string,
  idempotencyKey: string,
): Promise<AgentCreateConversationResponse> {
  return requestJson(`${agentBasePath(service)}/conversations`, {
    body: { message },
    idempotencyKey,
    method: 'POST',
  });
}

export function addAgentMessage(
  service: AdminService,
  conversationId: string,
  message: string,
  idempotencyKey: string,
): Promise<AgentAddMessageResponse> {
  return requestJson(
    `${agentBasePath(service)}/conversations/${encodeURIComponent(conversationId)}/messages`,
    { body: { message }, idempotencyKey, method: 'POST' },
  );
}

/** 중지. 이미 실행된 액션은 되돌려지지 않는다. */
export function cancelAgentRun(service: AdminService, runId: string): Promise<AgentCancelResponse> {
  return requestJson(`${agentBasePath(service)}/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
  });
}

/** 승인·거절. 사람이 확정해야 함(ADR-0021 5). 거절 사유는 보내지 않는다. */
export function decideAgentActionRequest(
  service: AdminService,
  actionRequestId: string,
  decision: 'approve' | 'reject',
  idempotencyKey: string,
): Promise<AgentDecisionResponse> {
  return requestJson(
    `${agentBasePath(service)}/action-requests/${encodeURIComponent(actionRequestId)}/${decision}`,
    { idempotencyKey, method: 'POST' },
  );
}

// ─────────────────────────────── 후속 평가 ───────────────────────────────

export function listFollowUps(service: AdminService, cursor: string | null): Promise<FollowUpList> {
  const params = new URLSearchParams({ limit: '50' });

  if (cursor) {
    params.set('cursor', cursor);
  }

  return requestJson(`/api/admin/${service}/follow-ups?${params}`);
}

export function getFollowUp(service: AdminService, id: string): Promise<FollowUpDetail> {
  return requestJson(`/api/admin/${service}/follow-ups/${encodeURIComponent(id)}`);
}

function followUpsPath(service: AdminService, suffix = ''): string {
  return `/api/admin/${service}/follow-ups${suffix}`;
}

/** F1 평가 대상 후보(최근 100개) */
export function listFollowUpCandidates(service: AdminService): Promise<FollowUpCandidateList> {
  return requestJson(followUpsPath(service, '/candidates'));
}

/** F2 지표에 쓸 객체와 속성 */
export function listMetricObjects(service: AdminService): Promise<MetricObjects> {
  return requestJson(followUpsPath(service, '/metric-objects'));
}

/** F5 지표 자동 생성(최대 30초). 저장이 없어 멱등 키를 보내지 않는다. */
export function suggestFollowUpMetric(
  service: AdminService,
  input: MetricSuggestionInput,
): Promise<MetricSuggestion> {
  return requestJson(followUpsPath(service, '/metric-suggestion'), {
    body: input,
    method: 'POST',
  });
}

/** F3 평가 시작(되돌릴 수 없음). 사람이 확정해야 함 */
export function createFollowUp(
  service: AdminService,
  input: CreateFollowUpInput,
  idempotencyKey: string,
): Promise<FollowUpStartResponse> {
  return requestJson(followUpsPath(service), { body: input, idempotencyKey, method: 'POST' });
}

/** F4 '등록됨' 평가 시작. 본문 없음. 사람이 확정해야 함 */
export function startFollowUp(
  service: AdminService,
  id: string,
  idempotencyKey: string,
): Promise<FollowUpStartResponse> {
  return requestJson(followUpsPath(service, `/${encodeURIComponent(id)}/start`), {
    idempotencyKey,
    method: 'POST',
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 주소의 대화·평가 id. UUID가 아니면 null */
export function parseAgentId(value: string | null | undefined): string | null {
  return value && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}
