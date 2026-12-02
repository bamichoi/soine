import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  OptionalRejectionReasonField,
  REJECTION_CATEGORIES,
  type RejectionCategoryValue,
} from './reject-inquiry.dto';

// 예약확정(confirmed)은 예약을 만들 때, 취소(cancelled)는 예약을 취소할 때만 바뀌므로
// 문의를 추가할 때는 대기·거절만 고를 수 있다.
export const INQUIRY_STATUSES = ['pending', 'rejected'] as const;
export type InquiryStatusValue = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_CONTENT_MAX_LENGTH = 5000;
export const INQUIRY_SHORT_TEXT_MAX_LENGTH = 200;
export const KAKAO_NICKNAME_MAX_LENGTH = 50;

function trimString({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

// 비어 있는 선택 항목은 null로 저장한다.
function trimToNull({ value }: { value: unknown }) {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** 날짜만 받는 항목 (YYYY-MM-DD) */
export function DateOnlyField() {
  return applyDecorators(Matches(/^\d{4}-\d{2}-\d{2}$/), IsISO8601({ strict: true }));
}

/** 문의·기록 내용 (필수, 앞뒤 공백 제거) */
export function InquiryContentField() {
  return applyDecorators(
    Transform(trimString),
    IsString(),
    IsNotEmpty(),
    MaxLength(INQUIRY_CONTENT_MAX_LENGTH),
  );
}

/** 첫 문의 내용 (선택, 앞뒤 공백 제거, 비면 null). 비면 기록을 만들지 않는다(ADR-0028). */
export function OptionalInquiryContentField() {
  return applyDecorators(
    IsOptional(),
    Transform(trimToNull),
    IsString(),
    MaxLength(INQUIRY_CONTENT_MAX_LENGTH),
  );
}

/** 카카오톡 닉네임 (선택, 앞뒤 공백 제거, 비면 null, 최대 50자. ADR-0028) */
export function KakaoNicknameField() {
  return applyDecorators(
    IsOptional(),
    Transform(trimToNull),
    IsString(),
    MaxLength(KAKAO_NICKNAME_MAX_LENGTH),
  );
}

/**
 * 문의 추가·수정에 공통으로 쓰는 항목. 모두 선택이다(ADR-0028).
 * 문의 날짜·내용은 로그에서 따로 고친다.
 */
export class InquiryEditableFieldsDto {
  @KakaoNicknameField()
  kakaoNickname?: string | null;

  /** 희망 예약 일시 (시간대 포함 ISO 8601) */
  @IsOptional()
  @Transform(trimToNull)
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'desiredReservationAt must include a time zone' })
  desiredReservationAt?: string | null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(INQUIRY_SHORT_TEXT_MAX_LENGTH)
  location?: string | null;

  /** 희망 돌상 컨셉 ID. 비우면 null */
  @IsOptional()
  @Transform(trimToNull)
  @IsUUID()
  desiredConceptId?: string | null;
}

export class CreateInquiryDto extends InquiryEditableFieldsDto {
  /** 문의 날짜 (YYYY-MM-DD) */
  @DateOnlyField()
  inquiredOn!: string;

  /** 첫 문의 내용 (선택). 비면 기록 없이 문의만 만든다. */
  @OptionalInquiryContentField()
  content?: string | null;

  @IsOptional()
  @IsIn(INQUIRY_STATUSES)
  status?: InquiryStatusValue;

  /** 거절 사유 종류. 상태가 거절이면 필수, 아니면 무시한다(ADR-0025). */
  @ValidateIf((dto: CreateInquiryDto) => dto.status === 'rejected')
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory?: RejectionCategoryValue | null;

  /** 거절 사유 글 (선택). 상태가 거절일 때만 남기고, 아니면 무시한다. */
  @OptionalRejectionReasonField()
  rejectionReason?: string | null;
}
