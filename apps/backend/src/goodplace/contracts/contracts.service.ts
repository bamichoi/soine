import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_PAGE_SIZE, type Pagination, toPagination } from '../../common/page-size';
import { normalizeRandomCode } from '../../common/random-code';
import { runInTransaction, type Transaction } from '../../common/transaction';
import type { GoodplaceContractStatus, Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { toDateOnly, toDateString, toSeoulDate } from '../common/goodplace-fields';
import { pickSearch, type SortOrder } from '../common/list-query';
import {
  CONTRACTABLE_MEETING_STATUSES,
  lockMeetingListings,
  lockRow,
  syncMeetingAndListings,
} from '../common/status-sync';
import { type ListingOption, toListingOption } from '../listings/listings.service';
import { type MeetingRecord, RECORD_INCLUDE, toMeetingRecord } from '../meetings/meetings.service';
import {
  BALANCE_DUE_BEFORE_CONTRACT_MESSAGE,
  type ContractFieldsDto,
  type ContractNeeds,
  type ContractSearchField,
  type ContractSortField,
  type CreateContractDto,
  type ListContractsQueryDto,
} from './dto/contract.dto';
import { buildOverdueContractWhere, isOverdueContract } from './overdue';

export type ContractSummary = {
  id: string;
  /** 케이스 번호 (미팅과 같다) */
  caseCode: string;
  contractedOn: string;
  customer: { code: string; name: string; phone: string };
  listing: { code: string; name: string };
  commission: number;
  /** 잔금(만원) */
  balance: number;
  /** 잔금일 (YYYY-MM-DD) */
  balanceDueOn: string;
  status: GoodplaceContractStatus;
  /** 잔금일이 지났는데 아직 계약예정이라 계약완료·계약취소 처리가 필요하다 (ADR-0016) */
  needsAction: boolean;
};

export type ContractDetail = Omit<ContractSummary, 'listing'> & {
  meeting: { code: string; title: string };
  listing: ListingOption & { clientName: string; clientPhone: string };
  landlordName: string;
  landlordPhone: string;
  deposit: number;
  rent: number;
  premium: number;
  leaseStartOn: string;
  leaseEndOn: string;
  specialTerms: string | null;
  downPayment: number;
  isMyListing: boolean;
  isMyClient: boolean;
  cancelReason: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  /** 계약 히스토리: 이 계약이 속한 미팅의 로그 (날짜순) */
  history: MeetingRecord[];
  createdAt: string;
  updatedAt: string;
};

export type ContractListResponse = {
  items: ContractSummary[];
  pagination: Pagination;
  /** 계약 처리가 필요한 계약 수. 검색·필터와 관계없이 전체에서 센다(목록 위 안내 줄). */
  needsActionCount: number;
};

type ContractWhere = Prisma.GoodplaceContractWhereInput;

const SUMMARY_INCLUDE = {
  listing: true,
  meeting: { include: { customer: true } },
} satisfies Prisma.GoodplaceContractInclude;

const DETAIL_INCLUDE = {
  listing: true,
  meeting: {
    include: {
      customer: true,
      records: {
        include: RECORD_INCLUDE,
        orderBy: [{ recordedOn: 'asc' as const }, { createdAt: 'asc' as const }],
      },
    },
  },
} satisfies Prisma.GoodplaceContractInclude;

type ContractWithSummary = Prisma.GoodplaceContractGetPayload<{ include: typeof SUMMARY_INCLUDE }>;
type ContractWithDetail = Prisma.GoodplaceContractGetPayload<{ include: typeof DETAIL_INCLUDE }>;

function toSummary(contract: ContractWithSummary, now = new Date()): ContractSummary {
  const { listing, meeting } = contract;

  return {
    balance: contract.balance,
    balanceDueOn: toDateString(contract.balanceDueOn),
    caseCode: meeting.code,
    commission: contract.commission,
    contractedOn: toDateString(contract.contractedOn),
    customer: {
      code: meeting.customer.code,
      name: meeting.customer.name,
      phone: meeting.customer.phone,
    },
    id: contract.id,
    listing: { code: listing.code, name: listing.name },
    needsAction: isOverdueContract(contract, now),
    status: contract.status,
  };
}

function toDetail(contract: ContractWithDetail, now = new Date()): ContractDetail {
  const { listing, meeting } = contract;

  return {
    ...toSummary(contract, now),
    cancelReason: contract.cancelReason,
    cancelledAt: contract.cancelledAt?.toISOString() ?? null,
    completedAt: contract.completedAt?.toISOString() ?? null,
    createdAt: contract.createdAt.toISOString(),
    deposit: contract.deposit,
    downPayment: contract.downPayment,
    history: meeting.records.map(toMeetingRecord),
    isMyClient: contract.isMyClient,
    isMyListing: contract.isMyListing,
    landlordName: contract.landlordName,
    landlordPhone: contract.landlordPhone,
    leaseEndOn: toDateString(contract.leaseEndOn),
    leaseStartOn: toDateString(contract.leaseStartOn),
    listing: {
      ...toListingOption(listing),
      clientName: listing.clientName,
      clientPhone: listing.clientPhone,
    },
    meeting: { code: meeting.code, title: meeting.title },
    premium: contract.premium,
    rent: contract.rent,
    specialTerms: contract.specialTerms,
    updatedAt: contract.updatedAt.toISOString(),
  };
}

/** 케이스 번호·임차인·매물 이름·임대인으로 찾는다. field로 한 항목만 고를 수 있다. */
export function buildContractSearch(
  query: string,
  field: ContractSearchField = 'all',
): Prisma.GoodplaceContractWhereInput {
  if (!query) {
    return {};
  }

  const contains = { contains: query, mode: 'insensitive' as const };
  const code = normalizeRandomCode(query);

  return pickSearch<Prisma.GoodplaceContractWhereInput>(
    {
      caseCode: code ? { meeting: { code: { contains: code } } } : null,
      customer: { meeting: { customer: { name: contains } } },
      landlord: { landlordName: contains },
      listing: { listing: { name: contains } },
    },
    field,
  );
}

/** 할 일 필터. action이면 계약 처리가 필요한 계약만 */
export function buildContractNeedsWhere(
  needs: ContractNeeds | undefined,
  now: Date,
): ContractWhere {
  return needs === 'action' ? buildOverdueContractWhere(now) : {};
}

const CONTRACT_ORDER_BY: Record<
  ContractSortField,
  (order: SortOrder) => Prisma.GoodplaceContractOrderByWithRelationInput
> = {
  balance: (order) => ({ balance: order }),
  balanceDueOn: (order) => ({ balanceDueOn: order }),
  commission: (order) => ({ commission: order }),
  contractedOn: (order) => ({ contractedOn: order }),
  customer: (order) => ({ meeting: { customer: { name: order } } }),
  listing: (order) => ({ listing: { name: order } }),
  status: (order) => ({ status: order }),
};

/** 계약취소를 할 수 있는 상태. 계약취소는 최종 상태다(ADR-0019). */
const CANCELLABLE_CONTRACT_STATUSES: readonly GoodplaceContractStatus[] = [
  'contracting',
  'completed',
];

/** 완료 뒤 취소일 때 미팅 로그 내용 앞에 붙이는 표시 (ADR-0019) */
export const COMPLETED_CANCEL_LOG_PREFIX = '[계약완료 뒤 취소] ';

function contractNotFound() {
  return new NotFoundException('Contract not found');
}

/** 계약 항목을 저장할 값으로 바꾼다. 임대인이 의뢰인과 같으면 의뢰인 값을 복사한다. */
function toFieldData(
  input: ContractFieldsDto,
  client: { clientName: string; clientPhone: string },
) {
  if (input.leaseEndOn < input.leaseStartOn) {
    throw new BadRequestException('leaseEndOn must not be before leaseStartOn');
  }

  // DTO에서도 막지만 서비스를 직접 부르는 경우를 위해 한 번 더 확인한다.
  if (input.balanceDueOn < input.contractedOn) {
    throw new BadRequestException(BALANCE_DUE_BEFORE_CONTRACT_MESSAGE);
  }

  return {
    balance: input.balance,
    balanceDueOn: toDateOnly(input.balanceDueOn),
    commission: input.commission,
    contractedOn: toDateOnly(input.contractedOn),
    deposit: input.deposit,
    downPayment: input.downPayment,
    isMyClient: input.isMyClient,
    isMyListing: input.isMyListing,
    landlordName: input.landlordSameAsClient ? client.clientName : (input.landlordName as string),
    landlordPhone: input.landlordSameAsClient
      ? client.clientPhone
      : (input.landlordPhone as string),
    leaseEndOn: toDateOnly(input.leaseEndOn),
    leaseStartOn: toDateOnly(input.leaseStartOn),
    premium: input.premium,
    rent: input.rent,
    specialTerms: input.specialTerms ?? null,
  };
}

@Injectable()
export class GoodplaceContractsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 계약 목록. 정렬을 고르지 않으면 계약 처리가 필요한 계약(잔금일 오름차순)을 맨 위에 두고,
   * 그 아래에 나머지를 계약일이 늦은 순으로 둔다. 정렬을 고르면 그 정렬만 따른다(ADR-0016).
   */
  async list({
    field = 'all',
    needs,
    order = 'desc',
    page = 1,
    size = DEFAULT_PAGE_SIZE,
    q = '',
    sort,
    status,
  }: ListContractsQueryDto = {}): Promise<ContractListResponse> {
    const now = new Date();
    const overdue = buildOverdueContractWhere(now);
    const where: ContractWhere = {
      // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
      AND: [
        buildContractSearch(q, field),
        status ? { status } : {},
        buildContractNeedsWhere(needs, now),
      ],
    };
    // 같은 값끼리는 계약일이 늦은 것, 최근 계약 순.
    const orderBy: Prisma.GoodplaceContractOrderByWithRelationInput[] = [
      CONTRACT_ORDER_BY[sort ?? 'contractedOn'](order),
      { contractedOn: 'desc' },
      { createdAt: 'desc' },
    ];
    const skip = (page - 1) * size;

    if (sort) {
      const [total, contracts, needsActionCount] = await this.prisma.$transaction([
        this.prisma.goodplaceContract.count({ where }),
        this.prisma.goodplaceContract.findMany({
          include: SUMMARY_INCLUDE,
          orderBy,
          skip,
          take: size,
          where,
        }),
        this.prisma.goodplaceContract.count({ where: overdue }),
      ]);

      return {
        items: contracts.map((contract) => toSummary(contract, now)),
        needsActionCount,
        pagination: toPagination(page, size, total),
      };
    }

    // 기본 정렬: [계약 처리 필요 | 나머지] 두 구간을 이어 붙여 페이지를 자른다.
    // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
    const pinnedWhere: ContractWhere = { AND: [where, overdue] };
    // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
    const restWhere: ContractWhere = { AND: [where, { NOT: overdue }] };
    const [total, pinnedTotal, needsActionCount] = await this.prisma.$transaction([
      this.prisma.goodplaceContract.count({ where }),
      this.prisma.goodplaceContract.count({ where: pinnedWhere }),
      this.prisma.goodplaceContract.count({ where: overdue }),
    ]);
    const pinnedTake = Math.max(0, Math.min(size, pinnedTotal - skip));
    const restTake = size - pinnedTake;
    const [pinned, rest] = await Promise.all([
      pinnedTake > 0
        ? this.prisma.goodplaceContract.findMany({
            include: SUMMARY_INCLUDE,
            // 잔금일이 오래 지난 것부터
            orderBy: [{ balanceDueOn: 'asc' }, { createdAt: 'asc' }],
            skip,
            take: pinnedTake,
            where: pinnedWhere,
          })
        : Promise.resolve([]),
      restTake > 0
        ? this.prisma.goodplaceContract.findMany({
            include: SUMMARY_INCLUDE,
            orderBy,
            skip: Math.max(0, skip - pinnedTotal),
            take: restTake,
            where: restWhere,
          })
        : Promise.resolve([]),
    ]);

    return {
      items: [...pinned, ...rest].map((contract) => toSummary(contract, now)),
      needsActionCount,
      pagination: toPagination(page, size, total),
    };
  }

  /** tx를 넘기면 그 트랜잭션 안에서 읽는다(연동 API, ADR-0022 4-1). */
  async findById(id: string, tx?: Transaction): Promise<ContractDetail> {
    const contract = await (tx ?? this.prisma).goodplaceContract.findUnique({
      include: DETAIL_INCLUDE,
      where: { id },
    });

    if (!contract) {
      throw contractNotFound();
    }

    return toDetail(contract);
  }

  /**
   * 계약 진행: 미팅에서 매물 하나를 골라 계약을 만든다.
   * 미팅이 미팅중·계약취소 상태여야 하고, 미팅에 계약중·계약완료 계약이 없어야 하며,
   * 매물이 계약중·계약완료가 아니어야 한다. 미팅 매물에 없던 매물이면 함께 더한다.
   */
  async create(input: CreateContractDto, outerTx?: Transaction): Promise<ContractDetail> {
    const meetingCode = normalizeRandomCode(input.meetingCode);
    const meeting = meetingCode
      ? await (outerTx ?? this.prisma).goodplaceMeeting.findUnique({
          select: { id: true },
          where: { code: meetingCode },
        })
      : null;

    if (!meeting) {
      throw new BadRequestException('Unknown meeting');
    }

    const id = await runInTransaction(this.prisma, outerTx, async (tx) => {
      await lockRow(tx, 'meetings', meeting.id);
      const locked = await tx.goodplaceMeeting.findUniqueOrThrow({
        select: { status: true },
        where: { id: meeting.id },
      });

      if (!CONTRACTABLE_MEETING_STATUSES.includes(locked.status)) {
        throw new ConflictException(`Meeting status ${locked.status} cannot start a contract`);
      }

      // 한 미팅에 계약중 계약은 하나뿐이고, 계약완료된 계약이 있으면 새 계약을 만들지 않는다.
      const activeCount = await tx.goodplaceContract.count({
        where: { meetingId: meeting.id, status: { in: ['contracting', 'completed'] } },
      });

      if (activeCount > 0) {
        throw new ConflictException('Meeting already has a contract in progress or completed');
      }

      const listing = await tx.goodplaceListing.findUnique({
        select: { id: true },
        where: { id: input.listingId },
      });

      if (!listing) {
        throw new BadRequestException('Unknown listing');
      }

      // 한 매물에 진행 중인 계약은 하나뿐이다. 매물 행을 잠그고 다시 읽어 동시에 두 계약이 생기지 않게 한다.
      await lockMeetingListings(tx, meeting.id, [listing.id]);
      const target = await tx.goodplaceListing.findUniqueOrThrow({ where: { id: listing.id } });

      if (target.status === 'contracted' || target.status === 'contracting') {
        throw new ConflictException(`Listing status ${target.status} cannot start a contract`);
      }

      const link = await tx.goodplaceMeetingListing.findUnique({
        select: { listingId: true },
        // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
        where: { meetingId_listingId: { listingId: target.id, meetingId: meeting.id } },
      });

      if (!link) {
        await tx.goodplaceMeetingListing.create({
          data: { listingId: target.id, meetingId: meeting.id },
        });
      }

      const contract = await tx.goodplaceContract.create({
        data: { ...toFieldData(input, target), listingId: target.id, meetingId: meeting.id },
      });
      await syncMeetingAndListings(tx, meeting.id);

      return contract.id;
    });

    return this.findById(id, outerTx);
  }

  /** 계약중인 계약만 고칠 수 있다. */
  async update(
    id: string,
    input: ContractFieldsDto,
    outerTx?: Transaction,
  ): Promise<ContractDetail> {
    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const contract = await this.lockContract(tx, id);

      if (contract.status !== 'contracting') {
        throw new ConflictException('Only a contract in progress can be edited');
      }

      await tx.goodplaceContract.update({
        data: toFieldData(input, contract.listing),
        where: { id },
      });
    });

    return this.findById(id, outerTx);
  }

  /** 계약완료: 계약을 계약완료로 바꾸고 미팅·매물 상태를 다시 맞춘다. */
  async complete(id: string, outerTx?: Transaction): Promise<ContractDetail> {
    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const contract = await this.requireContracting(tx, id);

      await tx.goodplaceContract.update({
        data: { completedAt: new Date(), status: 'completed' },
        where: { id },
      });
      await syncMeetingAndListings(tx, contract.meetingId);
    });

    return this.findById(id, outerTx);
  }

  /**
   * 계약취소: 계약예정·계약완료인 계약을 취소한다. 사유를 계약과 미팅 로그에 남기고 미팅·매물 상태를 다시 맞춘다.
   * 같은 미팅에서 새 계약을 만들 수 있다. 완료 뒤 취소면 completedAt은 그대로 두고, 미팅 로그 앞에
   * `[계약완료 뒤 취소] `를 붙인다(계약의 cancelReason에는 사유만). 수수료는 수입에서 빠진다(ADR-0019).
   */
  async cancel(id: string, reason: string, outerTx?: Transaction): Promise<ContractDetail> {
    await runInTransaction(this.prisma, outerTx, async (tx) => {
      const contract = await this.lockContract(tx, id);

      if (!CANCELLABLE_CONTRACT_STATUSES.includes(contract.status)) {
        throw new ConflictException(
          `Contract status must be contracting or completed but is ${contract.status}`,
        );
      }

      const content =
        contract.status === 'completed' ? `${COMPLETED_CANCEL_LOG_PREFIX}${reason}` : reason;

      await tx.goodplaceContract.update({
        data: { cancelReason: reason, cancelledAt: new Date(), status: 'cancelled' },
        where: { id },
      });
      await tx.goodplaceMeetingRecord.create({
        data: {
          content,
          kind: 'contract_cancelled',
          meetingId: contract.meetingId,
          recordedOn: toSeoulDate(new Date()),
        },
      });
      await syncMeetingAndListings(tx, contract.meetingId);
    });

    return this.findById(id, outerTx);
  }

  private async requireContracting(tx: Prisma.TransactionClient, id: string) {
    const contract = await this.lockContract(tx, id);

    if (contract.status !== 'contracting') {
      throw new ConflictException(`Contract status must be contracting but is ${contract.status}`);
    }

    return contract;
  }

  /** 미팅 → 계약 순서로 잠근다. */
  private async lockContract(tx: Prisma.TransactionClient, id: string) {
    const found = await tx.goodplaceContract.findUnique({
      select: { meetingId: true },
      where: { id },
    });

    if (!found) {
      throw contractNotFound();
    }

    await lockRow(tx, 'meetings', found.meetingId);
    await lockRow(tx, 'contracts', id);

    return tx.goodplaceContract.findUniqueOrThrow({ include: { listing: true }, where: { id } });
  }
}
