// 계정 페이지 '이 기기 푸시 알림' 카드의 상태 판단 (ADR-0027 6-3, docs/design/web-push.md 3절).
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지). 브라우저 API 호출은 admin-push.ts에 둔다.

export type PushDeviceKind =
  | 'checking'
  | 'ios-install'
  | 'unsupported'
  | 'unavailable'
  | 'blocked'
  | 'off'
  | 'on'
  | 'load-error';

/** 브라우저에서 읽은 값 (판단에 필요한 것만) */
export type PushEnvironment = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** display-mode: standalone 이거나 navigator.standalone */
  isStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: 'default' | 'granted' | 'denied' | null;
};

/** 아이폰·아이팟·아이패드(데스크톱 모드 아이패드 포함) */
export function isIosDevice(
  environment: Pick<PushEnvironment, 'userAgent' | 'platform' | 'maxTouchPoints'>,
): boolean {
  return (
    /iPad|iPhone|iPod/.test(environment.userAgent) ||
    (environment.platform === 'MacIntel' && environment.maxTouchPoints > 1)
  );
}

/**
 * 서버를 부르기 전에 정할 수 있는 상태. 위에서부터 먼저 맞는 것:
 * 아이폰 Safari(홈 화면 앱 아님) → 지원 안 함 → (서버 확인 뒤) 차단됨. null이면 서버 확인이 필요하다.
 * 아이폰 Safari는 PushManager가 없으므로 ios-install을 unsupported보다 먼저 본다.
 */
export function pickEnvironmentKind(
  environment: PushEnvironment,
): 'ios-install' | 'unsupported' | null {
  if (isIosDevice(environment) && !environment.isStandalone) {
    return 'ios-install';
  }

  if (
    !(environment.hasServiceWorker && environment.hasPushManager && environment.hasNotification)
  ) {
    return 'unsupported';
  }

  return null;
}

/** base64url 문자열 → 바이트 (applicationServerKey용) */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`
    .replaceAll('-', '+')
    .replaceAll('_', '/');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

/** 브라우저 구독의 공개키가 서버 공개키와 같은지. 모르면(null) 같다고 보지 않는다. */
export function isSameServerKey(
  subscriptionKey: ArrayBuffer | null | undefined,
  publicKey: string,
): boolean {
  if (!subscriptionKey) {
    return false;
  }

  const expected = base64UrlToBytes(publicKey);
  const actual = new Uint8Array(subscriptionKey);

  return (
    actual.length === expected.length && actual.every((byte, index) => byte === expected[index])
  );
}

export type PushResultLine =
  | { kind: 'checking' }
  | { kind: 'device-off' }
  | { kind: 'no-services' }
  | { kind: 'receiving'; services: string[] }
  | { kind: 'device-on' };

/**
 * 맨 위 결과 줄: 기기와 내 받을 서비스를 합친 답 한 줄 (명세 3-2).
 * myServiceLabels: 내가 받을 서비스 이름(화면 순서). 못 읽었으면 null.
 */
export function pickResultLine(
  kind: PushDeviceKind,
  myServiceLabels: string[] | null,
): PushResultLine {
  if (kind === 'checking') {
    return { kind: 'checking' };
  }

  if (kind !== 'on') {
    return { kind: 'device-off' };
  }

  if (myServiceLabels === null) {
    return { kind: 'device-on' };
  }

  return myServiceLabels.length === 0
    ? { kind: 'no-services' }
    : { kind: 'receiving', services: myServiceLabels };
}

/** 마지막 성공이 마지막 실패보다 앞이면(또는 성공이 없으면) 최근에 보내지 못한 것 */
export function hasRecentFailure(lastSuccessAt: string | null, lastFailureAt: string | null) {
  if (!lastFailureAt) {
    return false;
  }

  return !lastSuccessAt || new Date(lastFailureAt).getTime() > new Date(lastSuccessAt).getTime();
}

function seoulParts(date: Date): Record<string, string> {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
      minute: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Seoul',
      year: 'numeric',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
}

/** 12월 2일 오후 3:10 (한국 시각, 올해가 아니면 연도를 붙인다). 오전·오후는 글꼴 데이터와 상관없이 직접 붙인다. */
export function formatPushTime(isoDateTime: string, now = new Date()): string {
  const parts = seoulParts(new Date(isoDateTime));
  const hour = Number(parts.hour);
  const period = hour < 12 ? '오전' : '오후';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const year = parts.year === seoulParts(now).year ? '' : `${parts.year}년 `;

  return `${year}${Number(parts.month)}월 ${Number(parts.day)}일 ${period} ${hour12}:${parts.minute}`;
}

/** 2026.12.02 15:10 (한국 시각) — 계정 상세의 마지막 변경 */
export function formatChangedAt(isoDateTime: string): string {
  const parts = seoulParts(new Date(isoDateTime));

  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}
