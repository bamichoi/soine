import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import type { ChoidolsangRejectionCategory } from '../../../generated/prisma/client';

export const REJECTION_REASON_MAX_LENGTH = 1000;

/** 거절 사유 종류 (ADR-0025). 순서는 화면에 보이는 순서와 같다. */
export const REJECTION_CATEGORIES = [
  'schedule_conflict',
  'price',
  'location',
  'no_response',
  'other',
] as const satisfies readonly ChoidolsangRejectionCategory[];
export type RejectionCategoryValue = (typeof REJECTION_CATEGORIES)[number];

/** 거절 사유 글 (선택, 앞뒤 공백 제거, 비면 null, 최대 1000자. ADR-0028) */
export function OptionalRejectionReasonField() {
  return applyDecorators(
    IsOptional(),
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') {
        return value;
      }

      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }),
    IsString(),
    MaxLength(REJECTION_REASON_MAX_LENGTH),
  );
}

export class RejectInquiryDto {
  /** 거절 사유 종류 (필수) */
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory!: RejectionCategoryValue;

  /** 거절 사유 글 (선택, 비면 null. ADR-0028) */
  @OptionalRejectionReasonField()
  reason?: string | null;
}
