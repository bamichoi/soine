import type { Prisma } from '../../generated/prisma/client';

// 업무 완료가 필요한 예약: 예약중인데 행사 일시가 이미 지났다 (ADR-0013).
// 실제 시각으로 비교한다(행사 시각이 지금보다 앞이면 지남).

export function isOverdueReservation(
  reservation: { status: string; eventAt: Date },
  now: Date,
): boolean {
  return reservation.status === 'reserved' && reservation.eventAt.getTime() < now.getTime();
}

export function buildOverdueWhere(now: Date): Prisma.ChoidolsangReservationWhereInput {
  return { eventAt: { lt: now }, status: 'reserved' };
}
