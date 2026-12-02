import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_PAGE_SIZE, type Pagination, toPagination } from '../../common/page-size';
import { generateRandomCode, normalizeRandomCode } from '../../common/random-code';
import { type DbClient, runInTransaction, type Transaction } from '../../common/transaction';
import {
  type GoodplaceContractStatus,
  type GoodplaceCustomer,
  type GoodplaceInflowSource,
  type GoodplaceMeeting,
  type GoodplaceMeetingRecordKind,
  type GoodplaceMeetingStatus,
  Prisma,
} from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { toDateOnly, toDateString, toSeoulDate } from '../common/goodplace-fields';
import { pickSearch, type SortOrder } from '../common/list-query';
import type { LogRecordDto } from '../common/log-record.dto';
import {
  LAST_SCHEDULE_MESSAGE,
  MEETING_STOPPED_MESSAGE,
  pickScheduleTimes,
  SCHEDULE_NOT_FOUND_MESSAGE,
  SCHEDULE_ORDER,
  SCHEDULE_TAKEN_MESSAGE,
  syncMeetingFirstMeetAt,
} from '../common/meeting-schedules';
import {
  CONTRACTABLE_MEETING_STATUSES,
  lockRow,
  syncListingStatus,
  syncMeetingAndListings,
} from '../common/status-sync';
import { type ListingOption, toListingOption } from '../listings/listings.service';
import type {
  CreateMeetingDto,
  ListMeetingsQueryDto,
  MeetingFieldsDto,
  MeetingFieldsWithMeetAtDto,
  MeetingScheduleDto,
  MeetingSearchField,
  MeetingSortField,
  UpdateMeetingDto,
} from './dto/meeting.dto';

const CODE_GENERATION_ATTEMPTS = 5;

export type MeetingRecord = {
  id: string;
  kind: GoodplaceMeetingRecordKind;
  recordedOn: string;
  content: string;
  /** 관련 매물 (선택) */
  listing: { id: string; code: string; name: string } | null;
  createdAt: string;
};

/** 미팅 일정 한 줄 (ADR-0026) */
export type MeetingSchedule = {
  id: string;
  meetAt: string;
  memo: string | null;
  /** N번째 미팅 (시각, 만든 순서로 센 순번. 1부터) */
  sequence: number;
  updatedAt: string;
};

export type MeetingSummary = {
  id: string;
  /** 케이스 번호 */
  code: string;
  title: string;
  customer: { code: string; name: string; phone: string };
  interestArea: string | null;
  desiredBusiness: string | null;
  /** 예산 = 최대 보증금 + 최대 권리금 (만원). 둘 중 하나라도 없으면 null */
  budget: number | null;
  /** 첫 미팅 일시 (일정 중 가장 이른 시각) */
  meetAt: string;
  /** 다음 미팅 일시 (지금과 같거나 뒤인 일정 중 가장 이른 것). 없으면 null */
  nextMeetAt: string | null;
  /** 최근 미팅 일시 (지금보다 앞인 일정 중 가장 늦은 것). 없으면 null */
  lastMeetAt: string | null;
  status: GoodplaceMeetingStatus;
};

export type MeetingContract = {
  id: string;
  contractedOn: string;
  status: GoodplaceContractStatus;
  listing: { id: string; code: string; name: string };
};

export type MeetingDetail = MeetingSummary & {
  desiredPyeongMin: number | null;
  desiredPyeongMax: number | null;
  desiredFloor: string | null;
  desiredRent: number | null;
  maxDeposit: number | null;
  maxPremium: number | null;
  inflowSource: GoodplaceInflowSource | null;
  inflowSourceDetail: string | null;
  stoppedAt: string | null;
  /** 미팅 일정 (시각순, 1건 이상) */
  schedules: MeetingSchedule[];
  records: MeetingRecord[];
  /** 미팅 매물. contractStatus는 이 매물로 이 미팅에서 만든 가장 최근 계약의 상태 */
  listings: (ListingOption & { addedAt: string; contractStatus: GoodplaceContractStatus | null })[];
  /** 이 미팅의 계약 (최근 순, 취소된 계약 포함) */
  contracts: MeetingContract[];
  /** 지금 새 계약을 만들 수 있는지 (미팅중이거나 계약이 취소된 뒤) */
  canStartContract: boolean;
  createdAt: string;
  updatedAt: string;
};

export type MeetingListResponse = {
  items: MeetingSummary[];
  pagination: Pagination;
};

const RECORD_ORDER = [
  { recordedOn: 'asc' },
  { createdAt: 'asc' },
] satisfies Prisma.GoodplaceMeetingRecordOrderByWithRelationInput[];

/** 미팅 기록을 읽을 때 함께 가져올 관련 매물 */
export const RECORD_INCLUDE = {
  listing: { select: { code: true, id: true, name: true } },
} satisfies Prisma.GoodplaceMeetingRecordInclude;

const DETAIL_INCLUDE = {
  contracts: {
    orderBy: [{ createdAt: 'desc' }],
    select: {
      contractedOn: true,
      id: true,
      listing: { select: { code: true, id: true, name: true } },
      status: true,
    },
  },
  customer: true,
  listings: { include: { listing: true }, orderBy: { createdAt: 'asc' } },
  records: { include: RECORD_INCLUDE, orderBy: RECORD_ORDER },
  schedules: { orderBy: SCHEDULE_ORDER },
} satisfies Prisma.GoodplaceMeetingInclude;

type MeetingWithDetail = Prisma.GoodplaceMeetingGetPayload<{ include: typeof DETAIL_INCLUDE }>;

export function toMeetingRecord(record: {
  id: string;
  kind: GoodplaceMeetingRecordKind;
  recordedOn: Date;
  content: string;
  createdAt: Date;
  listing: { id: string; code: string; name: string } | null;
}): MeetingRecord {
  return {
    content: record.content,
    createdAt: record.createdAt.toISOString(),
    id: record.id,
    kind: record.kind,
    listing: record.listing
      ? { code: record.listing.code, id: record.listing.id, name: record.listing.name }
      : null,
    recordedOn: toDateString(record.recordedOn),
  };
}

/** 예산은 최대 보증금과 최대 권리금이 둘 다 있을 때만 계산한다(한쪽을 0으로 치지 않는다). */
export function toBudget(maxDeposit: number | null, maxPremium: number | null): number | null {
  return maxDeposit === null || maxPremium === null ? null : maxDeposit + maxPremium;
}

/** 일정 행을 시각순으로 받아 순번을 매긴다. */
export function toMeetingSchedules(
  schedules: { id: string; meetAt: Date; memo: string | null; updatedAt: Date }[],
): MeetingSchedule[] {
  return schedules.map((schedule, index) => ({
    id: schedule.id,
    meetAt: schedule.meetAt.toISOString(),
    memo: schedule.memo,
    sequence: index + 1,
    updatedAt: schedule.updatedAt.toISOString(),
  }));
}

function toSummary(
  meeting: GoodplaceMeeting & { customer: GoodplaceCustomer },
  scheduleMeetAts: Date[],
  now: Date,
): MeetingSummary {
  const { lastMeetAt, nextMeetAt } = pickScheduleTimes(scheduleMeetAts, now);

  return {
    budget: toBudget(meeting.maxDeposit, meeting.maxPremium),
    code: meeting.code,
    customer: {
      code: meeting.customer.code,
      name: meeting.customer.name,
      phone: meeting.customer.phone,
    },
    desiredBusiness: meeting.desiredBusiness,
    id: meeting.id,
    interestArea: meeting.interestArea,
    lastMeetAt: lastMeetAt?.toISOString() ?? null,
    meetAt: meeting.meetAt.toISOString(),
    nextMeetAt: nextMeetAt?.toISOString() ?? null,
    status: meeting.status,
    title: meeting.title,
  };
}

function toDetail(meeting: MeetingWithDetail, now: Date): MeetingDetail {
  return {
    ...toSummary(
      meeting,
      meeting.schedules.map((schedule) => schedule.meetAt),
      now,
    ),
    canStartContract: CONTRACTABLE_MEETING_STATUSES.includes(meeting.status),
    contracts: meeting.contracts.map((contract) => ({
      contractedOn: toDateString(contract.contractedOn),
      id: contract.id,
      listing: contract.listing,
      status: contract.status,
    })),
    createdAt: meeting.createdAt.toISOString(),
    desiredFloor: meeting.desiredFloor,
    desiredPyeongMax: meeting.desiredPyeongMax?.toNumber() ?? null,
    desiredPyeongMin: meeting.desiredPyeongMin?.toNumber() ?? null,
    desiredRent: meeting.desiredRent,
    inflowSource: meeting.inflowSource,
    inflowSourceDetail: meeting.inflowSourceDetail,
    listings: meeting.listings.map(({ createdAt, listing }) => ({
      ...toListingOption(listing),
      addedAt: createdAt.toISOString(),
      // 계약은 최근 순이므로 처음 찾은 계약이 가장 최근 계약이다.
      contractStatus:
        meeting.contracts.find((contract) => contract.listing.id === listing.id)?.status ?? null,
    })),
    maxDeposit: meeting.maxDeposit,
    maxPremium: meeting.maxPremium,
    records: meeting.records.map(toMeetingRecord),
    schedules: toMeetingSchedules(meeting.schedules),
    stoppedAt: meeting.stoppedAt?.toISOString() ?? null,
    updatedAt: meeting.updatedAt.toISOString(),
  };
}

/** 미팅 항목(첫 미팅 일시 빼고)을 저장할 값으로. 빈 선택 항목은 null로 비운다. */
function toFieldData(input: MeetingFieldsDto) {
  const min = input.desiredPyeongMin ?? null;
  const max = input.desiredPyeongMax ?? null;

  // 희망 평수 최소 ≤ 최대는 둘 다 있을 때만 본다.
  if (min !== null && max !== null && min > max) {
    throw new BadRequestException('desiredPyeongMin must not exceed desiredPyeongMax');
  }

  const inflowSource = input.inflowSource ?? null;

  return {
    desiredBusiness: input.desiredBusiness ?? null,
    desiredFloor: input.desiredFloor ?? null,
    desiredPyeongMax: max === null ? null : new Prisma.Decimal(max),
    desiredPyeongMin: min === null ? null : new Prisma.Decimal(min),
    desiredRent: input.desiredRent ?? null,
    inflowSource,
    inflowSourceDetail: inflowSource === 'other' ? (input.inflowSourceDetail ?? null) : null,
    interestArea: input.interestArea ?? null,
    maxDeposit: input.maxDeposit ?? null,
    maxPremium: input.maxPremium ?? null,
    title: input.title,
  };
}

/** 케이스 번호·제목·고객 이름·연락처·관심 상권·희망 업종으로 찾는다. field로 한 항목만 고를 수 있다. */
export function buildMeetingSearch(
  query: string,
  field: MeetingSearchField = 'all',
): Prisma.GoodplaceMeetingWhereInput {
  if (!query) {
    return {};
  }

  const contains = { contains: query, mode: 'insensitive' as const };
  const code = normalizeRandomCode(query);
  const digits = query.replace(/\D/g, '');

  return pickSearch<Prisma.GoodplaceMeetingWhereInput>(
    {
      code: code ? { code: { contains: code } } : null,
      customer: { customer: { name: contains } },
      desiredBusiness: { desiredBusiness: contains },
      interestArea: { interestArea: contains },
      phone: digits.length >= 3 ? { customer: { phone: { contains: digits } } } : null,
      title: { title: contains },
    },
    field,
  );
}

const MEETING_ORDER_BY: Record<
  MeetingSortField,
  (order: SortOrder) => Prisma.GoodplaceMeetingOrderByWithRelationInput
> = {
  customer: (order) => ({ customer: { name: order } }),
  // 비어 있을 수 있는 항목은 오름·내림 모두 빈 값을 맨 뒤로 보낸다.
  desiredBusiness: (order) => ({ desiredBusiness: { nulls: 'last', sort: order } }),
  interestArea: (order) => ({ interestArea: { nulls: 'last', sort: order } }),
  meetAt: (order) => ({ meetAt: order }),
  status: (order) => ({ status: order }),
  title: (order) => ({ title: order }),
};

function meetingNotFound() {
  return new NotFoundException('Meeting not found');
}

function isUniqueViolation(error: unknown, field: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes(field)
  );
}

/** 같은 미팅·같은 시각 일정 유일 제약에 걸렸는지 */
function isScheduleTaken(error: unknown): boolean {
  return (
    isUniqueViolation(error, 'meeting_schedules_meeting_id_meet_at_key') ||
    isUniqueViolation(error, 'meetAt')
  );
}

@Injectable()
export class GoodplaceMeetingsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    {
      field = 'all',
      order = 'desc',
      page = 1,
      size = DEFAULT_PAGE_SIZE,
      q = '',
      sort = 'meetAt',
      status,
    }: ListMeetingsQueryDto = {},
    now = new Date(),
  ): Promise<MeetingListResponse> {
    const where = { ...buildMeetingSearch(q, field), ...(status ? { status } : {}) };
    const [total, meetings] = await this.prisma.$transaction([
      this.prisma.goodplaceMeeting.count({ where }),
      this.prisma.goodplaceMeeting.findMany({
        include: { customer: true },
        orderBy: [MEETING_ORDER_BY[sort](order), { meetAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        where,
      }),
    ]);

    // 다음·최근 미팅은 이 쪽 미팅의 일정을 한 번에 읽어 계산한다.
    const schedules =
      meetings.length === 0
        ? []
        : await this.prisma.goodplaceMeetingSchedule.findMany({
            select: { meetAt: true, meetingId: true },
            where: { meetingId: { in: meetings.map((meeting) => meeting.id) } },
          });
    const meetAtsById = new Map<string, Date[]>();

    for (const schedule of schedules) {
      meetAtsById.set(schedule.meetingId, [
        ...(meetAtsById.get(schedule.meetingId) ?? []),
        schedule.meetAt,
      ]);
    }

    return {
      items: meetings.map((meeting) => toSummary(meeting, meetAtsById.get(meeting.id) ?? [], now)),
      pagination: toPagination(page, size, total),
    };
  }

  /** tx를 넘기면 그 트랜잭션 안에서 읽는다(연동 API, ADR-0022 4-1). */
  async findByCode(rawCode: string, tx?: Transaction): Promise<MeetingDetail> {
    const db = tx ?? this.prisma;
    const code = normalizeRandomCode(rawCode);
    const meeting = code
      ? await db.goodplaceMeeting.findUnique({ include: DETAIL_INCLUDE, where: { code } })
      : null;

    if (!meeting) {
      throw meetingNotFound();
    }

    return toDetail(meeting, new Date());
  }

  /**
   * 미팅을 만든다. 첫 미팅 일시로 첫 일정을 함께 만든다. 미팅 내용이 있으면 로그의 첫 기록(첫 미팅 날짜)이 되고,
   * 없으면 기록 없이 만든다(ADR-0026 9절).
   * tx를 넘기면 그 트랜잭션 안에서 쓰고, 코드가 겹쳐도 다시 시도하지 않는다
   * (트랜잭션 안에서 오류가 나면 그 트랜잭션을 더 쓸 수 없다. ADR-0022 4-1).
   */
  async create(input: CreateMeetingDto, tx?: Transaction): Promise<MeetingDetail> {
    const db = tx ?? this.prisma;
    const customerCode = normalizeRandomCode(input.customerCode);
    const customer = customerCode
      ? await db.goodplaceCustomer.findUnique({
          select: { id: true },
          where: { code: customerCode },
        })
      : null;

    if (!customer) {
      throw new BadRequestException('Unknown customer');
    }

    const data = toFieldData(input);
    const meetAt = new Date(input.meetAt);
    const content = input.content ?? null;

    for (let attempt = 1; ; attempt += 1) {
      try {
        const meeting = await db.goodplaceMeeting.create({
          data: {
            ...data,
            code: generateRandomCode(),
            customerId: customer.id,
            meetAt,
            ...(content
              ? {
                  records: {
                    create: [{ content, kind: 'note', recordedOn: toSeoulDate(meetAt) }],
                  },
                }
              : {}),
            schedules: { create: [{ meetAt }] },
          },
        });

        return this.findByCode(meeting.code, tx);
      } catch (error) {
        if (tx || !isUniqueViolation(error, 'code') || attempt >= CODE_GENERATION_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /** 미팅 항목을 고친다. 고객·상태·첫 미팅 일시는 바꾸지 않는다(일시는 미팅 일정에서). */
  async update(rawCode: string, input: UpdateMeetingDto, tx?: Transaction): Promise<MeetingDetail> {
    const db = tx ?? this.prisma;
    const meeting = await this.requireMeeting(rawCode, db);

    await db.goodplaceMeeting.update({
      data: toFieldData(input),
      where: { id: meeting.id },
    });

    return this.findByCode(meeting.code, tx);
  }

  /**
   * 미팅 항목과 첫 미팅 일시를 함께 고친다(단델리온 G6 호환, ADR-0026 결정 7).
   * meetAt이 지금 첫 미팅 일시와 다르면 첫 일정 행의 시각을 그 값으로 고친다. 같으면 일정은 건드리지 않는다.
   * 미팅 행은 부르는 쪽이 잠근다.
   */
  async updateWithFirstMeetAt(
    rawCode: string,
    input: MeetingFieldsWithMeetAtDto,
    tx: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, tx);
    const current = await tx.goodplaceMeeting.findUniqueOrThrow({
      select: { meetAt: true, status: true },
      where: { id: meeting.id },
    });
    const meetAt = new Date(input.meetAt);

    await tx.goodplaceMeeting.update({ data: toFieldData(input), where: { id: meeting.id } });

    if (current.meetAt.getTime() !== meetAt.getTime()) {
      const first = await tx.goodplaceMeetingSchedule.findFirstOrThrow({
        orderBy: SCHEDULE_ORDER,
        select: { id: true },
        where: { meetingId: meeting.id },
      });
      await this.writeSchedule(tx, meeting.id, current.status, {
        meetAt,
        scheduleId: first.id,
      });
    }

    return this.findByCode(meeting.code, tx);
  }

  /** 미팅 일정을 더한다. 진행중단 미팅이나 같은 시각 일정이 있으면 409. */
  async addSchedule(
    rawCode: string,
    input: MeetingScheduleDto,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await this.inScheduleTransaction(outerTx, async (tx) => {
      const status = await this.lockMeetingForSchedule(tx, meeting.id);
      await this.writeSchedule(tx, meeting.id, status, {
        meetAt: new Date(input.meetAt),
        memo: input.memo ?? null,
      });
    });

    return this.findByCode(meeting.code, outerTx);
  }

  /** 미팅 일정의 일시·메모를 고친다. 지난 일정도 고칠 수 있다. 진행중단 미팅이면 409. */
  async updateSchedule(
    rawCode: string,
    scheduleId: string,
    input: MeetingScheduleDto,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await this.inScheduleTransaction(outerTx, async (tx) => {
      const status = await this.lockMeetingForSchedule(tx, meeting.id);
      await this.requireSchedule(tx, meeting.id, scheduleId);
      await this.writeSchedule(tx, meeting.id, status, {
        meetAt: new Date(input.meetAt),
        memo: input.memo ?? null,
        scheduleId,
      });
    });

    return this.findByCode(meeting.code, outerTx);
  }

  /**
   * 미팅 일정을 지운다(물리 삭제, ADR-0026 결정 D-2). 어느 일정이든 지울 수 있고, 하나 남은 일정은 지울 수 없다(409).
   * 첫 일정을 지우면 남은 일정 중 가장 이른 시각이 첫 미팅 일시가 된다. 진행중단 미팅이면 409.
   * 사람이 확정해야 함: 데이터 삭제(되돌릴 수 없음).
   */
  async removeSchedule(
    rawCode: string,
    scheduleId: string,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const status = await this.lockMeetingForSchedule(tx, meeting.id);
      await this.requireSchedule(tx, meeting.id, scheduleId);

      if (status === 'stopped') {
        throw new ConflictException(MEETING_STOPPED_MESSAGE);
      }

      const count = await tx.goodplaceMeetingSchedule.count({ where: { meetingId: meeting.id } });

      if (count <= 1) {
        throw new ConflictException(LAST_SCHEDULE_MESSAGE);
      }

      await tx.goodplaceMeetingSchedule.delete({ where: { id: scheduleId } });
      await syncMeetingFirstMeetAt(tx, meeting.id);
    });

    return this.findByCode(meeting.code, outerTx);
  }

  async addRecord(rawCode: string, input: LogRecordDto, tx?: Transaction): Promise<MeetingDetail> {
    const db = tx ?? this.prisma;
    const meeting = await this.requireMeeting(rawCode, db);
    const listingId = input.listingId ?? null;

    if (listingId) {
      await this.requireMeetingListing(meeting.id, listingId, db);
    }

    await db.goodplaceMeetingRecord.create({
      data: {
        content: input.content,
        kind: 'note',
        listingId,
        meetingId: meeting.id,
        recordedOn: toDateOnly(input.recordedOn),
      },
    });

    return this.findByCode(meeting.code, tx);
  }

  /**
   * 로그 기록을 고친다. 기록은 지우지 않는다.
   * 관련 매물은 null이면 끊고, 보내지 않으면 그대로 둔다. 새로 고르는 매물은 미팅 매물이어야 하고,
   * 이미 연결된 매물은 그사이 미팅 매물에서 빠졌어도 그대로 둘 수 있다.
   */
  async updateRecord(
    rawCode: string,
    recordId: string,
    input: LogRecordDto,
    tx?: Transaction,
  ): Promise<MeetingDetail> {
    const db = tx ?? this.prisma;
    const meeting = await this.requireMeeting(rawCode, db);
    const record = await db.goodplaceMeetingRecord.findFirst({
      select: { listingId: true },
      where: { id: recordId, meetingId: meeting.id },
    });

    if (!record) {
      throw new NotFoundException('Record not found');
    }

    if (input.listingId && input.listingId !== record.listingId) {
      await this.requireMeetingListing(meeting.id, input.listingId, db);
    }

    await db.goodplaceMeetingRecord.update({
      data: {
        content: input.content,
        recordedOn: toDateOnly(input.recordedOn),
        ...(input.listingId === undefined ? {} : { listingId: input.listingId }),
      },
      where: { id: recordId },
    });

    return this.findByCode(meeting.code, tx);
  }

  /**
   * 미팅 매물을 더한다. 계약중·계약완료 매물은 더할 수 없다(다른 미팅에서 계약이 걸린 매물, 2026-12-01 사용자 결정).
   * 이미 더한 매물은 상태와 상관없이 그대로 둔다. 더한 매물은 상태를 다시 맞춘다(미팅중).
   */
  async addListing(
    rawCode: string,
    listingId: string,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      await lockRow(tx, 'meetings', meeting.id);
      const listing = await tx.goodplaceListing.findUnique({
        select: { id: true },
        where: { id: listingId },
      });

      if (!listing) {
        throw new BadRequestException('Unknown listing');
      }

      await lockRow(tx, 'listings', listingId);
      const locked = await tx.goodplaceListing.findUniqueOrThrow({
        select: { status: true },
        where: { id: listingId },
      });

      const existing = await tx.goodplaceMeetingListing.findUnique({
        select: { listingId: true },
        // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
        where: { meetingId_listingId: { listingId, meetingId: meeting.id } },
      });

      // 이미 더한 매물이면 그대로 둔다(이 미팅의 계약으로 계약중이 된 매물 포함).
      if (!existing) {
        if (locked.status === 'contracted') {
          throw new ConflictException('Listing is already contracted');
        }

        if (locked.status === 'contracting') {
          throw new ConflictException('Listing is under contract');
        }

        await tx.goodplaceMeetingListing.create({ data: { listingId, meetingId: meeting.id } });
        await syncListingStatus(tx, listingId);
      }
    });

    return this.findByCode(meeting.code, outerTx);
  }

  /**
   * 잘못 더한 미팅 매물을 뺀다. 연결만 끊고 매물은 그대로 둔다. 계약이 걸린 매물은 뺄 수 없다.
   * 이 매물을 관련 매물로 남긴 기록은 이력이므로 연결을 그대로 둔다.
   */
  async removeListing(
    rawCode: string,
    listingId: string,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      await lockRow(tx, 'meetings', meeting.id);
      const contractCount = await tx.goodplaceContract.count({
        where: { listingId, meetingId: meeting.id },
      });

      if (contractCount > 0) {
        throw new ConflictException('Listing has a contract in this meeting');
      }

      const { count } = await tx.goodplaceMeetingListing.deleteMany({
        where: { listingId, meetingId: meeting.id },
      });

      if (count === 0) {
        throw new NotFoundException('Listing is not in this meeting');
      }

      await lockRow(tx, 'listings', listingId);
      await syncListingStatus(tx, listingId);
    });

    return this.findByCode(meeting.code, outerTx);
  }

  /** 미팅 중단: 미팅중·계약취소 상태에서만. 사유를 로그에 남기고 중단 시각을 채운다. */
  stop(rawCode: string, reason: string, tx?: Transaction): Promise<MeetingDetail> {
    return this.changeStopped(rawCode, 'stop', reason, tx);
  }

  /** 미팅 재개: 진행중단 상태에서만. 사유를 로그에 남기고 중단 시각을 비운 뒤 상태를 다시 맞춘다. */
  resume(rawCode: string, reason: string, tx?: Transaction): Promise<MeetingDetail> {
    return this.changeStopped(rawCode, 'resume', reason, tx);
  }

  private async changeStopped(
    rawCode: string,
    action: 'stop' | 'resume',
    reason: string,
    outerTx?: Transaction,
  ): Promise<MeetingDetail> {
    const meeting = await this.requireMeeting(rawCode, outerTx ?? this.prisma);

    await runInTransaction(this.prisma, outerTx, async (tx) => {
      await lockRow(tx, 'meetings', meeting.id);
      // 잠근 뒤 다시 읽어 그사이 바뀐 상태를 반영한다.
      const locked = await tx.goodplaceMeeting.findUniqueOrThrow({
        select: { status: true },
        where: { id: meeting.id },
      });
      const canChange =
        action === 'stop'
          ? CONTRACTABLE_MEETING_STATUSES.includes(locked.status)
          : locked.status === 'stopped';

      if (!canChange) {
        throw new ConflictException(`Meeting status ${locked.status} cannot ${action}`);
      }

      const now = new Date();
      await tx.goodplaceMeeting.update({
        data: { stoppedAt: action === 'stop' ? now : null },
        where: { id: meeting.id },
      });
      await tx.goodplaceMeetingRecord.create({
        data: {
          content: reason,
          kind: action === 'stop' ? 'stopped' : 'resumed',
          meetingId: meeting.id,
          recordedOn: toSeoulDate(now),
        },
      });
      await syncMeetingAndListings(tx, meeting.id);
    });

    return this.findByCode(meeting.code, outerTx);
  }

  /**
   * 일정 쓰기 트랜잭션. 화면용 API는 같은 시각 일정이 동시에 들어와 유일 제약에 걸리면 409로 바꾼다.
   * 바깥 트랜잭션(연동)에서는 먼저 찾아 409를 내므로 여기서 바꾸지 않는다(그 트랜잭션은 더 쓸 수 없다).
   */
  private async inScheduleTransaction(
    outerTx: Transaction | undefined,
    fn: (tx: Transaction) => Promise<void>,
  ): Promise<void> {
    try {
      await runInTransaction(this.prisma, outerTx, fn);
    } catch (error) {
      if (!outerTx && isScheduleTaken(error)) {
        throw new ConflictException(SCHEDULE_TAKEN_MESSAGE);
      }

      throw error;
    }
  }

  /** 미팅 행을 잠그고 지금 상태를 읽는다. 일정 쓰기는 모두 이 잠금 뒤에 한다. */
  private async lockMeetingForSchedule(
    tx: Transaction,
    meetingId: string,
  ): Promise<GoodplaceMeetingStatus> {
    await lockRow(tx, 'meetings', meetingId);
    const locked = await tx.goodplaceMeeting.findUniqueOrThrow({
      select: { status: true },
      where: { id: meetingId },
    });

    return locked.status;
  }

  private async requireSchedule(tx: Transaction, meetingId: string, scheduleId: string) {
    const schedule = await tx.goodplaceMeetingSchedule.findFirst({
      select: { id: true },
      where: { id: scheduleId, meetingId },
    });

    if (!schedule) {
      throw new NotFoundException(SCHEDULE_NOT_FOUND_MESSAGE);
    }
  }

  /**
   * 일정 한 줄을 더하거나(scheduleId 없음) 고친 뒤 첫 미팅 일시를 맞춘다. 미팅 행을 잠근 뒤에 부른다.
   * memo를 보내지 않으면(undefined) 메모는 그대로 둔다.
   */
  private async writeSchedule(
    tx: Transaction,
    meetingId: string,
    status: GoodplaceMeetingStatus,
    input: { meetAt: Date; memo?: string | null; scheduleId?: string },
  ): Promise<void> {
    if (status === 'stopped') {
      throw new ConflictException(MEETING_STOPPED_MESSAGE);
    }

    const taken = await tx.goodplaceMeetingSchedule.findFirst({
      select: { id: true },
      where: {
        meetAt: input.meetAt,
        meetingId,
        ...(input.scheduleId ? { id: { not: input.scheduleId } } : {}),
      },
    });

    if (taken) {
      throw new ConflictException(SCHEDULE_TAKEN_MESSAGE);
    }

    const memo = input.memo === undefined ? {} : { memo: input.memo };

    if (input.scheduleId) {
      await tx.goodplaceMeetingSchedule.update({
        data: { meetAt: input.meetAt, ...memo },
        where: { id: input.scheduleId },
      });
    } else {
      await tx.goodplaceMeetingSchedule.create({
        data: { meetAt: input.meetAt, meetingId, ...memo },
      });
    }

    await syncMeetingFirstMeetAt(tx, meetingId);
  }

  /** 관련 매물은 그 미팅의 미팅 매물이어야 한다. */
  private async requireMeetingListing(
    meetingId: string,
    listingId: string,
    db: DbClient,
  ): Promise<void> {
    const link = await db.goodplaceMeetingListing.findUnique({
      select: { listingId: true },
      // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
      where: { meetingId_listingId: { listingId, meetingId } },
    });

    if (!link) {
      throw new BadRequestException('Listing is not in this meeting');
    }
  }

  private async requireMeeting(
    rawCode: string,
    db: DbClient,
  ): Promise<{ id: string; code: string }> {
    const code = normalizeRandomCode(rawCode);
    const meeting = code
      ? await db.goodplaceMeeting.findUnique({
          select: { code: true, id: true },
          where: { code },
        })
      : null;

    if (!meeting) {
      throw meetingNotFound();
    }

    return meeting;
  }
}
