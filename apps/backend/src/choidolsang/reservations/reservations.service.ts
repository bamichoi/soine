import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_PAGE_SIZE, type Pagination, toPagination } from '../../common/page-size';
import { runInTransaction, type Transaction } from '../../common/transaction';
import {
  type ChoidolsangBabyGender,
  type ChoidolsangConcept,
  type ChoidolsangExpenseCategory,
  type ChoidolsangReservation,
  type ChoidolsangReservationAssignee,
  type ChoidolsangReservationStatus,
  Prisma,
} from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { generateInquiryCode, normalizeInquiryCode } from '../inquiries/inquiry-code';
import {
  type AdminReservationFieldsDto,
  type CancelReservationDto,
  type CreateDirectReservationDto,
  type CreateReservationDto,
  DEFAULT_DEPOSIT_AMOUNT,
  type ExpenseFieldsDto,
  type ListReservationsQueryDto,
  RESERVATION_ASSIGNEE_NONE,
  RESERVATION_ASSIGNEES,
  RESERVATION_EXPENSES_MAX_COUNT,
  type ReservationAssigneeFilter,
  type ReservationCalendarQueryDto,
  type ReservationExpenseInputDto,
  type ReservationFieldsDto,
  type ReservationNeeds,
  type ReservationSearchField,
  type ReservationSortField,
  type ReservationSortOrder,
  type UpdateReservationDto,
} from './dto/create-reservation.dto';
import { isEditableReservationStatus } from './edit-policy';
import {
  assertExpenseLineAmounts,
  assertReservationAmounts,
  sumExpenses,
  TOO_MANY_EXPENSES_MESSAGE,
  toIncomeAmount,
  totalAfterExpenseChange,
} from './income';
import { buildOverdueWhere, isOverdueReservation } from './overdue';
import { getDefaultRefundAmount, getRefundDeadline } from './refund-policy';

/** 바로 예약에서 문의 번호가 겹칠 때 트랜잭션 전체를 다시 시도하는 횟수 */
const DIRECT_CODE_ATTEMPTS = 5;

/** 예약을 만들 수 있는 문의 상태. 예약확정·취소된 문의는 이미 예약이 있다. */
const RESERVABLE_INQUIRY_STATUSES = new Set(['pending', 'rejected']);

export type ReservationConceptRef = { id: string; name: string; isDeleted: boolean };

/** 예약 지출 한 줄(ADR-0029) */
export type ReservationExpense = {
  id: string;
  category: ChoidolsangExpenseCategory;
  /** 금액 (원) */
  amount: number;
};

export type Reservation = {
  id: string;
  /** 예약 번호. 예약을 만든 문의의 문의 번호와 같다. */
  code: string;
  /** 예약을 만든 문의의 문의 번호 */
  inquiryCode: string;
  /** 이어진 문의의 문의 내용(그 문의의 첫 기록). 기록이 없으면 null */
  inquiryContent: string | null;
  customerName: string;
  /** 예약자 연락처 (숫자만) */
  customerPhone: string;
  eventAt: string;
  eventLocation: string;
  babyName: string;
  babyGender: ChoidolsangBabyGender;
  concept: ReservationConceptRef;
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
  /** 수입 = 최종 결제 금액 - 지출 합계. 업무 완료하면 이 금액이 매출에 잡힌다(ADR-0029) */
  incomeAmount: number;
  /** 지금 수정할 수 있는지(edit-policy.ts). 화면은 이 값으로 [수정]을 보인다 */
  isEditable: boolean;
  /** 예약 확정 날짜 (YYYY-MM-DD) */
  confirmedOn: string;
  status: ChoidolsangReservationStatus;
  /** 담당자. 비어 있으면 미정(담당자 도입 전 예약) */
  assignees: ChoidolsangReservationAssignee[];
  cancelledAt: string | null;
  /** 취소 때 돌려준 예약금 (원). 취소환불된 예약만 값이 있다. */
  refundAmount: number | null;
  /** 취소 수익 (원) = 예약금 - 환불액. 취소 시각 기준 매출에 들어간다. */
  cancelRevenue: number | null;
  /**
   * 환불 규칙(ADR-0012). deadline(한국 날짜)까지 취소하면 예약금 전액 환불.
   * defaultRefundAmount는 지금 취소할 때의 규칙값으로, 취소 창의 기본값이다.
   */
  refundPolicy: { deadline: string; defaultRefundAmount: number };
  completedAt: string | null;
  /** 행사 일시가 지났는데 아직 예약중이라 업무 완료가 필요하다 (ADR-0013) */
  needsCompletion: boolean;
  createdAt: string;
  updatedAt: string;
};

/** 달력 칸에 표시할 짧은 예약 정보 */
export type ReservationCalendarItem = {
  code: string;
  eventAt: string;
  customerName: string;
  /** 예약자 연락처 (숫자만) */
  customerPhone: string;
  eventLocation: string;
  conceptName: string;
  status: ChoidolsangReservationStatus;
  assignees: ChoidolsangReservationAssignee[];
};

/** 달력 조회 기간 최대 길이. 6주짜리 월 달력(42일)을 넉넉히 덮는다. */
export const CALENDAR_MAX_DAYS = 62;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReservationListResponse = {
  items: Reservation[];
  pagination: Pagination;
  /** 업무 완료가 필요한 예약 수. 검색·필터와 관계없이 전체에서 센다(목록 위 안내 줄). */
  needsCompletionCount: number;
};

type ReservationWithRelations = ChoidolsangReservation & {
  concept: ChoidolsangConcept;
  expenses: ReservationExpense[];
  inquiry: { code: string; records: { content: string }[] };
};

/** 문의 내용 = 이어진 문의의 첫 기록(기록 날짜, 남긴 순서로 가장 앞) */
const FIRST_INQUIRY_RECORD = {
  orderBy: [{ recordedOn: 'asc' }, { createdAt: 'asc' }],
  take: 1,
} satisfies Prisma.ChoidolsangInquiryRecordFindManyArgs;

/** 지출 줄 순서: 보이는 순서, 만든 순서, id */
export const EXPENSE_ORDER_BY = [
  { position: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.ChoidolsangReservationExpenseOrderByWithRelationInput[];

const RESERVATION_INCLUDE = {
  concept: true,
  expenses: {
    orderBy: EXPENSE_ORDER_BY,
    select: { amount: true, category: true, id: true },
  },
  inquiry: {
    select: { code: true, records: { ...FIRST_INQUIRY_RECORD, select: { content: true } } },
  },
} satisfies Prisma.ChoidolsangReservationInclude;

function toReservation(reservation: ReservationWithRelations, now = new Date()): Reservation {
  const expenseAmount = sumExpenses(reservation.expenses);

  return {
    assignees: sortAssignees(reservation.assignees),
    babyGender: reservation.babyGender,
    babyName: reservation.babyName,
    balanceAmount: reservation.totalAmount - reservation.depositAmount,
    cancelledAt: reservation.cancelledAt?.toISOString() ?? null,
    cancelRevenue: reservation.cancelRevenue,
    code: reservation.code,
    completedAt: reservation.completedAt?.toISOString() ?? null,
    concept: {
      id: reservation.concept.id,
      isDeleted: reservation.concept.deletedAt !== null,
      name: reservation.concept.name,
    },
    confirmedOn: reservation.confirmedOn.toISOString().slice(0, 10),
    createdAt: reservation.createdAt.toISOString(),
    customerName: reservation.customerName,
    customerPhone: reservation.customerPhone,
    depositAmount: reservation.depositAmount,
    eventAt: reservation.eventAt.toISOString(),
    eventLocation: reservation.eventLocation,
    expenseAmount,
    expenses: reservation.expenses.map(({ amount, category, id }) => ({ amount, category, id })),
    extraComponents: reservation.extraComponents,
    guestCount: reservation.guestCount,
    hasSnap: reservation.hasSnap,
    id: reservation.id,
    incomeAmount: toIncomeAmount(reservation.totalAmount, expenseAmount),
    inquiryCode: reservation.inquiry.code,
    inquiryContent: reservation.inquiry.records[0]?.content ?? null,
    isEditable: isEditableReservationStatus(reservation.status),
    needsCompletion: isOverdueReservation(reservation, now),
    refundAmount: reservation.refundAmount,
    refundPolicy: {
      deadline: getRefundDeadline(reservation.eventAt),
      defaultRefundAmount: getDefaultRefundAmount(
        reservation.eventAt,
        reservation.depositAmount,
        now,
      ),
    },
    requests: reservation.requests,
    status: reservation.status,
    totalAmount: reservation.totalAmount,
    updatedAt: reservation.updatedAt.toISOString(),
  };
}

/** 할 일 필터. completion이면 업무 완료가 필요한 예약만 */
export function buildNeedsWhere(needs: ReservationNeeds | undefined, now: Date): ReservationWhere {
  return needs === 'completion' ? buildOverdueWhere(now) : {};
}

/** 담당자는 고정 목록 순서(최길우 → 조유라)로 둔다. */
function sortAssignees(
  assignees: ChoidolsangReservationAssignee[],
): ChoidolsangReservationAssignee[] {
  return [...new Set(assignees)].sort(
    (a, b) => RESERVATION_ASSIGNEES.indexOf(a) - RESERVATION_ASSIGNEES.indexOf(b),
  );
}

/** 담당자 필터. none은 담당자가 비어 있는(미정) 예약 */
export function buildAssigneeWhere(assignee?: ReservationAssigneeFilter): ReservationWhere {
  if (!assignee) {
    return {};
  }

  return assignee === RESERVATION_ASSIGNEE_NONE
    ? { assignees: { isEmpty: true } }
    : { assignees: { has: assignee } };
}

// 입력을 저장할 값으로 바꾼다. 비운 선택 항목은 null, 날짜만 받는 값은 UTC 자정으로 넣는다.
function toReservationData(input: ReservationFieldsDto, depositAmount: number) {
  return {
    assignees: sortAssignees(input.assignees),
    babyGender: input.babyGender,
    babyName: input.babyName,
    confirmedOn: new Date(`${input.confirmedOn}T00:00:00.000Z`),
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    depositAmount,
    eventAt: new Date(input.eventAt),
    eventLocation: input.eventLocation,
    extraComponents: input.extraComponents ?? [],
    guestCount: input.guestCount,
    hasSnap: input.hasSnap,
    requests: input.requests ?? null,
    totalAmount: input.totalAmount,
  };
}

/**
 * 만들기 금액 검사. 예약금(보내지 않으면 50,000원)·지출 합계가 최종 결제 금액보다 크면 400.
 * 만들 때는 지출 줄에 id를 보낼 수 없다(400). 문의에서 예약·바로 예약이 함께 쓴다.
 */
function assertNewReservationAmounts(input: AdminReservationFieldsDto): number {
  const depositAmount = input.depositAmount ?? DEFAULT_DEPOSIT_AMOUNT;
  const expenses = input.expenses ?? [];

  if (expenses.some((expense) => expense.id != null)) {
    throw new BadRequestException('Expense id is not allowed when creating');
  }

  assertReservationAmounts({
    depositAmount,
    expenseAmount: sumExpenses(expenses),
    totalAmount: input.totalAmount,
  });

  return depositAmount;
}

/** 새 예약과 함께 넣을 지출 줄. 보이는 순서는 0부터 */
function toNewExpenses(expenses: ReservationExpenseInputDto[] | null | undefined) {
  return {
    create: (expenses ?? []).map((expense, position) => ({
      amount: expense.amount,
      category: expense.category,
      position,
    })),
  };
}

type StoredExpense = {
  id: string;
  category: ChoidolsangExpenseCategory;
  amount: number;
  position: number;
};

export type ExpenseChanges = {
  create: { category: ChoidolsangExpenseCategory; amount: number; position: number }[];
  update: { id: string; category: ChoidolsangExpenseCategory; amount: number }[];
  remove: string[];
};

/**
 * 수정 때 보낸 지출 목록 전체를 지금 줄과 견준다(ADR-0029 결정 3). 줄 id는 유지한다.
 * id 있는 줄은 값이 바뀐 것만 고치고, id 없는 줄은 뒤에 더하고(보이는 순서 = 지금 가장 큰 값 + 1부터),
 * 목록에 없는 줄은 지운다. 다른 예약의·없는·겹친 id는 400.
 * 사람이 확정해야 함: 지출 줄 물리 삭제(이력 없음, 2026-12-09 사용자 확정).
 */
export function planExpenseChanges(
  stored: StoredExpense[],
  next: ReservationExpenseInputDto[],
): ExpenseChanges {
  const byId = new Map(stored.map((expense) => [expense.id, expense]));
  const kept = new Set<string>();
  const changes: ExpenseChanges = { create: [], remove: [], update: [] };
  let position = stored.reduce((max, expense) => Math.max(max, expense.position), -1);

  for (const line of next) {
    if (line.id == null) {
      position += 1;
      changes.create.push({ amount: line.amount, category: line.category, position });
      continue;
    }

    const current = byId.get(line.id);

    if (!current || kept.has(line.id)) {
      throw new BadRequestException('Unknown expense');
    }

    kept.add(line.id);

    if (current.amount !== line.amount || current.category !== line.category) {
      changes.update.push({ amount: line.amount, category: line.category, id: line.id });
    }
  }

  changes.remove = stored.filter((expense) => !kept.has(expense.id)).map((expense) => expense.id);
  return changes;
}

/** 지출 한 줄 변경(단델리온 C13~C15)의 결과. 지운 경우 expense는 null */
export type ExpenseLineResult = {
  expense: {
    id: string;
    category: ChoidolsangExpenseCategory;
    amount: number;
    updatedAt: string;
  } | null;
  reservation: {
    id: string;
    status: ChoidolsangReservationStatus;
    totalAmount: number;
    expenseAmount: number;
    incomeAmount: number;
    updatedAt: string;
  };
};

/** 지출 한 줄 변경 계획: 바꾼 뒤의 줄 금액들과, 줄을 실제로 쓰는 함수(바뀐 줄 id, 지웠으면 null) */
type ExpenseLinePlan = {
  after: readonly { amount: number }[];
  write: (tx: Transaction) => Promise<string | null>;
};

function findStoredExpense(stored: StoredExpense[], expenseId: string): StoredExpense {
  const expense = stored.find((line) => line.id === expenseId);

  if (!expense) {
    throw new NotFoundException('Expense not found');
  }

  return expense;
}

function reservationNotFound() {
  return new NotFoundException('Reservation not found');
}

function isUniqueViolation(error: unknown, field: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes(field)
  );
}

type ReservationWhere = Prisma.ChoidolsangReservationWhereInput;

/** 새 예약 행 값 + 함께 넣을 지출 줄 */
type NewReservationData = ReturnType<typeof toReservationData> & {
  expenses: ReturnType<typeof toNewExpenses>;
};

/**
 * 예약 번호·예약자·연락처·아기 이름·돌상 컨셉·행사 장소로 찾는다. field로 한 항목만 고를 수 있다.
 * 조건을 만들 수 없는 검색어(예: 번호 형식이 아님)로 한 항목을 고르면 결과가 없다.
 */
export function buildReservationWhere(
  field: ReservationSearchField,
  query: string,
): ReservationWhere {
  if (!query) {
    return {};
  }

  const contains = { contains: query, mode: 'insensitive' as const };
  const code = normalizeInquiryCode(query.replace(/^#/, ''));
  const digits = query.replace(/\D/g, '');
  const conditions: Record<Exclude<ReservationSearchField, 'all'>, ReservationWhere | null> = {
    babyName: { babyName: contains },
    code: code ? { code: { contains: code } } : null,
    concept: { concept: { name: contains } },
    customerName: { customerName: contains },
    customerPhone: digits.length >= 3 ? { customerPhone: { contains: digits } } : null,
    eventLocation: { eventLocation: contains },
  };

  if (field !== 'all') {
    return conditions[field] ?? { id: { in: [] } };
  }

  // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
  return { OR: Object.values(conditions).filter((condition) => condition !== null) };
}

const RESERVATION_ORDER_BY: Record<
  ReservationSortField,
  (order: ReservationSortOrder) => Prisma.ChoidolsangReservationOrderByWithRelationInput
> = {
  babyName: (order) => ({ babyName: order }),
  concept: (order) => ({ concept: { name: order } }),
  customerName: (order) => ({ customerName: order }),
  eventAt: (order) => ({ eventAt: order }),
  status: (order) => ({ status: order }),
  totalAmount: (order) => ({ totalAmount: order }),
};

type ListSegment = {
  orderBy: Prisma.ChoidolsangReservationOrderByWithRelationInput[];
  where: ReservationWhere;
};

/** 이어 붙인 구간들에서 [skip, skip + size) 범위가 구간마다 어디에 걸리는지 */
export function sliceSegments(
  totals: number[],
  skip: number,
  size: number,
): { index: number; skip: number; take: number }[] {
  const slices: { index: number; skip: number; take: number }[] = [];
  let start = 0;
  let remaining = size;

  totals.forEach((segmentTotal, index) => {
    const segmentSkip = Math.max(0, skip - start);
    const take = Math.min(remaining, segmentTotal - segmentSkip);
    start += segmentTotal;

    if (take > 0) {
      slices.push({ index, skip: segmentSkip, take });
      remaining -= take;
    }
  });

  return slices;
}

@Injectable()
export class ChoidolsangReservationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 예약 목록. 정렬을 고르지 않으면 업무 완료가 필요한 예약(행사 일시 오름차순)을 맨 위에 두고,
   * 그 아래에 다가오는 행사를 가까운 순으로, 맨 아래에 지난 행사를 최근 순으로 둔다.
   * 정렬을 고르면 그 정렬만 따른다.
   */
  async list({
    field = 'all',
    order = 'desc',
    page = 1,
    size = DEFAULT_PAGE_SIZE,
    q = '',
    sort,
    status,
    assignee,
    needs,
  }: ListReservationsQueryDto = {}): Promise<ReservationListResponse> {
    const now = new Date();
    const overdue = buildOverdueWhere(now);
    const where: ReservationWhere = {
      // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
      AND: [
        buildReservationWhere(field, q),
        buildAssigneeWhere(assignee),
        status ? { status } : {},
        buildNeedsWhere(needs, now),
      ],
    };
    // 같은 값끼리는 행사가 늦은 것, 최근 예약 순.
    const orderBy: Prisma.ChoidolsangReservationOrderByWithRelationInput[] = [
      RESERVATION_ORDER_BY[sort ?? 'eventAt'](order),
      { eventAt: 'desc' },
      { createdAt: 'desc' },
    ];
    const skip = (page - 1) * size;

    if (sort) {
      const [total, reservations, needsCompletionCount] = await this.prisma.$transaction([
        this.prisma.choidolsangReservation.count({ where }),
        this.prisma.choidolsangReservation.findMany({
          include: RESERVATION_INCLUDE,
          orderBy,
          skip,
          take: size,
          where,
        }),
        this.prisma.choidolsangReservation.count({ where: overdue }),
      ]);

      return {
        items: reservations.map((reservation) => toReservation(reservation, now)),
        needsCompletionCount,
        pagination: toPagination(page, size, total),
      };
    }

    // 기본 정렬: [업무 완료 필요 | 다가오는 행사 | 지난 행사] 세 구간을 이어 붙여 페이지를 자른다.
    // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
    const rest: ReservationWhere = { NOT: overdue };
    const segments: ListSegment[] = [
      // 업무 완료가 필요한 예약: 오래 밀린 것부터
      // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
      { orderBy: [{ eventAt: 'asc' }, { createdAt: 'asc' }], where: { AND: [where, overdue] } },
      // 다가오는 행사: 가까운 것부터
      {
        orderBy: [{ eventAt: 'asc' }, { createdAt: 'asc' }],
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        where: { AND: [where, rest, { eventAt: { gte: now } }] },
      },
      // 지난 행사: 최근 것부터
      {
        orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        where: { AND: [where, rest, { eventAt: { lt: now } }] },
      },
    ];
    const [total, needsCompletionCount, ...segmentTotals] = await this.prisma.$transaction([
      this.prisma.choidolsangReservation.count({ where }),
      this.prisma.choidolsangReservation.count({ where: overdue }),
      ...segments.map((segment) =>
        this.prisma.choidolsangReservation.count({ where: segment.where }),
      ),
    ]);
    const pages = await Promise.all(
      sliceSegments(segmentTotals, skip, size).map(({ index, skip: segmentSkip, take }) =>
        this.prisma.choidolsangReservation.findMany({
          include: RESERVATION_INCLUDE,
          orderBy: segments[index]?.orderBy,
          skip: segmentSkip,
          take,
          where: segments[index]?.where,
        }),
      ),
    );

    return {
      items: pages.flat().map((reservation) => toReservation(reservation, now)),
      needsCompletionCount,
      pagination: toPagination(page, size, total),
    };
  }

  /**
   * 달력에 표시할 예약. 기간은 한국 날짜 기준 [from, to)이며, 취소환불된 예약은 빼고
   * 예약중·완료 예약만 행사 시각 순으로 돌려준다.
   */
  async listForCalendar({
    from,
    to,
  }: ReservationCalendarQueryDto): Promise<ReservationCalendarItem[]> {
    const start = new Date(`${from}T00:00:00+09:00`);
    const end = new Date(`${to}T00:00:00+09:00`);
    const days = (end.getTime() - start.getTime()) / DAY_MS;

    if (days <= 0 || days > CALENDAR_MAX_DAYS) {
      throw new BadRequestException(`Range must be 1 to ${CALENDAR_MAX_DAYS} days`);
    }

    const reservations = await this.prisma.choidolsangReservation.findMany({
      orderBy: [{ eventAt: 'asc' }, { createdAt: 'asc' }],
      select: {
        assignees: true,
        code: true,
        concept: { select: { name: true } },
        customerName: true,
        customerPhone: true,
        eventAt: true,
        eventLocation: true,
        status: true,
      },
      where: { eventAt: { gte: start, lt: end }, status: { in: ['reserved', 'completed'] } },
    });

    return reservations.map((reservation) => ({
      assignees: sortAssignees(reservation.assignees),
      code: reservation.code,
      conceptName: reservation.concept.name,
      customerName: reservation.customerName,
      customerPhone: reservation.customerPhone,
      eventAt: reservation.eventAt.toISOString(),
      eventLocation: reservation.eventLocation,
      status: reservation.status,
    }));
  }

  /** tx를 넘기면 그 트랜잭션 안에서 읽는다(연동 API, ADR-0020 4-4). */
  async findByCode(rawCode: string, tx?: Transaction): Promise<Reservation> {
    const code = normalizeInquiryCode(rawCode);
    const reservation = code
      ? await (tx ?? this.prisma).choidolsangReservation.findUnique({
          include: RESERVATION_INCLUDE,
          where: { code },
        })
      : null;

    if (!reservation) {
      throw reservationNotFound();
    }

    return toReservation(reservation);
  }

  /**
   * 문의에서 예약을 만들고 문의를 예약확정으로 바꾼다. 한 트랜잭션에서 문의 행을 잠그고 처리해
   * 같은 문의로 예약이 두 번 만들어지지 않게 한다. tx를 넘기면 그 트랜잭션 안에서 처리한다.
   */
  async create(input: CreateReservationDto, tx?: Transaction): Promise<Reservation> {
    const inquiryCode = normalizeInquiryCode(input.inquiryCode);

    if (!inquiryCode) {
      throw new NotFoundException('Inquiry not found');
    }

    const depositAmount = assertNewReservationAmounts(input);
    const data = {
      ...toReservationData(input, depositAmount),
      expenses: toNewExpenses(input.expenses),
    };

    try {
      return await this.findByCode(
        await this.createFromInquiry(inquiryCode, input.conceptId, data, tx),
        tx,
      );
    } catch (error) {
      // 같은 문의로 동시에 두 번 만들면 문의 ID·예약 번호(= 문의 번호) 유일 제약에 걸린다.
      if (isUniqueViolation(error, 'inquiryId') || isUniqueViolation(error, 'code')) {
        throw new ConflictException('Inquiry already has a reservation');
      }

      throw error;
    }
  }

  /**
   * 일정에서 바로 예약한다(ADR-0028 결정 3). 한 트랜잭션에서 예약확정 문의를 만들고 그 문의로 예약을 만든다.
   * 문의 날짜 = 예약 확정 날짜, 희망 일시·장소·컨셉 = 예약 값. 문의 내용이 있으면 첫 기록(기록 날짜 = 예약 확정 날짜)으로 남긴다.
   * 문의 번호가 겹치면(유일 제약) 트랜잭션 전체를 새 번호로 다시 시도한다. 트랜잭션 안에서는 다시 시도하지 않는다
   * (오류가 난 트랜잭션은 더 쓸 수 없다. ADR-0020 4-4). tx를 넘기면 그 안에서 한 번만 시도한다.
   * 사람이 확정해야 함: 문의·예약을 함께 만드는 데이터 변경(값 복사 규칙과 재시도).
   */
  async createDirect(input: CreateDirectReservationDto, tx?: Transaction): Promise<Reservation> {
    const depositAmount = assertNewReservationAmounts(input);
    const data = {
      ...toReservationData(input, depositAmount),
      expenses: toNewExpenses(input.expenses),
    };

    for (let attempt = 1; ; attempt += 1) {
      try {
        const code = await runInTransaction(this.prisma, tx, (db) =>
          this.createInquiryWithReservation(db, input, data),
        );

        return await this.findByCode(code, tx);
      } catch (error) {
        const codeTaken = isUniqueViolation(error, 'code');

        if (codeTaken && !tx && attempt < DIRECT_CODE_ATTEMPTS) {
          continue;
        }

        if (codeTaken) {
          throw new ConflictException('Could not generate a unique reservation code');
        }

        throw error;
      }
    }
  }

  private async createInquiryWithReservation(
    tx: Transaction,
    input: CreateDirectReservationDto,
    data: NewReservationData,
  ): Promise<string> {
    await this.assertSelectableConcept(tx, input.conceptId);

    const inquiry = await tx.choidolsangInquiry.create({
      data: {
        code: generateInquiryCode(),
        desiredConceptId: input.conceptId,
        desiredReservationAt: data.eventAt,
        inquiredOn: data.confirmedOn,
        kakaoNickname: input.kakaoNickname ?? null,
        location: data.eventLocation,
        rejectionCategory: null,
        rejectionReason: null,
        status: 'confirmed',
        ...(input.inquiryContent
          ? {
              records: {
                create: [{ content: input.inquiryContent, recordedOn: data.confirmedOn }],
              },
            }
          : {}),
      },
      select: { code: true, id: true },
    });
    const reservation = await tx.choidolsangReservation.create({
      // 예약 번호는 문의 번호와 같게 둔다(지금 규칙).
      data: { ...data, code: inquiry.code, conceptId: input.conceptId, inquiryId: inquiry.id },
    });

    return reservation.code;
  }

  private createFromInquiry(
    inquiryCode: string,
    conceptId: string,
    data: NewReservationData,
    outerTx?: Transaction,
  ): Promise<string> {
    return runInTransaction(this.prisma, outerTx, async (tx) => {
      const inquiry = await this.lockReservableInquiry(tx, inquiryCode);
      await this.assertSelectableConcept(tx, conceptId);

      const reservation = await tx.choidolsangReservation.create({
        // 예약 번호는 문의 번호와 같게 둔다. 문의 하나에 예약 하나라 겹치지 않는다.
        data: { ...data, code: inquiry.code, conceptId, inquiryId: inquiry.id },
      });
      await tx.choidolsangInquiry.update({
        data: { rejectionCategory: null, rejectionReason: null, status: 'confirmed' },
        where: { id: inquiry.id },
      });

      return reservation.code;
    });
  }

  /**
   * 예약을 고친다. 고칠 수 있는 상태는 edit-policy.ts(지금 예약중, 임시로 업무 완료 포함). 취소환불은 409.
   * 업무 완료 예약을 고쳐도 상태·완료 일시는 그대로다(그 완료 달 매출이 바뀐다).
   * 돌상 컨셉은 새로 고를 때만 숨김 삭제되지 않은 것인지 확인한다(이미 고른 컨셉은 그대로 둘 수 있다).
   * expenses가 빠지거나 null이면 지출을 그대로 두고, 보내면 목록 전체로 보고 차이를 반영한다(planExpenseChanges).
   * 어느 경우든 지출 합계가 최종 결제 금액보다 크면 400. 백오피스는 받은 최종 결제 금액을 그대로 저장한다.
   */
  async update(
    rawCode: string,
    input: UpdateReservationDto,
    outerTx?: Transaction,
  ): Promise<Reservation> {
    const code = normalizeInquiryCode(rawCode);
    const depositAmount = input.depositAmount ?? DEFAULT_DEPOSIT_AMOUNT;

    if (!code) {
      throw reservationNotFound();
    }

    // 보낸 값만으로 알 수 있는 것은 DB를 읽기 전에 막는다.
    assertReservationAmounts({
      depositAmount,
      expenseAmount: sumExpenses(input.expenses ?? []),
      totalAmount: input.totalAmount,
    });

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      // 지출을 읽기 전에 문의 → 예약 행을 잠근다(단델리온 C13~C15와 같은 순서). 그사이 지출이 바뀌어
      // 읽은 지출 합계로 검사한 최종 결제 금액이 덮어써지는 일을 막는다.
      const locked = await this.lockReservationRow(tx, { code });
      const current = await tx.choidolsangReservation.findUnique({
        select: { conceptId: true, confirmedOn: true, id: true, inquiryId: true, status: true },
        where: { id: locked.id },
      });

      if (!current) {
        throw reservationNotFound();
      }

      if (!isEditableReservationStatus(current.status)) {
        throw new ConflictException(`Reservation status ${current.status} cannot be edited`);
      }

      if (input.conceptId !== current.conceptId) {
        await this.assertSelectableConcept(tx, input.conceptId);
      }

      const changes = await this.planExpenses(tx, current.id, input, depositAmount);

      // 읽은 뒤 그사이 상태가 바뀌었다면(취소·완료) 덮어쓰지 않도록 읽은 상태를 조건으로 건다.
      // 지출만 바뀌어도 이 갱신으로 예약 updatedAt이 바뀐다.
      const { count } = await tx.choidolsangReservation.updateMany({
        data: { ...toReservationData(input, depositAmount), conceptId: input.conceptId },
        where: { code, status: current.status },
      });

      if (count === 0) {
        throw new ConflictException('Reservation changed while editing');
      }

      if (changes) {
        await this.applyExpenseChanges(tx, current.id, changes);
      }

      if (input.inquiryContent !== undefined) {
        await this.saveInquiryContent(
          tx,
          current.inquiryId,
          input.inquiryContent,
          current.confirmedOn,
        );
      }
    });

    return this.findByCode(code, outerTx);
  }

  /**
   * 지금 지출 줄을 읽어 보낸 목록과의 차이를 만든다.
   * 목록을 보내지 않았으면(빠짐·null) 지출을 그대로 두고, 지금 지출 합계로 금액을 검사한다(단델리온 C7 포함).
   */
  private async planExpenses(
    tx: Transaction,
    reservationId: string,
    input: UpdateReservationDto,
    depositAmount: number,
  ): Promise<ExpenseChanges | null> {
    const stored = await tx.choidolsangReservationExpense.findMany({
      select: { amount: true, category: true, id: true, position: true },
      where: { reservationId },
    });

    if (input.expenses) {
      return planExpenseChanges(stored, input.expenses);
    }

    assertReservationAmounts({
      depositAmount,
      expenseAmount: sumExpenses(stored),
      totalAmount: input.totalAmount,
    });
    return null;
  }

  /** 지출 차이를 반영한다. 사람이 확정해야 함: 목록에서 빠진 줄은 물리 삭제한다(ADR-0029). */
  private async applyExpenseChanges(
    tx: Transaction,
    reservationId: string,
    changes: ExpenseChanges,
  ) {
    if (changes.remove.length > 0) {
      await tx.choidolsangReservationExpense.deleteMany({
        where: { id: { in: changes.remove }, reservationId },
      });
    }

    for (const { id, amount, category } of changes.update) {
      await tx.choidolsangReservationExpense.update({ data: { amount, category }, where: { id } });
    }

    if (changes.create.length > 0) {
      await tx.choidolsangReservationExpense.createMany({
        data: changes.create.map((expense) => ({ ...expense, reservationId })),
      });
    }
  }

  // ─── 지출 한 줄 (단델리온 C13~C15, ADR-0029 결정 7-2) ───

  /**
   * 지출 한 줄을 더한다. 보이는 순서는 그 예약의 가장 큰 값 + 1. 이미 20줄이면 400.
   * 예약중이면 최종 결제 금액이 그 금액만큼 늘고, 업무 완료면 그대로다(totalAfterExpenseChange).
   */
  addExpense(
    reservationId: string,
    input: ExpenseFieldsDto,
    tx?: Transaction,
  ): Promise<ExpenseLineResult> {
    return this.changeExpenseLine(reservationId, tx, (stored) => {
      if (stored.length >= RESERVATION_EXPENSES_MAX_COUNT) {
        throw new BadRequestException(TOO_MANY_EXPENSES_MESSAGE);
      }

      const position = stored.reduce((max, line) => Math.max(max, line.position), -1) + 1;

      return {
        after: [...stored, input],
        write: async (db) => {
          const created = await db.choidolsangReservationExpense.create({
            data: { amount: input.amount, category: input.category, position, reservationId },
            select: { id: true },
          });
          return created.id;
        },
      };
    });
  }

  /** 지출 한 줄을 고친다(항목·금액 전체 교체). 다른 예약의 줄이면 404. 예약중이면 금액 차이만큼 최종 결제 금액을 조정한다. */
  updateExpense(
    reservationId: string,
    expenseId: string,
    input: ExpenseFieldsDto,
    tx?: Transaction,
  ): Promise<ExpenseLineResult> {
    return this.changeExpenseLine(reservationId, tx, (stored) => {
      findStoredExpense(stored, expenseId);

      return {
        after: stored.map((line) => (line.id === expenseId ? input : line)),
        write: async (db) => {
          await db.choidolsangReservationExpense.update({
            data: { amount: input.amount, category: input.category },
            where: { id: expenseId },
          });
          return expenseId;
        },
      };
    });
  }

  /**
   * 지출 한 줄을 지운다. 다른 예약의 줄이면 404. 예약중이면 그 금액만큼 최종 결제 금액이 준다
   * (예약금보다 작아지면 400). 사람이 확정해야 함: 물리 삭제(이력 없음, 되돌릴 수 없음. 2026-12-09 사용자 확정).
   */
  removeExpense(
    reservationId: string,
    expenseId: string,
    tx?: Transaction,
  ): Promise<ExpenseLineResult> {
    return this.changeExpenseLine(reservationId, tx, (stored) => {
      findStoredExpense(stored, expenseId);

      return {
        after: stored.filter((line) => line.id !== expenseId),
        write: async (db) => {
          await db.choidolsangReservationExpense.delete({ where: { id: expenseId } });
          return null;
        },
      };
    });
  }

  /**
   * 지출 한 줄 변경 공통. 고칠 수 있는 상태(edit-policy.ts)가 아니면 409.
   * 바꾼 뒤의 금액을 검사하고, 예약 행(최종 결제 금액·updatedAt)을 먼저 고친 뒤 지출 줄을 쓴다(백오피스 수정과 같은 순서).
   * 예약 행은 읽은 상태·최종 결제 금액 그대로일 때만 고친다. 금액이 그대로여도 updatedAt은 바뀐다(C7 잠금이 지출 변경도 잡는다).
   */
  private changeExpenseLine(
    reservationId: string,
    outerTx: Transaction | undefined,
    plan: (stored: StoredExpense[]) => ExpenseLinePlan,
  ): Promise<ExpenseLineResult> {
    return runInTransaction(this.prisma, outerTx, async (tx) => {
      // 단델리온 동작이 이미 잠갔어도 같은 트랜잭션이라 다시 잠가도 된다(순서: 문의 → 예약 → 지출).
      await this.lockReservationRow(tx, { id: reservationId });
      const reservation = await tx.choidolsangReservation.findUnique({
        select: { depositAmount: true, status: true, totalAmount: true },
        where: { id: reservationId },
      });

      if (!reservation) {
        throw reservationNotFound();
      }

      if (!isEditableReservationStatus(reservation.status)) {
        throw new ConflictException(`Reservation status ${reservation.status} cannot be edited`);
      }

      const stored = await tx.choidolsangReservationExpense.findMany({
        select: { amount: true, category: true, id: true, position: true },
        where: { reservationId },
      });
      const { after, write } = plan(stored);
      const expenseAmount = sumExpenses(after);
      const totalAmount = totalAfterExpenseChange(
        reservation.status,
        reservation.totalAmount,
        expenseAmount - sumExpenses(stored),
      );

      assertExpenseLineAmounts({
        depositAmount: reservation.depositAmount,
        expenseAmount,
        totalAmount,
      });

      const { count } = await tx.choidolsangReservation.updateMany({
        data: { totalAmount, updatedAt: new Date() },
        where: {
          id: reservationId,
          status: reservation.status,
          totalAmount: reservation.totalAmount,
        },
      });

      if (count === 0) {
        throw new ConflictException('Reservation changed while editing');
      }

      return this.expenseLineResult(tx, reservationId, await write(tx));
    });
  }

  /** 같은 트랜잭션 안에서 바뀐 뒤의 예약 금액·지출 줄을 읽어 결과를 만든다. */
  private async expenseLineResult(
    tx: Transaction,
    reservationId: string,
    expenseId: string | null,
  ): Promise<ExpenseLineResult> {
    const reservation = await tx.choidolsangReservation.findUniqueOrThrow({
      select: {
        expenses: { select: { amount: true, category: true, id: true, updatedAt: true } },
        id: true,
        status: true,
        totalAmount: true,
        updatedAt: true,
      },
      where: { id: reservationId },
    });
    const expenseAmount = sumExpenses(reservation.expenses);
    const line = reservation.expenses.find((expense) => expense.id === expenseId);

    return {
      expense: line
        ? {
            amount: line.amount,
            category: line.category,
            id: line.id,
            updatedAt: line.updatedAt.toISOString(),
          }
        : null,
      reservation: {
        expenseAmount,
        id: reservation.id,
        incomeAmount: toIncomeAmount(reservation.totalAmount, expenseAmount),
        status: reservation.status,
        totalAmount: reservation.totalAmount,
        updatedAt: reservation.updatedAt.toISOString(),
      },
    };
  }

  /**
   * 예약 수정에서 받은 문의 내용을 이어진 문의의 첫 기록에 반영한다(테이블은 그대로, ADR-0028).
   * 첫 기록이 있으면 내용을 고치고, 없으면 예약 확정 날짜로 새로 남긴다. 비우면(null) 첫 기록을 지운다.
   * 사람이 확정해야 함: 문의 내용을 비울 때 첫 기록을 지우는 규칙.
   */
  private async saveInquiryContent(
    tx: Transaction,
    inquiryId: string,
    content: string | null,
    confirmedOn: Date,
  ) {
    const first = await tx.choidolsangInquiryRecord.findFirst({
      ...FIRST_INQUIRY_RECORD,
      select: { content: true, id: true },
      where: { inquiryId },
    });

    if (content === null) {
      if (first) {
        await tx.choidolsangInquiryRecord.delete({ where: { id: first.id } });
      }
      return;
    }

    if (!first) {
      await tx.choidolsangInquiryRecord.create({
        data: { content, inquiryId, recordedOn: confirmedOn },
      });
    } else if (first.content !== content) {
      await tx.choidolsangInquiryRecord.update({ data: { content }, where: { id: first.id } });
    }
  }

  /**
   * 예약중인 예약을 취소환불로 바꾸고, 이어진 문의를 취소로 바꾼다.
   * 환불액을 보내지 않으면 환불 규칙값을 쓰고, 보내면 0 ~ 예약금인지 확인한다(아니면 400).
   * 취소 수익 = 예약금 - 환불액. 사람이 확정해야 함: 환불·취소 수익 계산.
   */
  cancel(
    rawCode: string,
    input: CancelReservationDto = {},
    tx?: Transaction,
  ): Promise<Reservation> {
    return this.finish(
      rawCode,
      (reservation) => {
        const cancelledAt = new Date();
        const refundAmount =
          input.refundAmount ??
          getDefaultRefundAmount(reservation.eventAt, reservation.depositAmount, cancelledAt);

        if (refundAmount < 0 || refundAmount > reservation.depositAmount) {
          throw new BadRequestException('refundAmount must be between 0 and depositAmount');
        }

        return {
          cancelledAt,
          cancelRevenue: reservation.depositAmount - refundAmount,
          refundAmount,
          status: 'cancelled',
        };
      },
      'cancelled',
      tx,
    );
  }

  /** 예약중인 예약을 업무 완료로 바꾼다. 완료 시각은 매출 집계 기준이 된다. */
  complete(rawCode: string, tx?: Transaction): Promise<Reservation> {
    return this.finish(rawCode, () => ({ completedAt: new Date(), status: 'completed' }), null, tx);
  }

  // 예약중(reserved)일 때만 바꾼다. 동시에 눌러도 한 번만 반영되도록 조건부로 갱신한다.
  private async finish(
    rawCode: string,
    buildData: (reservation: {
      depositAmount: number;
      eventAt: Date;
    }) => Prisma.ChoidolsangReservationUpdateManyMutationInput,
    inquiryStatus: 'cancelled' | null,
    outerTx?: Transaction,
  ): Promise<Reservation> {
    const code = normalizeInquiryCode(rawCode);

    if (!code) {
      throw reservationNotFound();
    }

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const reservation = await tx.choidolsangReservation.findUnique({
        select: { depositAmount: true, eventAt: true, inquiryId: true, status: true },
        where: { code },
      });

      if (!reservation) {
        throw reservationNotFound();
      }

      if (reservation.status !== 'reserved') {
        throw new ConflictException(
          `Reservation status must be reserved but is ${reservation.status}`,
        );
      }

      // 예약중인 동안에는 예약금이 바뀔 수 있으므로, 읽은 예약금이 그대로일 때만 바꾼다.
      const { count } = await tx.choidolsangReservation.updateMany({
        data: buildData(reservation),
        where: { code, depositAmount: reservation.depositAmount, status: 'reserved' },
      });

      if (count === 0) {
        throw new ConflictException('Reservation changed while finishing');
      }

      if (inquiryStatus) {
        await tx.choidolsangInquiry.update({
          data: { status: inquiryStatus },
          where: { id: reservation.inquiryId },
        });
      }
    });

    return this.findByCode(code, outerTx);
  }

  /**
   * 예약을 고치기 전에 이어진 문의 → 예약 행을 SELECT ... FOR UPDATE로 잠근다(ADR-0020 잠금 순서, 지출은 그다음).
   * 백오피스 수정과 단델리온 C7·C13~C15가 같은 순서로 잠가, 지출 합계 검사와 쓰기 사이에 다른 쪽이 끼어들지 못한다.
   * 없으면 404.
   */
  private async lockReservationRow(
    tx: Transaction,
    where: { code: string } | { id: string },
  ): Promise<{ id: string; inquiryId: string }> {
    const head = await tx.choidolsangReservation.findUnique({
      select: { id: true, inquiryId: true },
      where,
    });

    if (!head) {
      throw reservationNotFound();
    }

    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."inquiries" WHERE "id" = ${head.inquiryId}::uuid FOR UPDATE`;
    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."reservations" WHERE "id" = ${head.id}::uuid FOR UPDATE`;

    return head;
  }

  private async lockReservableInquiry(tx: Transaction, code: string) {
    const inquiry = await tx.choidolsangInquiry.findFirst({
      select: { id: true, status: true },
      where: { code, deletedAt: null },
    });

    if (!inquiry) {
      throw new NotFoundException('Inquiry not found');
    }

    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."inquiries" WHERE "id" = ${inquiry.id}::uuid FOR UPDATE`;
    const locked = await tx.choidolsangInquiry.findUniqueOrThrow({
      select: { code: true, id: true, status: true },
      where: { id: inquiry.id },
    });

    if (!RESERVABLE_INQUIRY_STATUSES.has(locked.status)) {
      throw new ConflictException(`Inquiry status ${locked.status} cannot be reserved`);
    }

    return locked;
  }

  private async assertSelectableConcept(tx: Transaction, conceptId: string) {
    const concept = await tx.choidolsangConcept.findFirst({
      select: { id: true },
      where: { deletedAt: null, id: conceptId },
    });

    if (!concept) {
      throw new BadRequestException('Unknown concept');
    }
  }
}
