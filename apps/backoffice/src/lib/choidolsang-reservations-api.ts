import { requestAdminApi } from '@/lib/admin-auth-api';
import { type ListQuery, withListParams } from '@/lib/list-query';

export const RESERVATION_STATUSES = ['reserved', 'cancelled', 'completed'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  cancelled: '취소환불',
  completed: '완료',
  reserved: '예약중',
};

export const BABY_GENDERS = ['boy', 'girl'] as const;
export type BabyGender = (typeof BABY_GENDERS)[number];

export const BABY_GENDER_LABELS: Record<BabyGender, string> = {
  boy: '남아',
  girl: '여아',
};

/** 예약 담당자 (고정 목록, ADR-0012). 사람이 늘면 백엔드 enum과 함께 늘린다. */
export const RESERVATION_ASSIGNEES = ['choi_gilwoo', 'jo_yura'] as const;
export type ReservationAssignee = (typeof RESERVATION_ASSIGNEES)[number];

export const RESERVATION_ASSIGNEE_LABELS: Record<ReservationAssignee, string> = {
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  choi_gilwoo: '최길우',
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  jo_yura: '조유라',
};

/** 담당자가 비어 있을 때(담당자 도입 전 예약) 보여 주는 말. 목록 필터 값은 none */
export const ASSIGNEE_UNSET_LABEL = '미정';
export const ASSIGNEE_FILTER_NONE = 'none';

/** 담당자 이름을 '최길우, 조유라'처럼. 비어 있으면 null */
export function formatAssignees(assignees: ReservationAssignee[]): string | null {
  return assignees.length > 0
    ? assignees.map((assignee) => RESERVATION_ASSIGNEE_LABELS[assignee]).join(', ')
    : null;
}

export const DEFAULT_DEPOSIT_AMOUNT = 50_000;
export const RESERVATION_AMOUNT_MAX = 100_000_000;
export const EXTRA_COMPONENTS_MAX_COUNT = 50;
export const EXTRA_COMPONENT_MAX_LENGTH = 200;
export const RESERVATION_REQUESTS_MAX_LENGTH = 2000;

/** 지출 항목 (ADR-0029). 지금은 떡값 하나. 늘면 백엔드 enum과 함께 늘린다. */
export const EXPENSE_CATEGORIES = ['rice_cake'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  rice_cake: '떡값',
};

/** 예약 하나에 넣을 수 있는 지출 줄 수 */
export const RESERVATION_EXPENSES_MAX_COUNT = 20;

/** 예약 지출 한 줄 */
export type ReservationExpense = {
  id: string;
  category: ExpenseCategory;
  /** 금액 (원) */
  amount: number;
};

/** 저장할 때 보내는 지출 한 줄. 이미 있는 줄이면 id를 함께 보낸다(새 줄은 뺀다). */
export type ReservationExpenseInput = {
  id?: string;
  category: ExpenseCategory;
  amount: number;
};

export type Reservation = {
  id: string;
  /** 예약 번호. 예약을 만든 문의의 문의 번호와 같다. */
  code: string;
  /** 예약을 만든 문의의 문의 번호 */
  inquiryCode: string;
  /** 이어진 문의의 문의 내용(그 문의의 첫 기록). 없으면 null */
  inquiryContent: string | null;
  customerName: string;
  /** 예약자 연락처 (숫자만) */
  customerPhone: string;
  /** 행사 날짜·시간 (ISO 8601) */
  eventAt: string;
  eventLocation: string;
  babyName: string;
  babyGender: BabyGender;
  concept: { id: string; name: string; isDeleted: boolean };
  guestCount: number;
  hasSnap: boolean;
  requests: string | null;
  extraComponents: string[];
  /** 최종 결제 금액 (원). 지출 포함 */
  totalAmount: number;
  depositAmount: number;
  /** 잔금 = 최종 결제 금액 - 예약금 */
  balanceAmount: number;
  /** 지출 줄 (보이는 순서). 없으면 [] */
  expenses: ReservationExpense[];
  /** 지출 합계 (원) */
  expenseAmount: number;
  /** 수입 = 최종 결제 금액 - 지출 합계. 업무 완료하면 이 금액이 매출에 잡힌다 */
  incomeAmount: number;
  /** 지금 수정할 수 있는지(백엔드가 정한다. 예약중, 임시로 업무 완료 포함) */
  isEditable: boolean;
  /** 예약 확정 날짜 (YYYY-MM-DD) */
  confirmedOn: string;
  status: ReservationStatus;
  /** 담당자. 비어 있으면 미정 */
  assignees: ReservationAssignee[];
  cancelledAt: string | null;
  /** 취소 때 돌려준 예약금 (원). 취소환불된 예약만 값이 있다. */
  refundAmount: number | null;
  /** 취소 수익 (원) = 예약금 - 환불액. 취소한 날 매출에 들어간다. */
  cancelRevenue: number | null;
  /** 환불 규칙: deadline(YYYY-MM-DD)까지 취소하면 예약금 전액 환불. 기본값은 지금 취소할 때의 규칙값 */
  refundPolicy: { deadline: string; defaultRefundAmount: number };
  completedAt: string | null;
  /** 행사 일시가 지났는데 아직 예약중이라 업무 완료가 필요하다 */
  needsCompletion: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ReservationListResponse = {
  items: Reservation[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  /** 업무 완료가 필요한 예약 수 (검색·필터와 관계없이 전체) */
  needsCompletionCount: number;
};

/** 목록 할 일 필터: ?needs=completion 이면 업무 완료가 필요한 예약만 */
export const RESERVATION_NEEDS_PARAM = 'needs';
export const RESERVATION_NEEDS_COMPLETION = 'completion';
export const NEEDS_COMPLETION_LABEL = '완료 필요';

/** 예약 추가·수정에 공통으로 보내는 항목 */
export type ReservationFieldsInput = Omit<CreateReservationInput, 'inquiryCode'>;

export type CreateReservationInput = {
  inquiryCode: string;
  customerName: string;
  /** 숫자만 또는 하이픈 포함. 서버가 숫자만 저장한다. */
  customerPhone: string;
  eventAt: string;
  eventLocation: string;
  babyName: string;
  babyGender: BabyGender;
  conceptId: string;
  guestCount: number;
  hasSnap: boolean;
  requests: string | null;
  extraComponents: string[];
  /** 최종 결제 금액 (원). 지출 포함. 지출 합계보다 작으면 400 */
  totalAmount: number;
  depositAmount: number;
  confirmedOn: string;
  /** 한 명 이상 */
  assignees: ReservationAssignee[];
  /** 지출 목록 전체. 수정 때 보내면 id 있는 줄은 고치고, 없는 줄은 더하고, 빠진 줄은 지운다. */
  expenses: ReservationExpenseInput[];
};

const RESERVATIONS_PATH = 'choidolsang/reservations';

function reservationPath(code: string): string {
  return `${RESERVATIONS_PATH}/${encodeURIComponent(code)}`;
}

export async function listReservations(query: ListQuery): Promise<ReservationListResponse> {
  const response = await requestAdminApi(withListParams(RESERVATIONS_PATH, query));

  return (await response.json()) as ReservationListResponse;
}

export async function getReservation(code: string): Promise<Reservation> {
  const response = await requestAdminApi(reservationPath(code));

  return (await response.json()) as Reservation;
}

export async function createReservation(input: CreateReservationInput): Promise<Reservation> {
  const response = await requestAdminApi(RESERVATIONS_PATH, {
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });

  return (await response.json()) as Reservation;
}

/** 일정에서 바로 예약할 때 보내는 값. 예약 항목에 카카오톡 닉네임·문의 내용(선택)을 더한다(ADR-0028). */
export type CreateDirectReservationInput = ReservationFieldsInput & {
  kakaoNickname: string | null;
  inquiryContent: string | null;
};

/** 일정에서 바로 예약한다. 문의는 백엔드가 함께 만든다(ADR-0028). */
export async function createDirectReservation(
  input: CreateDirectReservationInput,
): Promise<Reservation> {
  const response = await requestAdminApi(`${RESERVATIONS_PATH}/direct`, {
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });

  return (await response.json()) as Reservation;
}

/**
 * 예약을 고친다(isEditable인 예약만). 취소환불된 예약은 409.
 * inquiryContent는 이어진 문의의 문의 내용을 고친다(null이면 비운다, 빠지면 그대로).
 */
export async function updateReservation(
  code: string,
  input: ReservationFieldsInput & { inquiryContent?: string | null },
): Promise<Reservation> {
  const response = await requestAdminApi(reservationPath(code), {
    body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json' },
    method: 'PATCH',
  });

  return (await response.json()) as Reservation;
}

/**
 * 예약 취소: 예약은 취소환불, 이어진 문의는 취소로 바뀐다.
 * 환불액(원, 0 ~ 예약금)을 함께 보낸다. 범위 밖이면 400
 */
export async function cancelReservation(code: string, refundAmount: number): Promise<Reservation> {
  const response = await requestAdminApi(`${reservationPath(code)}/cancel`, {
    body: JSON.stringify({ refundAmount }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });

  return (await response.json()) as Reservation;
}

/** 업무 완료: 예약이 완료로 바뀐다. 수입(최종 결제 금액 − 지출)이 완료한 날 매출에 반영된다. */
export async function completeReservation(code: string): Promise<Reservation> {
  const response = await requestAdminApi(`${reservationPath(code)}/complete`, { method: 'POST' });

  return (await response.json()) as Reservation;
}

/** 달력 칸에 표시할 짧은 예약 정보 */
export type ReservationCalendarItem = {
  code: string;
  eventAt: string;
  customerName: string;
  /** 예약자 연락처 (숫자만) */
  customerPhone: string;
  eventLocation: string;
  conceptName: string;
  status: ReservationStatus;
  assignees: ReservationAssignee[];
};

/** 한국 날짜 기준 [from, to) 기간의 예약중·완료 예약 (행사 시각 순) */
export async function listCalendarReservations(
  from: string,
  to: string,
): Promise<ReservationCalendarItem[]> {
  const params = new URLSearchParams({ from, to });
  const response = await requestAdminApi(`${RESERVATIONS_PATH}/calendar?${params}`);

  return (await response.json()) as ReservationCalendarItem[];
}
