// 조용한 시간 (ADR-0027 8절 D-2). 한국 시각 22:00~08:00에는 푸시를 보내지 않는다.
// 그 사이 생긴 알림은 pushedAt = null로 남아 08:00 작업에서 나간다. 모든 기기가 같다.

const SEOUL_OFFSET_HOURS = 9;
export const QUIET_HOURS_START = 22;
export const QUIET_HOURS_END = 8;

/** 한국 시각 시(0~23) */
export function getSeoulHour(now: Date): number {
  return (now.getUTCHours() + SEOUL_OFFSET_HOURS) % 24;
}

/** 22:00 이상이거나 08:00 전이면 조용한 시간 */
export function isQuietHours(now: Date): boolean {
  const hour = getSeoulHour(now);
  return hour >= QUIET_HOURS_START || hour < QUIET_HOURS_END;
}
