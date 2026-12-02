// 단델리온 에이전트 대화창 공통 상수 (ADR-0021, 명세 반영 9-1).
// soine 백엔드가 단델리온 외부 API(openapi-external.yaml v1.0.0)를 부르는 쪽이다.
// ADR-0020의 integrations/dandelion(단델리온이 soine을 부르는 쪽)과 섞지 않는다.
import type { AdminService } from '../../admin-session/admin-service';

/** 환경변수 이름 (ADR-0021 3-1). deploy.sh가 SSM에서 읽어 backend.env에 쓴다. */
export const DANDELION_AGENT_BASE_URL_ENV = 'DANDELION_AGENT_BASE_URL';
export const DANDELION_AGENT_KEY_ENV_PREFIX = 'DANDELION_AGENT_KEY_';
export const DANDELION_AGENT_PREVIOUS_SUFFIX = '_PREVIOUS';

/** 서비스 → 키 환경변수 이름. 서비스는 컨트롤러 상수로만 정한다(브라우저 입력이 아님). */
export function agentKeyEnvName(service: AdminService, previous = false): string {
  const base = `${DANDELION_AGENT_KEY_ENV_PREFIX}${service.toUpperCase()}`;
  return previous ? `${base}${DANDELION_AGENT_PREVIOUS_SUFFIX}` : base;
}

/**
 * 단델리온 외부 API 키 형식(명세 securitySchemes.bearer): dek_<키 id 12자 [a-z0-9]>_<base64url 43자>.
 * deploy.sh도 같은 규칙으로 검사한다.
 */
export const DANDELION_AGENT_KEY_PATTERN = /^dek_[a-z0-9]{12}_[A-Za-z0-9_-]{43}$/;

/** BASE_URL 형식(ADR-0021 3-2). 끝 '/' 없음. 로컬에서만 http://127.0.0.1, http://localhost 허용. */
export const DANDELION_AGENT_HTTPS_URL_PATTERN =
  /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/[A-Za-z0-9._~/-]*)?$/;
export const DANDELION_AGENT_LOCAL_URL_PATTERN =
  /^http:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?(\/[A-Za-z0-9._~/-]*)?$/;

/** 단델리온 요청 헤더(직원 정보). 역할 헤더(X-Dandelion-Actor-Role)는 보내지 않는다(팀장 확정). */
export const ACTOR_ID_HEADER = 'X-Dandelion-Actor-Id';
export const ACTOR_NAME_HEADER = 'X-Dandelion-Actor-Name';
/** 명세 ActorId 형식. soine 관리자 id(UUID)는 늘 맞는다. */
export const ACTOR_ID_PATTERN = /^[A-Za-z0-9._:@-]{1,128}$/;

/** 브라우저가 보내는 멱등 키. 클릭마다 crypto.randomUUID(), 재시도엔 같은 값(ADR-0021 5). */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 질문 길이(명세 4,000자), 대화 제목(명세 100자) */
export const AGENT_MESSAGE_MAX_LENGTH = 4000;
export const AGENT_TITLE_MAX_LENGTH = 100;
/** 목록 limit(명세 1~50), 커서 길이(soine 쪽 한도) */
export const AGENT_LIST_LIMIT_MAX = 50;
export const AGENT_CURSOR_MAX_LENGTH = 500;

/** 단델리온 호출 시간 한도(연결·응답 전체). SSE는 응답 헤더까지만 이 한도를 쓴다. */
export const AGENT_REQUEST_TIMEOUT_MS = 10_000;
/** 지표 자동 생성(F5) 시간 한도. AI가 지표를 고르느라 수 초~수십 초 걸린다(ADR-0023 2). */
export const AGENT_SUGGESTION_TIMEOUT_MS = 30_000;
/** GET 429 자동 재시도 때 기다리는 최대 시간(Retry-After가 더 길면 재시도하지 않는다) */
export const AGENT_GET_RETRY_MAX_WAIT_MS = 10_000;
/** 다음 질문 직후 409 run_in_progress면 이만큼 뒤 같은 멱등 키로 한 번 다시(명세 흐름 3) */
export const AGENT_RUN_IN_PROGRESS_RETRY_MS = 1500;
/** 일반 응답 본문 한도 */
export const AGENT_MAX_RESPONSE_BYTES = 1024 * 1024;
/** 같은 서비스 401 로그는 10분에 한 번(ADR-0021 8-2) */
export const AGENT_AUTH_FAILED_LOG_INTERVAL_MS = 10 * 60 * 1000;

/** SSE (명세: ping 10초, 30초 무활동이면 끊김, 연결 10분) */
export const SSE_PING_INTERVAL_MS = 10_000;
export const SSE_UPSTREAM_IDLE_MS = 30_000;
/** soine 쪽 연결 최대 길이. 단델리온이 10분에 닫으므로 안전장치다. */
export const SSE_MAX_CONNECTION_MS = 15 * 60 * 1000;
/** 이벤트 하나 한도. 넘으면 그 이벤트만 버리고 error(event_too_large)를 보낸다. */
export const SSE_MAX_EVENT_BYTES = 512 * 1024;
/** 연결 한도(ADR-0021 4-4, 9-1): 직원 한 명·서비스 하나당 3개, 백엔드 전체 25개(단델리온 키당 30 안) */
export const SSE_MAX_PER_ACTOR = 3;
export const SSE_MAX_TOTAL = 25;
export const SSE_BUSY_RETRY_AFTER_SECONDS = 5;

/** 승인·거절 기록 보관(1년)과 정리 주기 */
export const AGENT_DECISION_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
export const AGENT_DECISION_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AGENT_DECISION_CLEANUP_BATCH = 500;

/** 후속 평가 시작 본문 한도 (ADR-0023 3, 단델리온 FollowUpInput) */
export const FOLLOW_UP_GOAL_MAX_LENGTH = 2000;
export const FOLLOW_UP_BACKGROUND_MAX_LENGTH = 4000;
export const FOLLOW_UP_METRIC_LABEL_MAX_LENGTH = 100;
/** 지표 속성 이름(property·filters[].property·time_property). 보이는 ASCII 1~100자 */
export const FOLLOW_UP_PROPERTY_MAX_LENGTH = 100;
export const FOLLOW_UP_PROPERTY_PATTERN = /^[\x21-\x7e]{1,100}$/;
export const FOLLOW_UP_FILTERS_MAX = 20;
export const FOLLOW_UP_FILTER_VALUE_MAX_LENGTH = 200;
export const FOLLOW_UP_OBSERVATION_DAYS_MAX = 365;
/** 매주 관찰은 기간 7일 이상 */
export const FOLLOW_UP_WEEKLY_MIN_DAYS = 7;
export const FOLLOW_UP_AGGREGATIONS = ['count', 'sum', 'avg'] as const;
export const FOLLOW_UP_OBSERVATION_INTERVALS = ['none', 'daily', 'weekly'] as const;

/** 후속 평가 시작 응답 한도 (ADR-0023 4-2) */
export const FOLLOW_UP_CANDIDATES_MAX = 100;
export const FOLLOW_UP_METRIC_OBJECTS_MAX = 200;
export const FOLLOW_UP_METRIC_PROPERTIES_MAX = 300;
export const FOLLOW_UP_SUGGESTION_REASON_MAX_LENGTH = 2000;
