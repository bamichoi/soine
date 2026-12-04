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
  type ChoidolsangReservation,
  type ChoidolsangReservationAssignee,
  type ChoidolsangReservationStatus,
  Prisma,
} from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { generateInquiryCode, normalizeInquiryCode } from '../inquiries/inquiry-code';
import {
  type CancelReservationDto,
  type CreateDirectReservationDto,
  type CreateReservationDto,
  DEFAULT_DEPOSIT_AMOUNT,
  type ListReservationsQueryDto,
  RESERVATION_ASSIGNEE_NONE,
  RESERVATION_ASSIGNEES,
  type ReservationAssigneeFilter,
  type ReservationCalendarQueryDto,
  type ReservationFieldsDto,
  type ReservationNeeds,
  type ReservationSearchField,
  type ReservationSortField,
  type ReservationSortOrder,
  type UpdateReservationDto,
} from './dto/create-reservation.dto';
import { buildOverdueWhere, isOverdueReservation } from './overdue';
import { getDefaultRefundAmount, getRefundDeadline } from './refund-policy';

/** 바로 예약에서 문의 번호가 겹칠 때 트랜잭션 전체를 다시 시도하는 횟수 */
const DIRECT_CODE_ATTEMPTS = 5;

/** 예약을 만들 수 있는 문의 상태. 예약확정·취소된 문의는 이미 예약이 있다. */
const RESERVABLE_INQUIRY_STATUSES = new Set(['pending', 'rejected']);

export type ReservationConceptRef = { id: string; name: string; isDeleted: boolean };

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
  totalAmount: number;
  depositAmount: number;
  /** 잔금 = 최종 결제 금액 - 예약금 */
  balanceAmount: number;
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
  inquiry: { code: string; records: { content: string }[] };
};

/** 문의 내용 = 이어진 문의의 첫 기록(기록 날짜, 남긴 순서로 가장 앞) */
const FIRST_INQUIRY_RECORD = {
  orderBy: [{ recordedOn: 'asc' }, { createdAt: 'asc' }],
  take: 1,
} satisfies Prisma.ChoidolsangInquiryRecordFindManyArgs;

const RESERVATION_INCLUDE = {
  concept: true,
  inquiry: {
    select: { code: true, records: { ...FIRST_INQUIRY_RECORD, select: { content: true } } },
  },
} satisfies Prisma.ChoidolsangReservationInclude;

function toReservation(reservation: ReservationWithRelations, now = new Date()): Reservation {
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
    extraComponents: reservation.extraComponents,
    guestCount: reservation.guestCount,
    hasSnap: reservation.hasSnap,
    id: reservation.id,
    inquiryCode: reservation.inquiry.code,
    inquiryContent: reservation.inquiry.records[0]?.content ?? null,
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

/** 예약금(보내지 않으면 50,000원)이 최종 결제 금액보다 크면 400. 문의에서 예약·바로 예약이 함께 쓴다. */
function assertDepositWithinTotal(input: ReservationFieldsDto): number {
  const depositAmount = input.depositAmount ?? DEFAULT_DEPOSIT_AMOUNT;

  if (depositAmount > input.totalAmount) {
    throw new BadRequestException('depositAmount must not exceed totalAmount');
  }

  return depositAmount;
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

    const depositAmount = assertDepositWithinTotal(input);

    const data = toReservationData(input, depositAmount);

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
    const depositAmount = assertDepositWithinTotal(input);
    const data = toReservationData(input, depositAmount);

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
    data: ReturnType<typeof toReservationData>,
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
    data: ReturnType<typeof toReservationData>,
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
   * 예약중인 예약을 고친다. 완료·취소환불된 예약은 고칠 수 없다(409).
   * 돌상 컨셉은 새로 고를 때만 숨김 삭제되지 않은 것인지 확인한다(이미 고른 컨셉은 그대로 둘 수 있다).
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

    if (depositAmount > input.totalAmount) {
      throw new BadRequestException('depositAmount must not exceed totalAmount');
    }

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const current = await tx.choidolsangReservation.findUnique({
        select: { conceptId: true, confirmedOn: true, inquiryId: true, status: true },
        where: { code },
      });

      if (!current) {
        throw reservationNotFound();
      }

      if (current.status !== 'reserved') {
        throw new ConflictException(`Reservation status must be reserved but is ${current.status}`);
      }

      if (input.conceptId !== current.conceptId) {
        await this.assertSelectableConcept(tx, input.conceptId);
      }

      // 읽은 뒤 그사이 취소·완료됐다면 덮어쓰지 않도록 상태를 조건으로 건다.
      const { count } = await tx.choidolsangReservation.updateMany({
        data: { ...toReservationData(input, depositAmount), conceptId: input.conceptId },
        where: { code, status: 'reserved' },
      });

      if (count === 0) {
        throw new ConflictException('Reservation changed while editing');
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
