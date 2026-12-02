import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import {
  DateOnlyField,
  DateTimeField,
  ManwonField,
  OptionalText,
  RequiredText,
  trimToNull,
} from '../../../goodplace/common/goodplace-fields';
import { LOG_CONTENT_MAX_LENGTH } from '../../../goodplace/common/log-record.dto';
import { SCHEDULE_MEMO_MAX_LENGTH } from '../../../goodplace/common/meeting-schedules';
import {
  INFLOW_SOURCES,
  type InflowSource,
  MeetingFieldsWithMeetAtDto,
  PyeongField,
} from '../../../goodplace/meetings/dto/meeting.dto';
import { ExpectedUpdatedAtField, KeyRequired } from './dandelion-fields';

/**
 * G5 미팅 추가. 고객은 UUID로 고른다(연동 계층이 고객 번호로 바꿔 서비스에 넘긴다, ADR-0020 1-2).
 * 고객·미팅 이름·첫 미팅 일시만 필수이고 나머지는 키를 빼거나 null로 보낼 수 있다(ADR-0026 9절).
 * 첫 미팅 일시로 첫 일정을 함께 만든다. 미팅 내용(content)이 있으면 로그의 첫 기록이 된다. 금액은 만원 단위다.
 */
export class DandelionCreateMeetingDto extends MeetingFieldsWithMeetAtDto {
  @IsUUID()
  customerId!: string;

  @OptionalText(LOG_CONTENT_MAX_LENGTH)
  content?: string | null;
}

/** 키는 꼭 보내고 값은 null을 허용한다(null이면 비운다). 값이 있으면 뒤 검사를 한다. */
function NullableKey(...decorators: PropertyDecorator[]) {
  return applyDecorators(
    KeyRequired(),
    ValidateIf((_object, value) => value !== null),
    ...decorators,
  );
}

/** 빈 글은 null로 바꾼 뒤 NullableKey로 검사한다. */
function NullableTextKey(maxLength: number) {
  return applyDecorators(Transform(trimToNull), NullableKey(IsString(), MaxLength(maxLength)));
}

/**
 * G6 미팅 수정(전체 교체, ADR-0022 4-2 고친 점 1). 고객과 상태는 바꾸지 않는다.
 * 선택 항목도 키는 모두 보내야 하고 값은 null을 허용한다(null이면 비운다, 키가 빠지면 400. ADR-0026 D-8).
 * meetAt이 지금 첫 미팅 일시와 다르면 첫 일정 시각을 그 값으로 고친다(ADR-0026 결정 7).
 */
export class DandelionUpdateMeetingDto {
  @RequiredText(100)
  title!: string;

  @NullableTextKey(200)
  interestArea!: string | null;

  @NullableTextKey(200)
  desiredBusiness!: string | null;

  @NullableKey(PyeongField())
  desiredPyeongMin!: number | null;

  @NullableKey(PyeongField())
  desiredPyeongMax!: number | null;

  @NullableTextKey(50)
  desiredFloor!: string | null;

  @NullableKey(ManwonField())
  desiredRent!: number | null;

  @NullableKey(ManwonField())
  maxDeposit!: number | null;

  @NullableKey(ManwonField())
  maxPremium!: number | null;

  @NullableKey(IsIn(INFLOW_SOURCES))
  inflowSource!: InflowSource | null;

  /** 유입 경로가 기타일 때 필수, 아니면 null로 저장한다(키는 보내야 한다) */
  @Transform(trimToNull)
  @KeyRequired()
  @ValidateIf(
    (dto: DandelionUpdateMeetingDto, value) => dto.inflowSource === 'other' || value !== null,
  )
  @IsString()
  @MaxLength(100)
  inflowSourceDetail!: string | null;

  /** 첫 미팅 일시 (시간대 포함) */
  @DateTimeField()
  meetAt!: string;

  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}

/** G17 미팅 일정 더하기. memo 키는 꼭 보내고 값은 null을 허용한다. */
export class DandelionAddMeetingScheduleDto {
  /** 미팅 일시 (시간대 포함) */
  @DateTimeField()
  meetAt!: string;

  @NullableTextKey(SCHEDULE_MEMO_MAX_LENGTH)
  memo!: string | null;
}

/** G18 미팅 일정 고치기(전체 교체). expectedUpdatedAt은 일정(meeting_schedules)의 updatedAt이다. */
export class DandelionUpdateMeetingScheduleDto extends DandelionAddMeetingScheduleDto {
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
