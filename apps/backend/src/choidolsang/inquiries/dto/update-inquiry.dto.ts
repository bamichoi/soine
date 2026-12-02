import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { InquiryEditableFieldsDto } from './create-inquiry.dto';
import {
  REJECTION_CATEGORIES,
  REJECTION_REASON_MAX_LENGTH,
  type RejectionCategoryValue,
} from './reject-inquiry.dto';

/**
 * 문의 수정. 상태는 상태 전환 API로, 문의 날짜·내용은 로그(첫 문의 수정)에서 바꾼다.
 * 카카오톡 닉네임(필수)과 선택 항목을 모두 다시 보내며, 비운 선택 항목은 null로 저장한다.
 */
export class UpdateInquiryDto extends InquiryEditableFieldsDto {
  /**
   * 거절 사유 종류. 거절된 문의일 때만 반영한다(ADR-0025).
   * 거절 사유(rejectionReason)를 고칠 때는 함께 보내야 한다.
   */
  @ValidateIf(
    (dto: UpdateInquiryDto) =>
      dto.rejectionReason !== undefined || dto.rejectionCategory !== undefined,
  )
  @IsIn(REJECTION_CATEGORIES)
  rejectionCategory?: RejectionCategoryValue;

  /** 거절 사유. 거절된 문의일 때만 반영하고, 보내면 비워 둘 수 없다. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(REJECTION_REASON_MAX_LENGTH)
  rejectionReason?: string;
}
