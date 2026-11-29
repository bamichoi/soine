// 예약 취소 환불 규칙 (ADR-0012). 사람이 확정해야 함: 환불·취소 수익 계산.
// 행사일(한국 날짜) 7일 전 당일까지 취소하면 예약금 전액 환불, 그 뒤(6일 전 ~ 행사일 이후)에는 환불하지 않는다.
// 예: 12/10 행사 → 12/3 취소까지 환불, 12/4부터 환불 없음. 취소 날짜는 취소를 누른 시각의 한국 날짜다.

/** 환불 마감일은 행사일에서 며칠 전인가 */
export const REFUND_DEADLINE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 시각의 한국 날짜 (YYYY-MM-DD) */
export function toSeoulDateKey(date: Date): string {
  return new Date(date.getTime() + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

/** 환불 마감일 (YYYY-MM-DD, 이날까지 취소하면 환불) = 행사일(한국 날짜) - 7일 */
export function getRefundDeadline(eventAt: Date): string {
  const eventDay = new Date(`${toSeoulDateKey(eventAt)}T00:00:00.000Z`);
  return new Date(eventDay.getTime() - REFUND_DEADLINE_DAYS * DAY_MS).toISOString().slice(0, 10);
}

/** 그 시각에 취소하면 규칙상 돌려줄 금액 (원) */
export function getDefaultRefundAmount(
  eventAt: Date,
  depositAmount: number,
  cancelledAt: Date,
): number {
  return toSeoulDateKey(cancelledAt) <= getRefundDeadline(eventAt) ? depositAmount : 0;
}
