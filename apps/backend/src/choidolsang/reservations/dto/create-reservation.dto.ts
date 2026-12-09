import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PAGE_SIZES, type PageSize } from '../../../common/page-size';
import { cleanStringList } from '../../concepts/dto/concept.dto';
import {
  DateOnlyField,
  KakaoNicknameField,
  OptionalInquiryContentField,
} from '../../inquiries/dto/create-inquiry.dto';

export const BABY_GENDERS = ['boy', 'girl'] as const;
/** 예약 담당자 (고정 목록, ADR-0012). 화면 이름은 프론트 라벨 상수에 둔다. */
export const RESERVATION_ASSIGNEES = ['choi_gilwoo', 'jo_yura'] as const;
export type ReservationAssignee = (typeof RESERVATION_ASSIGNEES)[number];
/** 담당자 필터에서 '담당자 없음(미정)' */
export const RESERVATION_ASSIGNEE_NONE = 'none';
export const RESERVATION_AMOUNT_MAX = 100_000_000;
export const DEFAULT_DEPOSIT_AMOUNT = 50_000;
export const EXTRA_COMPONENTS_MAX_COUNT = 50;
export const EXTRA_COMPONENT_MAX_LENGTH = 200;
export const RESERVATION_REQUESTS_MAX_LENGTH = 2000;
/** 지출 항목 (ADR-0029). 지금은 떡값 하나. DB enum(choidolsang.expense_category)과 함께 늘린다. */
export const EXPENSE_CATEGORIES = ['rice_cake'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
/** 예약 하나에 넣을 수 있는 지출 줄 수 */
export const RESERVATION_EXPENSES_MAX_COUNT = 20;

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

/** 예약 추가·수정에 공통으로 쓰는 항목. 수정할 때도 모두 다시 보낸다. 금액은 원 단위 정수다. */
export class ReservationFieldsDto {
  /** 예약자 성함 */
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  customerName!: string;

  /** 예약자 연락처. 하이픈·공백은 지우고 숫자만 받는다 (예: 01012345678) */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s-]/g, '') : value,
  )
  @IsString()
  // 휴대폰 번호만 받는다: 010 + 8자리 (010-0000-0000)
  @Matches(/^010\d{8}$/, { message: 'customerPhone must be a mobile number like 010-1234-5678' })
  customerPhone!: string;

  /** 행사 날짜·시간 (시간대 포함 ISO 8601) */
  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'eventAt must include a time zone' })
  eventAt!: string;

  /** 행사 장소 */
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  eventLocation!: string;

  /** 아기 이름 */
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  babyName!: string;

  /** 아기 성별 */
  @IsIn(BABY_GENDERS)
  babyGender!: (typeof BABY_GENDERS)[number];

  /** 돌상 컨셉 ID */
  @IsUUID()
  conceptId!: string;

  /** 참석 인원 */
  @IsInt()
  @Min(1)
  @Max(10_000)
  guestCount!: number;

  /** 스냅 촬영 포함 여부 */
  @IsBoolean()
  hasSnap!: boolean;

  /** 추가 요청 사항 */
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(RESERVATION_REQUESTS_MAX_LENGTH)
  requests?: string | null;

  /** 추가 요청 구성품 목록 */
  @IsOptional()
  @Transform(cleanStringList)
  @IsArray()
  @ArrayMaxSize(EXTRA_COMPONENTS_MAX_COUNT)
  @IsString({ each: true })
  @MaxLength(EXTRA_COMPONENT_MAX_LENGTH, { each: true })
  extraComponents?: string[];

  /** 최종 결제 금액 (원). 지출 포함. 지출 합계보다 작으면 400(ADR-0029) */
  @IsInt()
  @Min(0)
  @Max(RESERVATION_AMOUNT_MAX)
  totalAmount!: number;

  /** 예약금 (원). 보내지 않으면 50,000원 */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(RESERVATION_AMOUNT_MAX)
  depositAmount?: number;

  /** 예약 확정 날짜 (YYYY-MM-DD) */
  @DateOnlyField()
  confirmedOn!: string;

  /** 담당자. 한 명 이상, 겹치지 않게 */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(RESERVATION_ASSIGNEES.length)
  @ArrayUnique()
  @IsIn(RESERVATION_ASSIGNEES, { each: true })
  assignees!: ReservationAssignee[];
}

/**
 * 지출 한 줄의 항목·금액. 금액은 0원 이상 정수(0원 허용, 2026-12-09 사용자 결정).
 * 백오피스 지출 목록 줄과 단델리온 C13·C14가 함께 쓴다.
 */
export class ExpenseFieldsDto {
  @IsIn(EXPENSE_CATEGORIES)
  category!: ExpenseCategory;

  /** 금액 (원) */
  @IsInt()
  @Min(0)
  @Max(RESERVATION_AMOUNT_MAX)
  amount!: number;
}

/** 백오피스 지출 목록의 한 줄 */
export class ReservationExpenseInputDto extends ExpenseFieldsDto {
  /** 이미 있는 줄이면 그 id. 새 줄이면 빼고 보낸다(만들기에서는 보낼 수 없다) */
  @IsOptional()
  @IsUUID()
  id?: string;
}

/**
 * 백오피스 예약 만들기·바로 예약·수정 공통 항목(ADR-0029 결정 3).
 * 지출(expenses)은 여기에만 둔다. 단델리온 C6·C7 DTO는 ReservationFieldsDto를 상속하므로 expenses를 보내면 400이다.
 */
export class AdminReservationFieldsDto extends ReservationFieldsDto {
  /**
   * 지출 목록 전체. 만들 때 빠지면 지출 없음. 수정 때 빠지거나 null이면 그대로 두고,
   * 보내면 id 있는 줄은 고치고, id 없는 줄은 더하고, 목록에 없는 줄은 지운다.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RESERVATION_EXPENSES_MAX_COUNT)
  @ValidateNested({ each: true })
  @Type(() => ReservationExpenseInputDto)
  expenses?: ReservationExpenseInputDto[] | null;
}

/** 문의에서 예약을 만든다. */
export class CreateReservationDto extends AdminReservationFieldsDto {
  /** 예약을 만들 문의의 문의 번호 */
  @Transform(trimString)
  @IsString()
  @Matches(/^[0-9A-Za-z]{1,16}$/)
  inquiryCode!: string;
}

/**
 * 일정에서 바로 예약한다(ADR-0028). 문의는 같은 트랜잭션에서 함께 만든다.
 * 카카오톡 닉네임·문의 내용은 선택이며, 문의 내용이 있으면 문의의 첫 기록이 된다.
 */
export class CreateDirectReservationDto extends AdminReservationFieldsDto {
  /** 고객 카카오톡 닉네임 (선택, 최대 50자) */
  @KakaoNicknameField()
  kakaoNickname?: string | null;

  /** 처음 연락해 온 내용 (선택, 최대 5000자) */
  @OptionalInquiryContentField()
  inquiryContent?: string | null;
}

/**
 * 예약을 고친다(예약중, 임시로 업무 완료 포함 — edit-policy.ts). 이어진 문의는 바꿀 수 없다.
 * inquiryContent를 보내면 이어진 문의의 문의 내용(첫 기록)을 고친다. null이면 비우고, 빠지면 그대로 둔다.
 */
export class UpdateReservationDto extends AdminReservationFieldsDto {
  /** 문의 내용 (선택, 최대 5000자) */
  @OptionalInquiryContentField()
  inquiryContent?: string | null;
}

/**
 * 예약을 취소환불한다. 환불액(원)을 보내지 않으면 환불 규칙값(ADR-0012)을 쓴다.
 * 0 ~ 예약금 범위만 받는다(예약금보다 크면 400, 서비스에서 확인).
 */
export class CancelReservationDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(RESERVATION_AMOUNT_MAX)
  refundAmount?: number;
}

/** 검색 항목. all은 모든 항목에서 찾는다. */
export const RESERVATION_SEARCH_FIELDS = [
  'all',
  'code',
  'customerName',
  'customerPhone',
  'babyName',
  'concept',
  'eventLocation',
] as const;
export type ReservationSearchField = (typeof RESERVATION_SEARCH_FIELDS)[number];
export const RESERVATION_SORT_FIELDS = [
  'eventAt',
  'customerName',
  'babyName',
  'concept',
  'totalAmount',
  'status',
] as const;
export type ReservationSortField = (typeof RESERVATION_SORT_FIELDS)[number];
export const RESERVATION_FILTER_STATUSES = ['reserved', 'completed', 'cancelled'] as const;
export const RESERVATION_ASSIGNEE_FILTERS = [
  ...RESERVATION_ASSIGNEES,
  RESERVATION_ASSIGNEE_NONE,
] as const;
export type ReservationAssigneeFilter = (typeof RESERVATION_ASSIGNEE_FILTERS)[number];
export const RESERVATION_SORT_ORDERS = ['asc', 'desc'] as const;
export type ReservationSortOrder = (typeof RESERVATION_SORT_ORDERS)[number];
/** 할 일 필터. completion은 행사 일시가 지났는데 업무 완료가 안 된(예약중) 예약 */
export const RESERVATION_NEEDS = ['completion'] as const;
export type ReservationNeeds = (typeof RESERVATION_NEEDS)[number];

export class ListReservationsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  /** 한 페이지 개수. 10·20·50·100 중 하나, 없으면 20 */
  @IsOptional()
  @Type(() => Number)
  @IsIn(PAGE_SIZES)
  size?: PageSize;

  @IsOptional()
  @IsIn(RESERVATION_SEARCH_FIELDS)
  field?: ReservationSearchField;

  /** 검색어 (부분 일치) */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  /** 상태 필터. 검색어와 따로 고른다. */
  @IsOptional()
  @IsIn(RESERVATION_FILTER_STATUSES)
  status?: (typeof RESERVATION_FILTER_STATUSES)[number];

  /** 담당자 필터. 그 사람이 담당자에 들어 있는 예약, none이면 담당자가 비어 있는(미정) 예약 */
  @IsOptional()
  @IsIn(RESERVATION_ASSIGNEE_FILTERS)
  assignee?: ReservationAssigneeFilter;

  /** completion이면 업무 완료가 필요한 예약만 */
  @IsOptional()
  @IsIn(RESERVATION_NEEDS)
  needs?: ReservationNeeds;

  /** 정렬 열. 없으면 업무 완료가 필요한 예약을 맨 위에 두고, 그 아래는 다가오는 행사가 가까운 순, 지난 행사는 맨 아래(최근 순) */
  @IsOptional()
  @IsIn(RESERVATION_SORT_FIELDS)
  sort?: ReservationSortField;

  @IsOptional()
  @IsIn(RESERVATION_SORT_ORDERS)
  order?: ReservationSortOrder;
}

/** 달력에 표시할 기간. 한국 날짜 기준이며 to는 포함하지 않는다. */
export class ReservationCalendarQueryDto {
  /** 시작 날짜 (YYYY-MM-DD, 포함) */
  @DateOnlyField()
  from!: string;

  /** 끝 날짜 (YYYY-MM-DD, 미포함) */
  @DateOnlyField()
  to!: string;
}
