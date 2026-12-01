import type { GoodplaceMeetingStatus } from '../../generated/prisma/client';
import { toSeoulDate } from '../common/goodplace-fields';

// 미팅 7일 진척 없음 (ADR-0016 결정 7). 미팅중·계약취소 미팅의 마지막 미팅 기록 날짜(기준일)에서
// 7일 뒤 0시(한국 시각)가 지나면 알림이 생긴다. 기록 날짜는 DATE 컬럼(UTC 자정)이라
// 오늘 한국 날짜(UTC 자정)에서 7일을 뺀 날과 그대로 견준다.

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
export function getMeetingIdleSince(lastRecordedOn: Date): Date {
  return new Date(lastRecordedOn.getTime() + MEETING_IDLE_DAYS * DAY_MS - SEOUL_OFFSET_MS);
}
