import { IsIn, IsUUID, ValidateIf } from 'class-validator';
import { DateOnlyField, RequiredText } from '../../../goodplace/common/goodplace-fields';
import { LOG_CONTENT_MAX_LENGTH } from '../../../goodplace/common/log-record.dto';
import { MeetingFieldsDto } from '../../../goodplace/meetings/dto/meeting.dto';
import { ExpectedUpdatedAtField, KeyRequired } from './dandelion-fields';

/**
 * G5 미팅 추가. 고객은 UUID로 고른다(연동 계층이 고객 번호로 바꿔 서비스에 넘긴다, ADR-0020 1-2).
 * 미팅 내용(content)은 로그의 첫 기록이 된다. 금액은 만원 단위다.
 */
export class DandelionCreateMeetingDto extends MeetingFieldsDto {
  @IsUUID()
  customerId!: string;

  @RequiredText(LOG_CONTENT_MAX_LENGTH)
  content!: string;
}

/** G6 미팅 수정(MeetingFieldsDto 전체 교체). 고객과 상태는 바꾸지 않는다. */
export class DandelionUpdateMeetingDto extends MeetingFieldsDto {
  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/**
 * G8 미팅 기록 수정(전체 교체). listingId 키를 꼭 보내야 한다(ADR-0022 G-7).
 * null이면 관련 매물 연결을 끊고, 값이면 그 매물로 바꾼다(새 매물은 그 미팅의 미팅 매물이어야 한다).
 * expectedUpdatedAt은 기록(meeting_records)의 updatedAt이다.
 */
export class DandelionUpdateMeetingRecordDto {
  @DateOnlyField()
  recordedOn!: string;

  @RequiredText(LOG_CONTENT_MAX_LENGTH)
  content!: string;

  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  listingId!: string | null;

  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/** 미팅 중단(G11)을 할 수 있는 미팅 상태 */
export const DANDELION_STOPPABLE_MEETING_STATUSES = ['meeting', 'contract_cancelled'] as const;
/** 미팅 재개(G12)를 할 수 있는 미팅 상태 */
export const DANDELION_RESUMABLE_MEETING_STATUSES = ['stopped'] as const;

/** G11 미팅 중단. 사유는 미팅 로그에 새 기록(stopped)으로 남는다. */
export class DandelionStopMeetingDto {
  /** 미팅의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(DANDELION_STOPPABLE_MEETING_STATUSES)
  expectedStatus!: (typeof DANDELION_STOPPABLE_MEETING_STATUSES)[number];

  @RequiredText(LOG_CONTENT_MAX_LENGTH)
  reason!: string;
}

/** G12 미팅 재개. 사유는 미팅 로그에 새 기록(resumed)으로 남고, 상태는 계약에 따라 다시 계산된다. */
export class DandelionResumeMeetingDto {
  /** 미팅의 지금 상태라고 알고 있는 값. 다르면 409 STATE_CHANGED */
  @IsIn(DANDELION_RESUMABLE_MEETING_STATUSES)
  expectedStatus!: (typeof DANDELION_RESUMABLE_MEETING_STATUSES)[number];

  @RequiredText(LOG_CONTENT_MAX_LENGTH)
  reason!: string;
}
