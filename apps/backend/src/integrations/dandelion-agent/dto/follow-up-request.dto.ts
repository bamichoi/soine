// 후속 평가 시작 본문 (ADR-0023 3). 전역 ValidationPipe(whitelist, forbidNonWhitelisted)가 모르는 필드
// (table, service, actor 등)를 400으로 막는다. 단델리온 본문은 dandelion-agent-follow-ups.ts가
// 이 필드만으로 새로 만든다(camelCase → snake_case).
// 합계·평균은 숫자 속성, 기준 시각은 날짜·시각 속성이어야 한다는 규칙은 여기서 F2를 다시 불러 보지 않는다
// (브라우저가 F2 목록으로 막고, 빠지면 단델리온 400이 막는다. ADR-0023 3).
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
} from 'class-validator';
import {
  FOLLOW_UP_AGGREGATIONS,
  FOLLOW_UP_BACKGROUND_MAX_LENGTH,
  FOLLOW_UP_FILTER_VALUE_MAX_LENGTH,
  FOLLOW_UP_FILTERS_MAX,
  FOLLOW_UP_GOAL_MAX_LENGTH,
  FOLLOW_UP_METRIC_LABEL_MAX_LENGTH,
  FOLLOW_UP_OBSERVATION_DAYS_MAX,
  FOLLOW_UP_OBSERVATION_INTERVALS,
  FOLLOW_UP_PROPERTY_MAX_LENGTH,
  FOLLOW_UP_PROPERTY_PATTERN,
  FOLLOW_UP_WEEKLY_MIN_DAYS,
  UUID_PATTERN,
} from '../dandelion-agent-constants';

type Aggregation = (typeof FOLLOW_UP_AGGREGATIONS)[number];
type ObservationInterval = (typeof FOLLOW_UP_OBSERVATION_INTERVALS)[number];
export type FollowUpFilterValue = string | number | boolean | null;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.toLowerCase() : value;
const isPresent = (value: unknown) => value !== null && value !== undefined;

/** 조건 값: 문자열(200자 이하)·유한한 숫자·참거짓·null. 키가 없으면(undefined) 틀림. */
function IsFilterValue() {
  return ValidateBy({
    name: 'isFilterValue',
    validator: {
      defaultMessage: () => 'value must be a string, a finite number, a boolean or null',
      validate: (value: unknown) =>
        value === null ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value)) ||
        (typeof value === 'string' && value.length <= FOLLOW_UP_FILTER_VALUE_MAX_LENGTH),
    },
  });
}

/** 매주 관찰은 기간 7일 이상(단델리온 규칙) */
function WeeklyNeedsSevenDays() {
  return ValidateBy({
    name: 'weeklyNeedsSevenDays',
    validator: {
      defaultMessage: () => `weekly observation needs at least ${FOLLOW_UP_WEEKLY_MIN_DAYS} days`,
      validate: (value: unknown, args?: ValidationArguments) => {
        const days = (args?.object as { observationDays?: unknown } | undefined)?.observationDays;
        return (
          value !== 'weekly' || (typeof days === 'number' && days >= FOLLOW_UP_WEEKLY_MIN_DAYS)
        );
      },
    },
  });
}

export class FollowUpFilterDto {
  @IsString()
  @MaxLength(FOLLOW_UP_PROPERTY_MAX_LENGTH)
  @Matches(FOLLOW_UP_PROPERTY_PATTERN)
  property!: string;

  @IsFilterValue()
  value!: FollowUpFilterValue;
}

export class FollowUpMetricDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(FOLLOW_UP_METRIC_LABEL_MAX_LENGTH)
  label!: string;

  @Transform(lower)
  @IsString()
  @Matches(UUID_PATTERN)
  objectTypeId!: string;

  @IsIn(FOLLOW_UP_AGGREGATIONS)
  aggregation!: Aggregation;

  /** 합계·평균이면 필수. 건수면 무엇이 와도 null로 보낸다(형식은 검사). */
  @ValidateIf((dto: FollowUpMetricDto) => dto.aggregation !== 'count' || isPresent(dto.property))
  @IsString()
  @MaxLength(FOLLOW_UP_PROPERTY_MAX_LENGTH)
  @Matches(FOLLOW_UP_PROPERTY_PATTERN)
  property?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(FOLLOW_UP_FILTERS_MAX)
  @ValidateNested({ each: true })
  @Type(() => FollowUpFilterDto)
  filters?: FollowUpFilterDto[];

  /** 실행 전과 비교하려면 필수 */
  @ValidateIf((dto: FollowUpMetricDto) => dto.compareBefore === true || isPresent(dto.timeProperty))
  @IsString()
  @MaxLength(FOLLOW_UP_PROPERTY_MAX_LENGTH)
  @Matches(FOLLOW_UP_PROPERTY_PATTERN)
  timeProperty?: string | null;

  @IsOptional()
  @IsBoolean()
  compareBefore?: boolean;
}

/** 지표 자동 생성(F5) 본문. 시작(F3)도 같은 세 칸을 쓴다. */
export class FollowUpMetricSuggestionDto {
  @Transform(lower)
  @IsString()
  @Matches(UUID_PATTERN)
  actionLogId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(FOLLOW_UP_GOAL_MAX_LENGTH)
  goal!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(FOLLOW_UP_BACKGROUND_MAX_LENGTH)
  background!: string;
}

/** 후속 평가 시작(F3). 단델리온 POST /follow-ups FollowUpInput */
export class CreateFollowUpDto extends FollowUpMetricSuggestionDto {
  @IsObject()
  @ValidateNested()
  @Type(() => FollowUpMetricDto)
  metric!: FollowUpMetricDto;

  @IsOptional()
  @IsNumber({ allowInfinity: false, allowNaN: false })
  targetValue?: number | null;

  @IsInt()
  @Min(1)
  @Max(FOLLOW_UP_OBSERVATION_DAYS_MAX)
  observationDays!: number;

  @IsOptional()
  @IsIn(FOLLOW_UP_OBSERVATION_INTERVALS)
  @WeeklyNeedsSevenDays()
  observationInterval?: ObservationInterval;
}
