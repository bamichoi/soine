import type { GoodplaceMeetingStatus } from '../../generated/prisma/client';
import { toSeoulDate } from '../common/goodplace-fields';

// 미팅 7일 진척 없음 (ADR-0016 결정 7, ADR-0026 D-3·9절 5로 고침). 미팅중·계약취소 미팅에서
// 기준일 = max(마지막 미팅 기록 날짜, 지난 일정 중 가장 늦은 일정의 한국 날짜)이고, 기준일 7일 뒤 0시(한국 시각)가
// 지나면 알림이 생긴다. 다가오는 일정(한국 날짜로 오늘 포함 이후)이 있는 미팅은 대상이 아니다.
// 기록 날짜는 DATE 컬럼(UTC 자정)이라 오늘 한국 날짜(UTC 자정)에서 7일을 뺀 날과 그대로 견준다.

const DAY_MS = 24 * 60 * 60 * 1000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 진척이 없으면 알림을 주는 기간(일) */
export const MEETING_IDLE_DAYS = 7;

/** 알림 대상 미팅 상태. 계약 진행·계약완료·진행중단은 대상이 아니다. */
export const MEETING_IDLE_STATUSES: GoodplaceMeetingStatus[] = ['meeting', 'contract_cancelled'];

/** 기준일이 이 날짜와 같거나 앞이면 지금 알림 대상이다 */
export function getMeetingIdleCutoff(now: Date): Date {
  return new Date(toSeoulDate(now).getTime() - MEETING_IDLE_DAYS * DAY_MS);
}

/** 알림 시각: 기준일 + 7일, 0시 (한국 시각) */
export function getMeetingIdleSince(baseOn: Date): Date {
  return new Date(baseOn.getTime() + MEETING_IDLE_DAYS * DAY_MS - SEOUL_OFFSET_MS);
}

/** 오늘 0시(한국 시각). 이 시각과 같거나 뒤인 일정이 '다가오는 일정'이다. */
export function getSeoulTodayStart(now: Date): Date {
  return new Date(toSeoulDate(now).getTime() - SEOUL_OFFSET_MS);
}

/**
 * 기준일(DATE, UTC 자정) = 마지막 기록 날짜와 지난 일정 중 가장 늦은 일정의 한국 날짜 중 늦은 날.
 * 둘 다 없으면 null(일정이 늘 1개 이상이라 실제로는 생기지 않는다).
 */
export function getMeetingIdleBaseOn(
  lastRecordedOn: Date | null,
  lastPastMeetAt: Date | null,
): Date | null {
  const scheduleOn = lastPastMeetAt ? toSeoulDate(lastPastMeetAt) : null;

  if (!(lastRecordedOn && scheduleOn)) {
    return lastRecordedOn ?? scheduleOn;
  }

  return lastRecordedOn > scheduleOn ? lastRecordedOn : scheduleOn;
}
