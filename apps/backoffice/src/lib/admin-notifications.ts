import { type AdminService, requestAdminApi } from '@/lib/admin-auth-api';

// 백오피스 헤더 알림 (ADR-0013, 굿플레이스는 ADR-0016). 알림은 서비스마다 따로 있고, 관리자 공용이다.
// 서비스가 알림을 쓰려면 ADMIN_NOTIFICATION_SERVICES에 넣고 백엔드에 같은 모양의 API를 둔다:
//   GET  /admin/<service>/notifications            → { items, unreadCount }
//   POST /admin/<service>/notifications/read-all
//   POST /admin/<service>/notifications/:id/read

export type AdminNotification = {
  id: string;
  kind: string;
  /** 굵은 제목 한 줄 */
  title: string;
  /** 설명 한 줄 */
  body: string;
  /** 설명 앞에 고정폭으로 보이는 번호 (예: 예약 번호) */
  refCode: string | null;
  /** 누르면 갈 백오피스 경로 */
  linkPath: string;
  /** 알림 시각 (ISO 8601) */
  createdAt: string;
  readAt: string | null;
};

export type AdminNotificationList = {
  items: AdminNotification[];
  unreadCount: number;
};

/** 헤더에 알림 종을 보이는 서비스 */
export const ADMIN_NOTIFICATION_SERVICES: Record<AdminService, boolean> = {
  choidolsang: true,
  goodplace: true,
};

/** 번호 앞 말. 종류별로 다르다 (예: 예약 R7K3FQ9A, 케이스 K7K3FQ9A) */
export const NOTIFICATION_REF_LABELS: Record<string, string> = {
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  contract_overdue: '케이스',
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  meeting_idle: '케이스',
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  reservation_overdue: '예약',
};

/** 화면에서 처리(업무 완료·계약완료·취소 등)한 뒤 알림을 바로 다시 불러오게 하는 브라우저 이벤트 */
export const NOTIFICATIONS_REFRESH_EVENT = 'admin-notifications:refresh';

export function refreshNotifications(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH_EVENT));
}

function notificationsPath(service: AdminService): string {
  return `${service}/notifications`;
}

export async function listNotifications(service: AdminService): Promise<AdminNotificationList> {
  const response = await requestAdminApi(notificationsPath(service));

  return (await response.json()) as AdminNotificationList;
}

export async function readNotification(service: AdminService, id: string): Promise<void> {
  await requestAdminApi(`${notificationsPath(service)}/${encodeURIComponent(id)}/read`, {
    method: 'POST',
  });
}

export async function readAllNotifications(service: AdminService): Promise<void> {
  await requestAdminApi(`${notificationsPath(service)}/read-all`, { method: 'POST' });
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** 방금, N분 전, N시간 전, N일 전 */
export function formatRelativeTime(isoDateTime: string, now: number): string {
  const elapsed = now - new Date(isoDateTime).getTime();

  if (elapsed < MINUTE_MS) {
    return '방금';
  }

  if (elapsed < HOUR_MS) {
    return `${Math.floor(elapsed / MINUTE_MS)}분 전`;
  }

  if (elapsed < DAY_MS) {
    return `${Math.floor(elapsed / HOUR_MS)}시간 전`;
  }

  return `${Math.floor(elapsed / DAY_MS)}일 전`;
}

/** 백오피스 안 경로만 따라간다 (다른 사이트·스크립트 주소 막기) */
export function isInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}
