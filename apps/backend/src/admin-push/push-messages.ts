// 웹 푸시 문구 (ADR-0027 5-2, 8절 D-1). 고객 이름·미팅 이름 같은 자유 입력 값은 넣지 않는다.
// 종류 문장 + 예약·케이스 번호 + 원본 날짜만 쓴다. 문구는 알림 표에 저장하지 않고 보낼 때 만든다.
// 사용 설명서(choidolsang/goodplace notifications.ts)의 푸시 문구 예와 같아야 한다(바꾸면 함께 고친다).

import type { AdminService } from '../admin-session/admin-service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 기기에 보내는 내용. 기기 키로 암호화되어 그 기기에서만 풀린다. */
export type PushMessage = {
  title: string;
  body: string;
  /** 누르면 열 백오피스 안 경로 */
  url: string;
  service: AdminService | null;
  /** 알림마다 달라 서로 덮어쓰지 않는다 */
  tag: string;
  icon: string;
  badge: string;
};

/** 푸시를 만들 때 필요한 알림 값 */
export type PushNotificationSource = {
  id: string;
  kind: string;
  refCode: string | null;
  linkPath: string;
  /** 알림 시각. 지난 예약은 행사 일시, 잔금일 지난 계약은 잔금일 다음 날 0시(한국 시각) */
  createdAt: Date;
};

const SERVICE_LABELS: Record<AdminService, string> = {
  choidolsang: '초이돌상',
  goodplace: '굿플레이스',
};

/** 홈 화면 앱 이름(manifest name과 같다). 시험·기본 알림 제목 앞에 붙인다. */
export const PUSH_APP_NAME = '소이네';
export const PUSH_BADGE_PATH = '/images/push/badge-96.png';
export const PUSH_APP_ICON_PATH = '/images/app/app-192.png';

export function getServiceIconPath(service: AdminService): string {
  return `/images/push/${service}-192.png`;
}

const seoulFormatter = new Intl.DateTimeFormat('ko-KR', {
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Seoul',
});

function seoulParts(date: Date): Record<string, string> {
  return Object.fromEntries(
    seoulFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
}

/** 한국 시각 MM.DD */
export function formatSeoulMonthDay(date: Date): string {
  const parts = seoulParts(date);
  return `${parts.month}.${parts.day}`;
}

/** 한국 시각 MM.DD HH:mm */
export function formatSeoulMonthDayTime(date: Date): string {
  const parts = seoulParts(date);
  return `${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

/** 백오피스 안 경로만 연다(백오피스 isInternalPath와 같은 규칙). 아니면 그 서비스 첫 화면. */
export function toSafePushUrl(path: string, service: AdminService): string {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\')
    ? path
    : `/${service}`;
}

function withRef(label: string, refCode: string | null, text: string): string {
  return refCode ? `${label} ${refCode} · ${text}` : text;
}

type TitleAndBody = { title: string; body: string };

function describe(service: AdminService, source: PushNotificationSource): TitleAndBody {
  const label = SERVICE_LABELS[service];

  switch (`${service}:${source.kind}`) {
    case 'choidolsang:reservation_overdue':
      return {
        body: withRef(
          '예약',
          source.refCode,
          `${formatSeoulMonthDayTime(source.createdAt)} 행사가 끝났어요.`,
        ),
        title: `${label} · 업무 완료가 필요해요`,
      };
    case 'goodplace:contract_overdue':
      // 알림 시각은 잔금일 다음 날 0시(한국 시각)라 하루 앞이 잔금일이다.
      return {
        body: withRef(
          '케이스',
          source.refCode,
          `잔금일 ${formatSeoulMonthDay(new Date(source.createdAt.getTime() - DAY_MS))}이 지났어요.`,
        ),
        title: `${label} · 계약 처리가 필요해요`,
      };
    case 'goodplace:meeting_idle':
      return {
        body: withRef('케이스', source.refCode, '미팅을 한 지 7일이 지났어요.'),
        title: `${label} · 미팅 확인이 필요해요`,
      };
    default:
      // 앞으로 생기는 종류도 기본으로 보낸다. 알림 제목에는 이름이 들어갈 수 있어 쓰지 않는다.
      return { body: '알림 종에서 확인해 주세요.', title: `${label} · 새 알림이 있어요` };
  }
}

/** 서비스 알림 하나의 푸시 내용 */
export function toPushMessage(service: AdminService, source: PushNotificationSource): PushMessage {
  return {
    ...describe(service, source),
    badge: PUSH_BADGE_PATH,
    icon: getServiceIconPath(service),
    service,
    tag: `${service}:${source.id}`,
    url: toSafePushUrl(source.linkPath, service),
  };
}

/** 시험 알림 (이 기기에만) */
export function toTestPushMessage(now: Date): PushMessage {
  return {
    badge: PUSH_BADGE_PATH,
    body: '이 기기에서 푸시 알림을 받을 수 있어요.',
    icon: PUSH_APP_ICON_PATH,
    service: null,
    tag: `test:${now.getTime()}`,
    title: `${PUSH_APP_NAME} · 시험 알림`,
    url: '/',
  };
}
