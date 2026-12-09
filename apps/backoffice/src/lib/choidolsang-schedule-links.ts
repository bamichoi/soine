// 초이돌상 일정 바로 등록(ADR-0028)의 주소와 값 검사. 순수 함수라 단위 테스트에서 바로 부른다.
import { parseDateKey } from './calendar.ts';

/** 일정 날짜 창에서 고르는 세 가지. 주소 /choidolsang/schedule/new?type= 값이다. */
export const SCHEDULE_ENTRY_TYPES = ['reservation', 'rejected', 'pending'] as const;
export type ScheduleEntryType = (typeof SCHEDULE_ENTRY_TYPES)[number];

/**
 * 날짜 창 `일정 등록`에 보이는 선택지. 거절한 고객 등록은 2026-12-09 사용자 요청으로 숨겼다.
 * 주소(?type=rejected)와 폼은 그대로 열린다. 다시 보이려면 여기에 'rejected'를 되돌린다.
 */
export const SCHEDULE_ENTRY_CHOICES: readonly ScheduleEntryType[] = ['reservation', 'pending'];

/** 고객으로 남기는 두 가지(문의 상태로 저장). 저장 뒤 일정 화면에 확인 한 줄을 띄운다. */
export type ScheduleCustomerType = Exclude<ScheduleEntryType, 'reservation'>;

/** 선택지·폼 제목과 날짜 창 설명 */
export const SCHEDULE_ENTRY_LABELS: Record<
  ScheduleEntryType,
  { title: string; description: string }
> = {
  pending: {
    description: '문의만 하고 결국 예약하지 않은 고객을 남겨요.',
    title: '예약하지 않은 고객 등록',
  },
  rejected: {
    description: '예약을 받지 못한 고객을 거절 사유와 함께 남겨요.',
    title: '거절한 고객 등록',
  },
  reservation: {
    description: '예약을 확정한 고객의 돌잔치 일정을 남겨요.',
    title: '돌잔치 예약 일정 등록',
  },
};

/** 고객을 남긴 뒤 날짜 창 위에 띄우는 확인 문구 */
export const SCHEDULE_SAVED_MESSAGES: Record<ScheduleCustomerType, string> = {
  pending: '예약하지 않은 고객을 남겼습니다.',
  rejected: '거절한 고객을 남겼습니다.',
};

/** 주소의 type. 세 가지가 아니면 null */
export function readScheduleEntryType(value: string | null | undefined): ScheduleEntryType | null {
  return SCHEDULE_ENTRY_TYPES.find((type) => type === value) ?? null;
}

/** 주소의 saved(고객을 남긴 뒤 확인 문구). 두 가지가 아니면 null */
export function readScheduleSaved(value: string | null | undefined): ScheduleCustomerType | null {
  return value === 'rejected' || value === 'pending' ? value : null;
}

/** 폼 주소의 ?date=YYYY-MM-DD. 형식이 틀리거나 없는 날이면 null */
export function readScheduleDate(value: string | null | undefined): string | null {
  return parseDateKey(value);
}

/** 그날 날짜 창이 열린 일정 화면 주소. saved가 있으면 저장 확인 문구를 띄운다. */
export function scheduleDayHref(dateKey: string, saved?: ScheduleCustomerType): string {
  const params = new URLSearchParams({ day: dateKey, month: dateKey.slice(0, 7) });

  if (saved) {
    params.set('saved', saved);
  }

  return `/choidolsang/schedule?${params.toString()}`;
}

/** 날짜 창에서 고른 등록 폼 주소 */
export function scheduleEntryHref(type: ScheduleEntryType, dateKey: string): string {
  const params = new URLSearchParams({ date: dateKey, type });
  return `/choidolsang/schedule/new?${params.toString()}`;
}

/**
 * 희망 예약일시 입력값 → 보낼 값(ADR-0028 Q-5). 날짜·시간 둘 다 비면 null, 시간만 있으면 'invalid'.
 * 일정에서 고른 날짜만 있고 시간이 비어 있으면(dateOnlyAllowed) 막지 않고 그날 0시(한국 시간)로 남긴다.
 */
export function toDesiredReservationAt(
  date: string,
  time: string,
  dateOnlyAllowed: boolean,
): string | null | 'invalid' {
  if (!date && !time) {
    return null;
  }

  if (date && !time && dateOnlyAllowed) {
    return `${date}T00:00:00+09:00`;
  }

  if (!date || !time) {
    return 'invalid';
  }

  return `${date}T${time}:00+09:00`;
}
