import { AdminApiError, requestAdminApi } from '@/lib/admin-auth-api';
import {
  base64UrlToBytes,
  isSameServerKey,
  type PushDeviceKind,
  type PushEnvironment,
  pickEnvironmentKind,
} from '@/lib/admin-push-state';

// 이 기기 웹 푸시 (ADR-0027 3절·6-3). 구독 API는 본인 구독만 다룬다(백엔드가 강제한다).
// endpoint는 기기를 부르는 열쇠와 같아 주소창에 넣지 않고 늘 본문으로 보낸다.
// 상태 판단 순수 함수는 admin-push-state.ts(node --test).

export type PushSubscriptionState = {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
};

export type PushDeviceState =
  | { kind: Exclude<PushDeviceKind, 'on' | 'load-error'> }
  | { kind: 'on'; state: PushSubscriptionState; endpoint: string }
  | { kind: 'load-error'; loggedOut: boolean };

const SERVICE_WORKER_PATH = '/sw.js';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

function postJson(path: string, body: unknown, method = 'POST'): Promise<Response> {
  return requestAdminApi(path, { body: JSON.stringify(body), headers: JSON_HEADERS, method });
}

/** 브라우저에서 판단에 필요한 값 */
export function readPushEnvironment(): PushEnvironment {
  const nav = navigator as Navigator & { standalone?: boolean };

  return {
    hasNotification: 'Notification' in window,
    hasPushManager: 'PushManager' in window,
    hasServiceWorker: 'serviceWorker' in navigator,
    isStandalone:
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    permission: 'Notification' in window ? Notification.permission : null,
    platform: navigator.platform ?? '',
    userAgent: navigator.userAgent,
  };
}

/** VAPID 공개키. 설정이 없으면 AdminApiError(503) */
export async function getPushPublicKey(): Promise<string> {
  const response = await requestAdminApi('push/config');
  return ((await response.json()) as { publicKey: string }).publicKey;
}

async function getBrowserSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function toSubscriptionBody(subscription: PushSubscription) {
  const json = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    keys: { auth: json.keys?.auth ?? '', p256dh: json.keys?.p256dh ?? '' },
  };
}

function toLoadError(error: unknown): PushDeviceState {
  return { kind: 'load-error', loggedOut: error instanceof AdminApiError && error.status === 401 };
}

/**
 * 이 기기 상태를 판단한다(명세 3-3 순서). 공개키도 함께 돌려줘 켜기 버튼 안에서 바로 쓴다
 * (사파리는 사용자 동작 안에서만 권한을 물으므로 그 전에 await를 두지 않기 위해).
 */
export async function checkPushDevice(): Promise<{
  device: PushDeviceState;
  publicKey: string | null;
}> {
  const environment = readPushEnvironment();
  const environmentKind = pickEnvironmentKind(environment);

  if (environmentKind) {
    return { device: { kind: environmentKind }, publicKey: null };
  }

  let publicKey: string;

  try {
    publicKey = await getPushPublicKey();
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 503) {
      return { device: { kind: 'unavailable' }, publicKey: null };
    }

    return { device: toLoadError(error), publicKey: null };
  }

  if (environment.permission === 'denied') {
    return { device: { kind: 'blocked' }, publicKey };
  }

  try {
    const subscription = await getBrowserSubscription();

    if (!subscription) {
      return { device: { kind: 'off' }, publicKey };
    }

    // 키를 바꿨으면 옛 구독으로는 오지 않는다. 브라우저 구독을 풀고 꺼짐으로 본다.
    if (!isSameServerKey(subscription.options.applicationServerKey, publicKey)) {
      await subscription.unsubscribe();
      return { device: { kind: 'off' }, publicKey };
    }

    const response = await postJson('push/subscription/status', {
      endpoint: subscription.endpoint,
    });
    const state = (await response.json()) as PushSubscriptionState;

    return { device: { endpoint: subscription.endpoint, kind: 'on', state }, publicKey };
  } catch (error) {
    // 서버에 내 구독이 없음(다른 관리자 것이거나 지워짐): 브라우저 구독은 두고 꺼짐으로 본다.
    // 켜면 그 구독으로 PUT해 지금 관리자로 넘어온다.
    if (error instanceof AdminApiError && error.status === 404) {
      return { device: { kind: 'off' }, publicKey };
    }

    return { device: toLoadError(error), publicKey };
  }
}

export type EnableResult =
  | { kind: 'on'; device: PushDeviceState }
  | { kind: 'dismissed' }
  | { kind: 'blocked' }
  | { kind: 'limit' }
  | { kind: 'failed' };

/**
 * 이 기기에서 푸시 받기. 버튼 누름 처리 안에서 맨 먼저 권한을 묻는다(사파리).
 * → sw.js 등록 → 구독(공개키) → 서버 저장(PUT). 기기 10대가 넘으면 limit.
 */
export async function enablePushOnThisDevice(publicKey: string): Promise<EnableResult> {
  const permission = await Notification.requestPermission();

  if (permission === 'denied') {
    return { kind: 'blocked' };
  }

  if (permission !== 'granted') {
    return { kind: 'dismissed' };
  }

  try {
    await navigator.serviceWorker.register(SERVICE_WORKER_PATH, {
      scope: '/',
      updateViaCache: 'none',
    });
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();

    if (subscription && !isSameServerKey(subscription.options.applicationServerKey, publicKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }

    subscription ??= await registration.pushManager.subscribe({
      applicationServerKey: base64UrlToBytes(publicKey),
      userVisibleOnly: true,
    });

    const response = await postJson('push/subscription', toSubscriptionBody(subscription), 'PUT');
    const state = (await response.json()) as PushSubscriptionState;

    return { device: { endpoint: subscription.endpoint, kind: 'on', state }, kind: 'on' };
  } catch (error) {
    if (error instanceof AdminApiError && error.status === 409) {
      return { kind: 'limit' };
    }

    return { kind: 'failed' };
  }
}

/** 이 기기에서 끄기: 서버 구독을 지우고 브라우저 구독도 푼다. 서버에서 못 지우면 던진다. */
export async function disablePushOnThisDevice(endpoint: string): Promise<void> {
  await postJson('push/subscription/remove', { endpoint });
  const subscription = await getBrowserSubscription().catch(() => null);

  if (subscription?.endpoint === endpoint) {
    await subscription.unsubscribe().catch(() => false);
  }
}

/** 이 기기에만 시험 알림. 10초 안에 다시 누르면 AdminApiError(429) */
export async function sendPushTest(endpoint: string): Promise<void> {
  await postJson('push/subscription/test', { endpoint });
}
