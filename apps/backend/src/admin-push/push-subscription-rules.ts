// 웹 푸시 구독 검증 (ADR-0027 7절 3·4). DB·네트워크를 건드리지 않는 순수 함수만 둔다.
// 사람이 확정해야 함: 허용 호스트 목록과 검증 규칙(서버가 아무 주소로 요청을 보내지 않게 막는 보안 경계).

/** endpoint 최대 길이 (admin.push_subscriptions.endpoint VARCHAR(2048)) */
export const PUSH_ENDPOINT_MAX_LENGTH = 2048;

/** 관리자 한 명이 켤 수 있는 기기 수 */
export const PUSH_DEVICE_LIMIT = 10;

/** 시험 알림 간격(기기마다) */
export const PUSH_TEST_INTERVAL_MS = 10 * 1000;

/**
 * 브라우저 푸시 서비스 호스트. 이 밖의 주소로는 구독을 받지도, 보내지도 않는다.
 * 앞에 '.'이 있는 값은 그 아래 하위 도메인만 허용한다(예: wns2-bl2p.notify.windows.com).
 */
export const PUSH_ENDPOINT_HOSTS = [
  // 크롬·안드로이드
  'fcm.googleapis.com',
  // 파이어폭스
  'updates.push.services.mozilla.com',
  // 사파리·아이폰
  'web.push.apple.com',
  // 엣지
  '.notify.windows.com',
] as const;

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();

  return PUSH_ENDPOINT_HOSTS.some((allowed) =>
    allowed.startsWith('.')
      ? host.endsWith(allowed) && host.length > allowed.length
      : host === allowed,
  );
}

/** https, 기본 포트, 사용자 정보 없음, 허용 호스트, 2048자 이하인 endpoint인지 */
export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > PUSH_ENDPOINT_MAX_LENGTH) {
    return false;
  }

  let url: URL;

  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }

  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    isAllowedHost(url.hostname)
  );
}

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;

function decodeBase64Url(value: unknown): Buffer | null {
  if (typeof value !== 'string' || !BASE64URL_PATTERN.test(value)) {
    return null;
  }

  return Buffer.from(value.replace(/=+$/, ''), 'base64url');
}

/** 본문 암호화 공개키: base64url로 풀어 65바이트, 첫 바이트 0x04(압축 안 한 P-256 점) */
export function isValidP256dh(value: unknown): value is string {
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 65 && bytes[0] === 0x04;
}

/** 본문 암호화 비밀: base64url로 풀어 16바이트 */
export function isValidAuthSecret(value: unknown): value is string {
  const bytes = decodeBase64Url(value);
  return bytes !== null && bytes.length === 16;
}

/** userAgent는 운영 확인용으로 300자까지만 남긴다 */
export function trimUserAgent(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, 300) : null;
}
