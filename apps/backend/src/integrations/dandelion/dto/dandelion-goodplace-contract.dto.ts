import { IsIn, IsUUID, ValidateIf } from 'class-validator';
import { RequiredText } from '../../../goodplace/common/goodplace-fields';
import { LOG_CONTENT_MAX_LENGTH } from '../../../goodplace/common/log-record.dto';
import {
  CONTRACT_STATUSES,
  ContractFieldsDto,
} from '../../../goodplace/contracts/dto/contract.dto';
import { AllowedOnlyWhen, ExpectedUpdatedAtField } from './dandelion-fields';
import { DANDELION_STOPPABLE_MEETING_STATUSES } from './dandelion-goodplace-meeting.dto';

/** 계약을 시작할 수 있는 미팅 상태(미팅중·계약취소). 미팅 중단과 같다. */
export const DANDELION_CONTRACTABLE_MEETING_STATUSES = DANDELION_STOPPABLE_MEETING_STATUSES;

/**
 * G13 계약 진행. 미팅에서 매물 하나를 골라 계약을 만든다(미팅 매물에 없던 매물이면 함께 더한다).
 * 되돌릴 수 없다(계약은 지울 수 없고 취소만 된다). 예정 수입에 들어간다. 금액은 만원 단위다.
 * landlordSameAsClient가 true면 매물 의뢰인 이름·연락처가 계약 임대인으로 복사된다(서비스 동작 그대로).
 * 사람이 확정해야 함: 돈(수입 반영).
 */
export class DandelionCreateContractDto extends ContractFieldsDto {
  /** 계약을 만들 미팅의 UUID */
  @IsUUID()
  meetingId!: string;

  /** 대상 매물의 UUID */
  @IsUUID()
  listingId!: string;

  /** 미팅의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED (ADR-0022 G-6) */
  @IsIn(DANDELION_CONTRACTABLE_MEETING_STATUSES)
  expectedMeetingStatus!: (typeof DANDELION_CONTRACTABLE_MEETING_STATUSES)[number];
}

/** G14 계약 수정(ContractFieldsDto 전체 교체, 계약중일 때만). 수수료가 바뀌면 수입 숫자가 바뀐다. */
export class DandelionUpdateContractDto extends ContractFieldsDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

export const DANDELION_CONTRACT_TARGET_STATUSES = ['completed', 'cancelled'] as const;

/**
 * G15 계약완료(completed, contracting에서만), G16 계약취소(cancelled, contracting·completed에서만).
 * 둘 다 되돌릴 수 없다. G15는 확정 수입에 들어가고, G16은 수입에서 빠진다(완료 뒤 취소 포함, ADR-0019).
 * reason은 취소일 때 필수이고 완료에 보내면 400이다.
 * 사람이 확정해야 함: 돈(수입 반영), 되돌릴 수 없는 상태 변경.
 */
export class DandelionContractStatusDto {
  @IsIn(DANDELION_CONTRACT_TARGET_STATUSES)
  status!: (typeof DANDELION_CONTRACT_TARGET_STATUSES)[number];

  /** 계약의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(CONTRACT_STATUSES)
  expectedStatus!: (typeof CONTRACT_STATUSES)[number];

  /** 취소 사유. 계약과 미팅 로그(contract_cancelled 기록)에 남는다. */
  @ValidateIf(
    (object: DandelionContractStatusDto) =>
      object.status === 'cancelled' || object.reason !== undefined,
  )
  @AllowedOnlyWhen((object: DandelionContractStatusDto) => object.status === 'cancelled')
  @RequiredText(LOG_CONTENT_MAX_LENGTH)
  reason?: string;
}
