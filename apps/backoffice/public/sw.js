// 백오피스 웹 푸시 서비스 워커 (ADR-0027 6-1). 범위는 / (백오피스 전체).
// 빌드 도구를 거치지 않는 정적 파일 하나다. 오프라인 캐시(fetch 처리)는 넣지 않는다.
// - push: 받은 JSON으로 알림을 띄운다. 읽지 못하면 기본 알림(아이폰은 push마다 알림을 꼭 띄워야 한다).
// - notificationclick: 같은 출처의 열린 창이 있으면 그 창에서, 없으면 새 창으로 알림 화면을 연다.
//   백오피스 안 경로가 아니면 / 로 연다. 눌러도 읽음으로 바꾸지 않는다(종 목록에서 누를 때 읽음).
// - pushsubscriptionchange: 새 구독을 서버에 다시 저장한다(세션이 끊겼으면 실패해도 둔다).

const FALLBACK_TITLE = '소이네 · 새 알림이 있어요';
const FALLBACK_BODY = '알림 종에서 확인해 주세요.';
const APP_ICON = '/images/app/app-192.png';
const BADGE = '/images/push/badge-96.png';

/** 백오피스 안 경로인지 (백오피스 isInternalPath와 같은 규칙) */
function isInternalPath(path) {
  return (
    typeof path === 'string' &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/\\')
  );
}

function readMessage(event) {
  try {
    const data = event.data ? event.data.json() : null;

    if (data && typeof data.title === 'string' && data.title) {
      return data;
    }
  } catch {
    // 본문을 못 읽으면 기본 알림을 띄운다.
  }

  return null;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  const message = readMessage(event);
  const title = message ? message.title : FALLBACK_TITLE;
  const options = {
    badge: BADGE,
    body: message && typeof message.body === 'string' ? message.body : FALLBACK_BODY,
    data: { url: message && isInternalPath(message.url) ? message.url : '/' },
    icon: message && isInternalPath(message.icon) ? message.icon : APP_ICON,
    lang: 'ko',
  };

  if (message && typeof message.tag === 'string' && message.tag) {
    options.tag = message.tag;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

async function openPath(path) {
  const target = new URL(isInternalPath(path) ? path : '/', self.location.origin);
  const windows = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  const sameOrigin = windows.find((client) => new URL(client.url).origin === target.origin);

  if (sameOrigin) {
    const focused = await sameOrigin.focus();
    const client = focused || sameOrigin;

    if ('navigate' in client) {
      try {
        await client.navigate(target.href);
        return;
      } catch {
        // 이 창을 옮기지 못하면 새 창을 연다.
      }
    }
  }

  await self.clients.openWindow(target.href);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  event.waitUntil(openPath(data.url));
});

async function resubscribe(event) {
  const subscription =
    event.newSubscription ||
    (event.oldSubscription
      ? await self.registration.pushManager.subscribe(event.oldSubscription.options)
      : null);

  if (!subscription) {
    return;
  }

  const json = subscription.toJSON();

  try {
    await fetch('/api/admin/push/subscription', {
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: { auth: json.keys.auth, p256dh: json.keys.p256dh },
      }),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      method: 'PUT',
    });
  } catch {
    // 로그인이 끊겼거나 서버에 닿지 않으면 다음에 계정 페이지를 열 때 맞춘다.
  }
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(resubscribe(event));
});
