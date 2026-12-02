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

// ─────────────────────────────── 후속 평가 시작 (ADR-0023 8, docs/design/follow-up-start.md) ───────────────────────────────

export const FOLLOW_UP_WRITE_DISABLED_TEXT =
  '평가 시작 기능이 아직 켜져 있지 않아요. 운영 담당자에게 알려 주세요.';
export const FOLLOW_UP_UNAVAILABLE_TEXT = '지금은 후속 평가를 볼 수 없어요.';
export const FOLLOW_UP_CANDIDATES_ERROR_TEXT = '후보를 가져오지 못했어요. 다시 시도해 주세요.';
export const FOLLOW_UP_INVALID_TEXT =
  '입력한 내용을 단델리온이 받지 않았어요. 지표와 기간을 확인해 주세요.';
export const FOLLOW_UP_IN_PROGRESS_TEXT = '앞 요청을 처리하고 있어요. 잠시 뒤 다시 눌러 주세요.';
export const FOLLOW_UP_MISMATCH_TEXT = '내용이 바뀌었어요. 다시 눌러 주세요.';
export const FOLLOW_UP_SEND_FAILED_TEXT = '보내지 못했어요. 다시 시도해 주세요.';
export const FOLLOW_UP_NOT_STARTABLE_TEXT = '이미 시작했거나 시작할 수 없는 상태예요.';
export const SUGGESTION_NOT_FOUND_TEXT = '지표를 자동으로 찾지 못했어요. 직접 골라 주세요.';
export const SUGGESTION_INVALID_TEXT =
  '목표와 배경을 확인해 주세요. 중요 결정이 아니면 자동 생성을 할 수 없어요.';
export const SUGGESTION_QUOTA_TEXT = '오늘 AI 사용 한도를 다 썼어요. 직접 골라 주세요.';
export const SUGGESTION_FAILED_TEXT =
  '지금은 자동 생성을 할 수 없어요. 잠시 뒤 다시 누르거나 직접 골라 주세요.';

/** 후보 목록으로 돌아갈 때 한 번 보일 안내 종류 */
export type FollowUpFlashKind = 'not-found' | 'exists' | 'gone' | 'started';

function isSession(status: number, code: string | null): boolean {
  return code === 'login_required' || (status === 401 && code === null);
}

function rateText(code: string | null, retryAfter: number | null): string {
  return code === 'agent_quota_exceeded' ? AGENT_QUOTA_TEXT : rateLimitText(retryAfter);
}

export type FollowUpSubmitOutcome =
  | { kind: 'session' }
  /** 확인 창 안에 문구 */
  | { kind: 'dialog'; message: string }
  /** 창 닫고 후보 목록으로 + 한 번 안내 (F3) */
  | { kind: 'candidates'; flash: FollowUpFlashKind }
  /** 창 닫고 상세를 "찾는 평가가 없어요." (F4) */
  | { kind: 'not-found' }
  /** 창 닫고 노란 줄 + 상세 다시 읽기 (F4) */
  | { kind: 'not-startable' };

/** 확인 창 안에 보일 문구(창을 닫지 않는 응답) */
function submitDialogMessage(status: number, code: string | null, retryAfter: number | null) {
  if (status === 403) {
    return code === 'follow_up_write_disabled'
      ? FOLLOW_UP_WRITE_DISABLED_TEXT
      : AGENT_FORBIDDEN_TEXT;
  }

  if (status === 409) {
    return FOLLOW_UP_IN_PROGRESS_TEXT;
  }

  if (status === 422 && code === 'idempotency_mismatch') {
    return FOLLOW_UP_MISMATCH_TEXT;
  }

  if (status === 400 || status === 422) {
    return FOLLOW_UP_INVALID_TEXT;
  }

  return status === 429 ? rateText(code, retryAfter) : FOLLOW_UP_SEND_FAILED_TEXT;
}

/** [평가 시작] 확인 창 응답별 화면(디자인 5절). op: create=F3(폼), start=F4(상세) */
export function followUpSubmitOutcome(
  op: 'create' | 'start',
  status: number,
  code: string | null,
  retryAfter: number | null = null,
): FollowUpSubmitOutcome {
  if (isSession(status, code)) {
    return { kind: 'session' };
  }

  if (status === 404) {
    return op === 'create' ? { flash: 'not-found', kind: 'candidates' } : { kind: 'not-found' };
  }

  // 처리 중(request_in_progress)은 같은 키로 다시 누르게 창 안에 둔다.
  if (status === 409 && code !== 'request_in_progress') {
    return op === 'create' ? { flash: 'exists', kind: 'candidates' } : { kind: 'not-startable' };
  }

  return { kind: 'dialog', message: submitDialogMessage(status, code, retryAfter) };
}

export type SuggestionOutcome =
  | { kind: 'session' }
  /** 422: 지표 자리에 안내 + 세부 칸 펼침 */
  | { kind: 'not-matched' }
  /** 404: 후보 목록으로 + 한 번 안내 */
  | { kind: 'candidates'; flash: FollowUpFlashKind }
  /**
   * 오류 칸. disable이면 버튼을 계속 끈다(403), cooldownSeconds 동안 끈다(429).
   * openEditor면 직접 입력 칸을 펼친다(하루 AI 한도).
   */
  | {
      kind: 'error';
      message: string;
      disable: boolean;
      cooldownSeconds: number | null;
      openEditor: boolean;
    };

/** [지표 자동 생성] 오류별 화면(디자인 4-4 상태 5~7) */
export function suggestionOutcome(
  status: number,
  code: string | null,
  retryAfter: number | null = null,
): SuggestionOutcome {
  if (isSession(status, code)) {
    return { kind: 'session' };
  }

  if (status === 422) {
    return { kind: 'not-matched' };
  }

  if (status === 404) {
    return { flash: 'not-found', kind: 'candidates' };
  }

  const error = (
    message: string,
    disable = false,
    cooldownSeconds: number | null = null,
    openEditor = false,
  ) => ({ cooldownSeconds, disable, kind: 'error', message, openEditor }) as const;

  if (status === 403) {
    return error(
      code === 'follow_up_write_disabled' ? FOLLOW_UP_WRITE_DISABLED_TEXT : AGENT_FORBIDDEN_TEXT,
      true,
    );
  }

  if (status === 400) {
    return error(SUGGESTION_INVALID_TEXT);
  }

  // 연동 하루 AI 토큰 한도(질문과 함께 씀). 오늘은 자동 생성을 못 하므로 직접 입력으로 넘긴다.
  if (code === 'agent_quota_exceeded') {
    return error(SUGGESTION_QUOTA_TEXT, false, retryAfter, true);
  }

  if (status === 429) {
    return error(rateText(code, retryAfter), false, retryAfter);
  }

  // 503(agent_unavailable)·502(AI 호출 실패)·504·네트워크: 다시 누르거나 직접 고르기
  return error(SUGGESTION_FAILED_TEXT);
}

/** 후보·지표 객체 불러오기 실패 자리 */
export type FollowUpLoadFailure = 'session' | 'disabled' | 'unavailable' | 'error';

export function followUpLoadFailure(status: number, code: string | null): FollowUpLoadFailure {
  if (isSession(status, code)) {
    return 'session';
  }

  if (code === 'follow_up_write_disabled') {
    return 'disabled';
  }

  return code === 'agent_unavailable' || code === 'agent_auth_failed' ? 'unavailable' : 'error';
}
