import { IsIn, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import {
  RESERVATION_AMOUNT_MAX,
  RESERVATION_FILTER_STATUSES,
  ReservationFieldsDto,
} from '../../../choidolsang/reservations/dto/create-reservation.dto';
import { AllowedOnlyWhen, ExpectedUpdatedAtField } from './dandelion-fields';

/** 예약을 만들 수 있는 문의 상태 */
export const DANDELION_RESERVABLE_INQUIRY_STATUSES = ['pending', 'rejected'] as const;

/** C6 문의에서 예약 만들기. 문의는 confirmed가 된다(되돌리려면 예약 취소뿐, 문의는 cancelled). */
export class DandelionCreateReservationDto extends ReservationFieldsDto {
  /** 예약을 만들 문의의 UUID */
  @IsUUID()
  inquiryId!: string;

  /** 문의의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(DANDELION_RESERVABLE_INQUIRY_STATUSES)
  expectedInquiryStatus!: (typeof DANDELION_RESERVABLE_INQUIRY_STATUSES)[number];
}

/** C7 예약 수정(전체 교체, 예약중일 때만) */
export class DandelionUpdateReservationDto extends ReservationFieldsDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

export const DANDELION_RESERVATION_TARGET_STATUSES = ['completed', 'cancelled'] as const;

/**
 * C8 업무 완료(completed), C9 취소환불(cancelled). 둘 다 되돌릴 수 없다.
 * C9는 refundAmount가 필수다(서버가 "지금 시각" 규칙값으로 정하지 않는다). 0 ~ 예약금은 서비스가 확인한다(422).
 * 사람이 확정해야 함: 환불·취소 수익 계산.
 */
export class DandelionReservationStatusDto {
  @IsIn(DANDELION_RESERVATION_TARGET_STATUSES)
  status!: (typeof DANDELION_RESERVATION_TARGET_STATUSES)[number];

  /** 예약의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(RESERVATION_FILTER_STATUSES)
  expectedStatus!: (typeof RESERVATION_FILTER_STATUSES)[number];

  /** 돌려줄 예약금(원). 취소환불일 때 필수, 업무 완료에는 보낼 수 없다. */
  @ValidateIf(
    (object: DandelionReservationStatusDto) =>
      object.status === 'cancelled' || object.refundAmount !== undefined,
  )
  @AllowedOnlyWhen((object: DandelionReservationStatusDto) => object.status === 'cancelled')
  @IsInt()
  @Min(0)
  @Max(RESERVATION_AMOUNT_MAX)
  refundAmount?: number;
}
