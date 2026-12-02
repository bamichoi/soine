import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  DateOnlyField,
  INQUIRY_SHORT_TEXT_MAX_LENGTH,
  InquiryEditableFieldsDto,
  KAKAO_NICKNAME_MAX_LENGTH,
  OptionalInquiryContentField,
} from '../../../choidolsang/inquiries/dto/create-inquiry.dto';
import { INQUIRY_FILTER_STATUSES } from '../../../choidolsang/inquiries/dto/list-inquiries-query.dto';
import {
  OptionalRejectionReasonField,
  REJECTION_CATEGORIES,
  REJECTION_REASON_MAX_LENGTH,
  type RejectionCategoryValue,
} from '../../../choidolsang/inquiries/dto/reject-inquiry.dto';
import { AllowedOnlyWhen, ExpectedUpdatedAtField, KeyRequired } from './dandelion-fields';

function trimToNull({ value }: { value: unknown }) {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * C1 문의 추가. 화면의 CreateInquiryDto와 같되 status·rejectionCategory·rejectionReason은 받지 않는다
 * (항상 pending).
 * 카카오톡 닉네임·문의 내용은 화면과 같이 선택이다(ADR-0028). 문의 내용이 없으면 기록을 만들지 않는다.
 */
export class DandelionCreateInquiryDto extends InquiryEditableFieldsDto {
  /** 문의 날짜 (YYYY-MM-DD) */
  @DateOnlyField()
  inquiredOn!: string;

  /** 첫 문의 내용 (선택). 비면 기록 없이 문의만 만든다. */
  @OptionalInquiryContentField()
  content?: string | null;
}

/**
 * C2 문의 수정(전체 교체). 카카오톡 닉네임과 선택 항목 세 키를 모두 보내야 한다
 * (값은 null 가능, ADR-0028).
 * 빠진 항목이 지워지는 사고를 막기 위해서다(ADR-0020 1-1, ADR-0024).
 */
export class DandelionUpdateInquiryDto {
  /** 카카오톡 닉네임 (최대 50자, 앞뒤 공백 제거) 또는 null. 키는 꼭 보내야 한다. */
  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsString()
  @MaxLength(KAKAO_NICKNAME_MAX_LENGTH)
  kakaoNickname!: string | null;

  /** 희망 예약 일시 (시간대 포함 ISO 8601) 또는 null */
  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'desiredReservationAt must include a time zone' })
  desiredReservationAt!: string | null;

  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsString()
  @MaxLength(INQUIRY_SHORT_TEXT_MAX_LENGTH)
  location!: string | null;

  /** 희망 돌상 컨셉 ID 또는 null */
  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsUUID()
  desiredConceptId!: string | null;

  /**
   * 거절 사유 종류. 거절된 문의일 때만 반영한다(서비스 규칙 그대로, ADR-0025).
   * 보내지 않으면 그대로 둔다. 기존 호출과 맞추려고 rejectionReason과 따로 받는다.
   */
  @IsOptional()
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory?: RejectionCategoryValue;

  /**
   * 거절 사유 글. 거절된 문의일 때만 반영한다(서비스 규칙 그대로).
   * 보내지 않으면 그대로 두고, null·빈 문자열이면 지운다(ADR-0028).
   */
  @OptionalRejectionReasonField()
  rejectionReason?: string | null;

  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/** C3에서 바꿀 수 있는 상태. confirmed(→ C6 예약 만들기)·cancelled(→ C9 예약 취소)는 받지 않는다. */
export const DANDELION_INQUIRY_TARGET_STATUSES = ['rejected', 'pending'] as const;

/** C3 문의 거절·재개 */
export class DandelionInquiryStatusDto {
  @IsIn(DANDELION_INQUIRY_TARGET_STATUSES)
  status!: (typeof DANDELION_INQUIRY_TARGET_STATUSES)[number];

  /** 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(INQUIRY_FILTER_STATUSES)
  expectedStatus!: (typeof INQUIRY_FILTER_STATUSES)[number];

  /**
   * 거절 사유 종류(rejected일 때 필수, ADR-0025). 재개(pending)에 보내면 400.
   */
  @ValidateIf(
    (object: DandelionInquiryStatusDto) =>
      object.status === 'rejected' || object.rejectionCategory !== undefined,
  )
  @AllowedOnlyWhen((object: DandelionInquiryStatusDto) => object.status === 'rejected')
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory?: RejectionCategoryValue;

  /**
   * 거절 사유 글(rejected일 때 선택, 최대 1000자, 비면 null. ADR-0028).
   * 재개(pending)는 서비스가 사유를 받지 않으므로 보내면(null이어도) 400(D-8).
   */
  @ValidateIf(
    (object: DandelionInquiryStatusDto) =>
      object.reason !== undefined && !(object.status === 'rejected' && object.reason === null),
  )
  @AllowedOnlyWhen((object: DandelionInquiryStatusDto) => object.status === 'rejected')
  @Transform(trimToNull)
  @IsString()
  @MaxLength(REJECTION_REASON_MAX_LENGTH)
  reason?: string | null;
}
