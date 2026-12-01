// 단델리온 오류 → soine 브라우저 응답 대응표 (ADR-0021 결정 8-1, 명세 Error code 목록).
// 브라우저 응답 본문은 { error: { code, message } }. message는 soine 문구(한국어, 내부 정보 없음)이고
// 단델리온이 준 message는 넘기지 않는다. 429·503은 Retry-After를 넘긴다.

export const AGENT_ERRORS = {
  /* biome-ignore-start lint/style/useNamingConvention: 오류 code를 그대로 키로 쓴다(브라우저 계약). */
  agent_auth_failed: {
    message: '지금은 에이전트를 쓸 수 없습니다. 운영 담당자에게 알려 주세요.',
    status: 503,
  },
  agent_busy: { message: '에이전트가 바쁩니다. 잠시 뒤 다시 시도해 주세요.', status: 503 },
  agent_conflict: { message: '이미 처리되었습니다. 화면을 새로 불러옵니다.', status: 409 },
  agent_forbidden: { message: '이 작업을 할 권한이 없습니다.', status: 403 },
  agent_invalid_request: {
    message: '요청을 보낼 수 없습니다. 내용을 확인해 주세요.',
    status: 400,
  },
  agent_not_found: { message: '찾을 수 없습니다. 목록을 새로 불러와 주세요.', status: 404 },
  agent_quota_exceeded: {
    message: '오늘 쓸 수 있는 양을 모두 썼습니다. 내일 다시 시도해 주세요.',
    status: 429,
  },
  agent_rate_limited: {
    message: '요청이 많습니다. 잠시 뒤 다시 눌러 주세요.',
    status: 429,
  },
  agent_timeout: {
    message: '에이전트가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.',
    status: 504,
  },
  agent_unavailable: { message: '에이전트를 아직 쓸 수 없습니다.', status: 503 },
  agent_upstream_error: {
    message: '에이전트가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요.',
    status: 502,
  },
  internal_error: { message: '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', status: 500 },
  login_required: { message: '다시 로그인해 주세요.', status: 401 },
  request_in_progress: {
    message: '앞 요청을 처리하고 있습니다. 잠시 뒤 다시 눌러 주세요.',
    status: 409,
  },
  run_in_progress: { message: '앞 질문이 끝나면 보내 주세요.', status: 409 },
  service_forbidden: { message: '이 서비스를 쓸 권한이 없습니다.', status: 403 },
  /* biome-ignore-end lint/style/useNamingConvention: 위와 같음 */
} as const;

export type AgentErrorCode = keyof typeof AGENT_ERRORS;

export class AgentError extends Error {
  readonly status: number;

  constructor(
    readonly code: AgentErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(AGENT_ERRORS[code].message);
    this.name = 'AgentError';
    this.status = AGENT_ERRORS[code].status;
  }

  toBody() {
    return { error: { code: this.code, message: this.message } };
  }
}

/** Retry-After 헤더(초)를 1~3600 정수로. 없거나 틀리면 undefined. HTTP 날짜 형식은 쓰지 않는다. */
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value || !/^[0-9]{1,6}$/.test(value.trim())) {
    return undefined;
  }

  return Math.min(3600, Math.max(1, Number.parseInt(value.trim(), 10)));
}

/**
 * 단델리온 오류 응답(401 제외) → soine 오류. 401은 클라이언트가 이전 키 재시도 뒤 agent_auth_failed로 바꾼다.
 * code는 명세 Error code 목록이다. 모르는 code는 상태 코드로만 판단한다.
 */
export function mapUpstreamError(
  status: number,
  code: string | null,
  retryAfter?: number,
): AgentError {
  if (status === 400 || status === 413 || status === 415 || status === 422) {
    return new AgentError('agent_invalid_request');
  }

  if (status === 401) {
    return new AgentError('agent_auth_failed');
  }

  if (status === 403) {
    return new AgentError('agent_forbidden');
  }

  if (status === 404) {
    return new AgentError('agent_not_found');
  }

  if (status === 409) {
    if (code === 'run_in_progress') {
      return new AgentError('run_in_progress');
    }

    // 같은 멱등 키가 아직 처리 중. 같은 키로 잠시 뒤 다시 보내면 된다(명세).
    if (code === 'request_in_progress') {
      return new AgentError('request_in_progress', retryAfter ?? 1);
    }

    return new AgentError('agent_conflict');
  }

  if (status === 429) {
    return new AgentError(
      code === 'daily_quota_exceeded' ? 'agent_quota_exceeded' : 'agent_rate_limited',
      retryAfter,
    );
  }

  // 503 agent_unavailable·busy: 단델리온이 잠시 바쁨. Retry-After를 넘긴다.
  if (status === 503) {
    return new AgentError('agent_busy', retryAfter);
  }

  // 그 밖(5xx, 405 등 soine 쪽 잘못 포함)은 위쪽 오류
  return new AgentError('agent_upstream_error');
}
