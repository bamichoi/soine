import { applyDecorators } from '@nestjs/common';
import { IsIn, IsNumber, IsOptional, IsUUID, Matches, Max, Min, ValidateIf } from 'class-validator';
import {
  DateTimeField,
  ManwonField,
  OptionalText,
  RequiredText,
} from '../../common/goodplace-fields';
import { ListQueryDto } from '../../common/list-query';
import { LOG_CONTENT_MAX_LENGTH } from '../../common/log-record.dto';
import { SCHEDULE_MEMO_MAX_LENGTH } from '../../common/meeting-schedules';

export const INFLOW_SOURCES = ['naver_land', 'instagram', 'other'] as const;
export type InflowSource = (typeof INFLOW_SOURCES)[number];

/** 희망 평수(평): 0.01 ~ 100,000, 소수 둘째 자리까지 */
export function PyeongField() {
  return applyDecorators(IsNumber({ maxDecimalPlaces: 2 }), Min(0.01), Max(100_000));
}
export const MEETING_STATUSES = [
  'meeting',
  'contracting',
  'contracted',
  'contract_cancelled',
  'stopped',
] as const;

/**
 * 미팅 추가·수정에 공통으로 쓰는 항목. 상태는 계약·중단으로만 바뀌므로 받지 않는다.
 * 필수는 미팅 이름뿐이고 자세한 항목은 선택이다(값 null 허용, 빈 글은 null로 저장, ADR-0026 9절).
 * 첫 미팅 일시(meetAt)는 일정으로 고치므로 여기 없다(만들기·단델리온 G5·G6만 받는다).
 */
export class MeetingFieldsDto {
  @RequiredText(100)
  title!: string;

  @OptionalText(200)
  interestArea?: string | null;

  @OptionalText(200)
  desiredBusiness?: string | null;

  /** 희망 평수 범위(평). 하나만 넣어도 되고, 둘 다 있으면 최소 ≤ 최대 */
  @IsOptional()
  @PyeongField()
  desiredPyeongMin?: number | null;

  @IsOptional()
  @PyeongField()
  desiredPyeongMax?: number | null;

  @OptionalText(50)
  desiredFloor?: string | null;

  @IsOptional()
  @ManwonField()
  desiredRent?: number | null;

  @IsOptional()
  @ManwonField()
  maxDeposit?: number | null;

  @IsOptional()
  @ManwonField()
  maxPremium?: number | null;

  @IsOptional()
  @IsIn(INFLOW_SOURCES)
  inflowSource?: InflowSource | null;

  /** 유입 경로가 기타일 때 필수 */
  @ValidateIf((dto: MeetingFieldsDto) => dto.inflowSource === 'other')
  @RequiredText(100)
  inflowSourceDetail?: string | null;
}

/** 첫 미팅 일시까지 받는 항목 (미팅 만들기, 단델리온 G5·G6) */
export class MeetingFieldsWithMeetAtDto extends MeetingFieldsDto {
  /** 첫 미팅 일시 (시간대 포함) */
  @DateTimeField()
  meetAt!: string;
}

/**
 * 미팅 추가. 고객은 고객 번호로 고르고, 첫 미팅 일시로 첫 일정을 함께 만든다.
 * 미팅 내용이 있으면 로그의 첫 기록이 된다(없으면 기록 없이 만든다).
 */
export class CreateMeetingDto extends MeetingFieldsWithMeetAtDto {
  @Matches(/^[0-9A-Za-z]{1,16}$/)
  customerCode!: string;

  @OptionalText(LOG_CONTENT_MAX_LENGTH)
  content?: string | null;
}

/** 미팅 수정(백오피스). 첫 미팅 일시는 미팅 일정에서 고친다. */
export class UpdateMeetingDto extends MeetingFieldsDto {}

/** 미팅 일정 더하기·고치기 */
export class MeetingScheduleDto {
  /** 미팅 일시 (시간대 포함) */
  @DateTimeField()
  meetAt!: string;

  @OptionalText(SCHEDULE_MEMO_MAX_LENGTH)
  memo?: string | null;
}

export const MEETING_SEARCH_FIELDS = [
  'all',
  'code',
  'title',
  'customer',
  'phone',
  'interestArea',
  'desiredBusiness',
] as const;
export type MeetingSearchField = (typeof MEETING_SEARCH_FIELDS)[number];
export const MEETING_SORT_FIELDS = [
  'meetAt',
  'title',
  'customer',
  'interestArea',
  'desiredBusiness',
  'status',
] as const;
export type MeetingSortField = (typeof MEETING_SORT_FIELDS)[number];

export class ListMeetingsQueryDto extends ListQueryDto {
  @IsOptional()
  @IsIn(MEETING_STATUSES)
  status?: (typeof MEETING_STATUSES)[number];

  @IsOptional()
  @IsIn(MEETING_SEARCH_FIELDS)
  field?: MeetingSearchField;

  @IsOptional()
  @IsIn(MEETING_SORT_FIELDS)
  sort?: MeetingSortField;
}

export class AddMeetingListingDto {
  @IsUUID()
  listingId!: string;
}
