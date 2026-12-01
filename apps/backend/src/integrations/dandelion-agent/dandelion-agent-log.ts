// 단델리온 에이전트 로그 (ADR-0021 6-5). 허용 필드 방식: 아래 필드만 표준 출력 JSON 한 줄로 남긴다.
// 질문 본문·답·키·주소·헤더 객체·fetch 오류 객체는 남기지 않는다.

/** 로그에 남겨도 되는 필드. 값은 짧은 문자열·숫자·불리언만. */
export type AgentLogFields = {
  service?: string;
  /** 동작 이름(예: conversations.create, runs.events) */
  op?: string;
  adminId?: string;
  status?: number;
  durationMs?: number;
  /** 0 = 현재 키, 1 = 이전 키 */
  slot?: number;
  /** soine 오류 code 또는 단델리온 오류 code(명세 목록의 짧은 문자열) */
  code?: string;
  /** 단델리온 응답 X-Request-Id(문의용) */
  upstreamRequestId?: string;
  reason?: string;
  events?: number;
  open?: number;
};

const ALLOWED_FIELDS: (keyof AgentLogFields)[] = [
  'service',
  'op',
  'adminId',
  'status',
  'durationMs',
  'slot',
  'code',
  'upstreamRequestId',
  'reason',
  'events',
  'open',
];

const SAFE_TEXT = /^[A-Za-z0-9._:@/-]{0,100}$/;

/** 표준 출력에 JSON 한 줄. 허용 필드만, 문자열은 안전한 글자 100자까지만(그 밖은 버린다). */
export function writeAgentLog(event: string, fields: AgentLogFields = {}): void {
  const line: Record<string, unknown> = { at: new Date().toISOString(), event };

  for (const name of ALLOWED_FIELDS) {
    const value = fields[name];

    if (typeof value === 'number' || typeof value === 'boolean') {
      line[name] = value;
    } else if (typeof value === 'string' && SAFE_TEXT.test(value)) {
      line[name] = value;
    }
  }

  process.stdout.write(`${JSON.stringify(line)}\n`);
}

const REDACTED_HEADERS = /^(authorization|cookie|set-cookie|proxy-authorization|x-dandelion-.*)$/i;

/**
 * 헤더를 로그에 남겨야 할 때 쓴다(지금은 헤더를 로그에 남기지 않는다. 요청 로그를 붙일 때 이것을 거친다).
 * authorization, cookie, set-cookie, x-dandelion-* 값은 [REDACTED]로 바꾼다.
 */
export function redactHeaders(
  headers: Record<string, string | string[] | undefined> | Headers,
): Record<string, string> {
  const entries: [string, string][] =
    headers instanceof Headers
      ? [...headers.entries()]
      : Object.entries(headers).flatMap(([name, value]) =>
          value === undefined ? [] : [[name, Array.isArray(value) ? value.join(', ') : value]],
        );

  return Object.fromEntries(
    entries.map(([name, value]) => [
      name.toLowerCase(),
      REDACTED_HEADERS.test(name) ? '[REDACTED]' : value,
    ]),
  );
}
