// 에이전트 API 오류 → 화면 자리·문구 (docs/design/agent-chat.md 5·6절, ADR-0021 8-1).
// 백엔드 본문은 { error: { code, message } }. 백엔드 문구는 쓰지 않고 디자인 명세의 해요체 문구로 바꾼다.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).

/** 에이전트 API 오류. status 0은 네트워크 오류(응답 없음). */
// 매개변수 속성(constructor(readonly x))은 node 타입 지우기가 못 읽어 필드로 적는다.
export class AgentApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  /** Retry-After(초). 없으면 null */
  readonly retryAfter: number | null;

  constructor(status: number, code: string | null, retryAfter: number | null = null) {
    super(code ?? `HTTP ${status}`);
    this.name = 'AgentApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

/**
 * 오류를 보여 줄 곳.
 * - session: soine 로그인 만료 → 로그인 화면
 * - unavailable: 대화 카드 전체를 "지금은 에이전트를 쓸 수 없어요"로
 * - rate: 입력칸 위 주황 띠(429). 적은 글 유지, 말풍선 안 만듦
 * - busy: 입력칸 위 파랑 띠(409). 적은 글 유지, 말풍선 안 만듦
 * - invalid: 입력칸 위 빨강 띠(400). 적은 글 유지
 * - conflict: 이미 처리된 승인. 문구 없이 상태를 다시 읽는다
 * - not-found: 대화 카드 안 Notice
 * - turn: 그 차례 끝 ERROR_BOX
 */
export type AgentErrorPlace =
  | 'session'
  | 'unavailable'
  | 'rate'
  | 'busy'
  | 'invalid'
  | 'conflict'
  | 'not-found'
  | 'turn';

export type AgentErrorView = { place: AgentErrorPlace; message: string };

export const AGENT_UNAVAILABLE_TITLE = '지금은 에이전트를 쓸 수 없어요';
export const AGENT_UNAVAILABLE_TEXT =
  '잠시 뒤에 다시 열어 주세요. 계속되면 운영 담당자에게 알려 주세요.';
export const AGENT_TURN_ERROR_TEXT = '답을 만들지 못했어요. 잠시 뒤 다시 해 주세요.';
export const AGENT_FORBIDDEN_TEXT = '이 작업을 할 권한이 없어요.';
export const AGENT_NOT_FOUND_TEXT = '찾는 대화가 없어요.';
export const AGENT_BUSY_TEXT = '앞 질문이 끝나면 보내 주세요.';
export const AGENT_INVALID_TEXT = '질문을 보낼 수 없어요. 내용을 확인해 주세요.';
export const AGENT_QUOTA_TEXT = '오늘 쓸 수 있는 양을 모두 썼어요. 내일 다시 보내 주세요.';
export const AGENT_DECISION_FAILED_TEXT = '보내지 못했어요. 다시 눌러 주세요.';

/** 429 띠 문구. 초가 있으면 초를 세고, 없으면 "잠시 뒤에". */
export function rateLimitText(seconds: number | null): string {
  return seconds !== null && seconds > 0
    ? `요청이 많아요. ${seconds}초 뒤에 다시 보내 주세요.`
    : '요청이 많아요. 잠시 뒤에 다시 보내 주세요.';
}

/** 오류 code(없으면 상태 코드)로 자리와 문구를 정한다. */
export function describeAgentError(status: number, code: string | null): AgentErrorView {
  switch (code) {
    case 'login_required':
      return { message: '다시 로그인해 주세요.', place: 'session' };
    case 'service_forbidden':
    case 'agent_forbidden':
      return { message: AGENT_FORBIDDEN_TEXT, place: 'turn' };
    case 'agent_unavailable':
    case 'agent_auth_failed':
      return { message: AGENT_UNAVAILABLE_TITLE, place: 'unavailable' };
    case 'agent_rate_limited':
      return { message: rateLimitText(null), place: 'rate' };
    case 'agent_quota_exceeded':
      return { message: AGENT_QUOTA_TEXT, place: 'rate' };
    case 'run_in_progress':
    case 'request_in_progress':
      return { message: AGENT_BUSY_TEXT, place: 'busy' };
    case 'agent_conflict':
      return { message: '', place: 'conflict' };
    case 'agent_invalid_request':
      return { message: AGENT_INVALID_TEXT, place: 'invalid' };
    case 'agent_not_found':
      return { message: AGENT_NOT_FOUND_TEXT, place: 'not-found' };
    default:
      return describeByStatus(status);
  }
}

/** code를 모를 때(프록시 오류 등) 상태 코드로만 판단한다. */
function describeByStatus(status: number): AgentErrorView {
  if (status === 401) {
    return { message: '다시 로그인해 주세요.', place: 'session' };
  }

  if (status === 403) {
    return { message: AGENT_FORBIDDEN_TEXT, place: 'turn' };
  }

  if (status === 404) {
    return { message: AGENT_NOT_FOUND_TEXT, place: 'not-found' };
  }

  if (status === 409) {
    return { message: AGENT_BUSY_TEXT, place: 'busy' };
  }

  if (status === 429) {
    return { message: rateLimitText(null), place: 'rate' };
  }

  if (status === 400 || status === 422) {
    return { message: AGENT_INVALID_TEXT, place: 'invalid' };
  }

  // 5xx(internal_error, agent_upstream_error, agent_busy, agent_timeout), 네트워크 오류
  return { message: AGENT_TURN_ERROR_TEXT, place: 'turn' };
}

/** 응답 헤더 Retry-After(초). 숫자가 아니면 null. */
export function parseRetryAfter(value: string | null): number | null {
  if (!value || !/^\s*\d{1,6}\s*$/.test(value)) {
    return null;
  }

  return Math.min(3600, Math.max(1, Number.parseInt(value, 10)));
}

/** 오류 응답을 AgentApiError로. 본문이 JSON이 아니어도 상태 코드는 남긴다. */
export async function toAgentApiError(response: Response): Promise<AgentApiError> {
  let code: string | null = null;

  try {
    const body = (await response.json()) as { error?: { code?: unknown } } | null;
    code = typeof body?.error?.code === 'string' ? body.error.code : null;
  } catch {
    code = null;
  }

  return new AgentApiError(
    response.status,
    code,
    parseRetryAfter(response.headers.get('Retry-After')),
  );
}
