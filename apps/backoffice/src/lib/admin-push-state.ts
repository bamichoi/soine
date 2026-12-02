// '이 기기 푸시 알림' 스위치의 상태 판단 (ADR-0027 6-3, docs/design/web-push.md 3절).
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

/** 2026.12.02 15:10 (한국 시각) — 계정 상세의 마지막 변경 */
export function formatChangedAt(isoDateTime: string): string {
  const parts = seoulParts(new Date(isoDateTime));

  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}
