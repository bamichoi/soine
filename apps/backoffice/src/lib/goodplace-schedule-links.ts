// 굿플레이스 일정 화면으로 돌아가는 주소와 폼의 ?date= 검사. 순수 함수라 단위 테스트에서 바로 부른다.
import { parseDateKey } from './calendar.ts';

/** 폼 주소의 ?date=YYYY-MM-DD. 형식이 틀리거나 없는 날이면 null(없는 것처럼 지금 동작 그대로) */
export function readScheduleDate(value: string | null | undefined): string | null {
  return parseDateKey(value);
}

/** 그날 일정 모달이 열린 일정 화면 주소 */
export function scheduleDayHref(dateKey: string): string {
  const params = new URLSearchParams({ day: dateKey, month: dateKey.slice(0, 7) });
  return `/goodplace/schedule?${params.toString()}`;
}
