import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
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

export class RejectInquiryDto {
  /** 거절 사유 종류 (필수) */
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory!: RejectionCategoryValue;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(REJECTION_REASON_MAX_LENGTH)
  reason!: string;
}
