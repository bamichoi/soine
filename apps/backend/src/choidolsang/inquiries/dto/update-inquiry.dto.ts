import { IsIn, ValidateIf } from 'class-validator';
import { InquiryEditableFieldsDto } from './create-inquiry.dto';
import {
  OptionalRejectionReasonField,
  REJECTION_CATEGORIES,
  type RejectionCategoryValue,
} from './reject-inquiry.dto';

/**
 * 문의 수정. 상태는 상태 전환 API로, 문의 날짜·내용은 로그(첫 문의 수정)에서 바꾼다.
 * 카카오톡 닉네임과 선택 항목을 모두 다시 보내며, 비운 항목은 null로 저장한다(ADR-0028).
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

  /**
   * 거절 사유 글. 거절된 문의일 때만 반영한다. 보내지 않으면 그대로 두고,
   * null·빈 문자열을 보내면 지운다(ADR-0028).
   */
  @OptionalRejectionReasonField()
  rejectionReason?: string | null;
}
