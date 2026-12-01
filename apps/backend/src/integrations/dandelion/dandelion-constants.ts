// 단델리온 연동 API 공통 상수 (ADR-0020).

/** 연동 API 경로 접두사. 화면용 API(/admin/...)와 따로 둔다. */
export const DANDELION_PATH_PREFIX = '/integrations/dandelion';
export const DANDELION_V1_PREFIX = `${DANDELION_PATH_PREFIX}/v1`;
/** Nest 컨트롤러 경로(앞 슬래시 없음) */
export const DANDELION_V1_ROUTE = DANDELION_V1_PREFIX.slice(1);

/** 연동 키가 쓸 수 있는 서비스. 키 하나는 서비스 하나만 쓴다(결정 1-3). */
export const DANDELION_SERVICES = ['choidolsang', 'goodplace'] as const;
export type DandelionServiceName = (typeof DANDELION_SERVICES)[number];

/**
 * 서비스별 컨트롤러 경로(앞 슬래시 없음). 서비스 작업은 `/v1/<서비스>/...` 아래에 둔다(Issue #57).
 * 경로의 서비스와 @DandelionService가 같아야 한다(dandelion-guards.spec.ts가 확인한다).
 * 두 서비스 공용(ping)만 서비스 없이 `/v1/...`에 둔다.
 */
export const DANDELION_SERVICE_ROUTES = {
  choidolsang: `${DANDELION_V1_ROUTE}/choidolsang`,
  goodplace: `${DANDELION_V1_ROUTE}/goodplace`,
} as const satisfies Record<DandelionServiceName, string>;

/**
 * 키 id 형식과 서비스 매핑(결정 3-2, 사용자 결정). 서비스는 키 id 접두사로 정한다.
 * dnd-choidolsang-* → choidolsang, dnd-goodplace-* → goodplace
 */
export const DANDELION_KEY_ID_PATTERN = /^dnd-(choidolsang|goodplace)-[0-9]{2}$/;

/** 비밀은 hex 64자 문자열이다. 풀지 않고 문자열 그대로(UTF-8) HMAC 키로 쓴다(D-9). */
export const DANDELION_SECRET_PATTERN = /^[0-9a-f]{64}$/;

/** 환경변수 이름 접두사. DANDELION_HMAC_DND_CHOIDOLSANG_01, ..._PREVIOUS */
export const DANDELION_HMAC_ENV_PREFIX = 'DANDELION_HMAC_';
export const DANDELION_PREVIOUS_SUFFIX = '_PREVIOUS';
/** 끈 키 id 목록(쉼표 구분). 여기 적힌 키는 서명이 맞아도 403 key_disabled */
export const DANDELION_DISABLED_ENV = 'DANDELION_DISABLED_KEY_IDS';

/** 헤더 이름(소문자, Node가 소문자로 받는다) */
export const DANDELION_HEADERS = {
  idempotencyKey: 'idempotency-key',
  keyId: 'x-dandelion-key-id',
  signature: 'x-dandelion-signature',
  timestamp: 'x-dandelion-timestamp',
} as const;

export const DANDELION_TIMESTAMP_PATTERN = /^[0-9]{1,12}$/;
export const DANDELION_SIGNATURE_PATTERN = /^v1=[0-9a-f]{64}$/;
export const DANDELION_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,200}$/;
/** 받은 키 id는 이 길이까지만 다룬다(로그·DB 열 길이) */
export const DANDELION_KEY_ID_MAX_LENGTH = 64;

/** 서명 시각 허용 범위(초). 과거·미래 모두 */
export const DANDELION_TIMESTAMP_TOLERANCE_SECONDS = 300;

/** 멱등 기록 보관 기간, 감사 로그 보관 기간 */
export const DANDELION_IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DANDELION_AUDIT_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
/** 정리는 하루 한 번 이하, 한 번에 최대 500건. 멱등 기록은 만료 후 1일 지난 것만 지운다. */
export const DANDELION_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const DANDELION_CLEANUP_GRACE_MS = 24 * 60 * 60 * 1000;
export const DANDELION_CLEANUP_BATCH = 500;

/** 한 요청 트랜잭션 시간 한도 (결정 4-3) */
export const DANDELION_TX_TIMEOUT_MS = 8000;
export const DANDELION_TX_MAX_WAIT_MS = 2000;

/** 응답 본문 한도 */
export const DANDELION_MAX_RESPONSE_BYTES = 256 * 1024;

/** 한도 (D-11): 키별 1분 60건(버스트 20), IP별 인증 실패 1분 20건 */
export const DANDELION_KEY_RATE_PER_MINUTE = 60;
export const DANDELION_KEY_BURST = 20;
export const DANDELION_AUTH_FAILURES_PER_MINUTE = 20;
export const DANDELION_AUTH_BLOCK_MS = 60 * 1000;

/** 빈 본문의 SHA-256 */
export const EMPTY_BODY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
