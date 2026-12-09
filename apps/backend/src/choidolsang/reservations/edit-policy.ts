import type { ChoidolsangReservationStatus } from '../../generated/prisma/client';

/**
 * 예약을 고칠 수 있는 상태(ADR-0029 결정 5).
 * 임시: 예전 업무 완료 예약에 지출을 소급해 넣는 동안 completed도 연다(모든 칸 수정 가능, 완료 상태·완료 일시는 그대로).
 * 되돌릴 때: ['reserved'] 로 바꾼다. 백엔드의 다른 곳·화면은 고치지 않는다(화면은 응답의 isEditable을 따른다).
 * 단델리온 C7은 이 상수를 쓰지 않고 계속 예약중만 고친다.
 * 사람이 확정해야 함: 완료 예약을 고치면 그 완료 달의 매출이 바뀐다.
 */
export const EDITABLE_RESERVATION_STATUSES: readonly ChoidolsangReservationStatus[] = [
  'reserved',
  'completed',
];

export function isEditableReservationStatus(status: ChoidolsangReservationStatus): boolean {
  return EDITABLE_RESERVATION_STATUSES.includes(status);
}
