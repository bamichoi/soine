import { IsIn } from 'class-validator';
import {
  ExpenseFieldsDto,
  RESERVATION_FILTER_STATUSES,
} from '../../../choidolsang/reservations/dto/create-reservation.dto';
import { ExpectedUpdatedAtField } from './dandelion-fields';

/**
 * C13 예약 지출 한 줄 더하기(ADR-0029 결정 7-2). category(enum), amount(0 ~ 100,000,000원).
 * expectedStatus는 예약 상태 셋 다 받는다(C8·C9와 같음). 다르면 409 STATE_CHANGED,
 * 같지만 지출을 바꿀 수 없는 상태(취소환불)면 422 INVALID_TRANSITION.
 */
export class DandelionAddExpenseDto extends ExpenseFieldsDto {
  /** 예약의 지금 상태라고 알고 있는 값 */
  @IsIn(RESERVATION_FILTER_STATUSES)
  expectedStatus!: (typeof RESERVATION_FILTER_STATUSES)[number];
}

/** C14 예약 지출 한 줄 고치기(전체 교체). expectedUpdatedAt은 그 지출 줄의 updatedAt */
export class DandelionUpdateExpenseDto extends ExpenseFieldsDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/**
 * C15 예약 지출 한 줄 지우기. DELETE에 JSON 본문을 싣는다(C12와 같음, 본문이 없으면 400).
 * 물리 삭제라 되돌릴 수 없다. expectedUpdatedAt은 그 지출 줄의 updatedAt
 */
export class DandelionDeleteExpenseDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}
