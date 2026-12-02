import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  GoodplaceContractStatus,
  GoodplaceMeetingStatus,
} from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { toDateOnly, toDateString } from '../common/goodplace-fields';
import type { ScheduleQueryDto } from './dto/schedule.dto';

/** 한 번에 불러올 수 있는 최대 기간(일). 달력 한 화면은 최대 6주다. */
const MAX_RANGE_DAYS = 62;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 달력에 보이는 미팅 상태. 진행중단된 미팅은 보이지 않는다. */
const SCHEDULED_MEETING_STATUSES: GoodplaceMeetingStatus[] = [
  'meeting',
  'contracting',
  'contracted',
  'contract_cancelled',
];
/** 달력에 보이는 계약 상태. 취소된 계약은 계약·잔금 둘 다 보이지 않는다. */
const SCHEDULED_CONTRACT_STATUSES: GoodplaceContractStatus[] = ['contracting', 'completed'];

export type ScheduleItem =
  | {
      kind: 'meeting';
      /** 미팅 일정 id (같은 미팅이 같은 날 두 번 있어도 겹치지 않는다) */
      id: string;
      meetingId: string;
      /** 한국 날짜 (YYYY-MM-DD) */
      date: string;
      /** 이 일정의 미팅 일시 */
      meetAt: string;
      /** N번째 미팅 (그 미팅 일정을 시각, 만든 순서로 센 순번. 1부터) */
      sequence: number;
      /** 일정 메모 */
      memo: string | null;
      /** 미팅 상태 */
      status: GoodplaceMeetingStatus;
      /** 케이스 번호 (미팅 주소에 쓴다) */
      caseCode: string;
      customerName: string;
      /** 미팅 제목 */
      title: string;
    }
  | {
      kind: 'contract';
      id: string;
      /** 계약일 (YYYY-MM-DD) */
      date: string;
      status: GoodplaceContractStatus;
      caseCode: string;
      customerName: string;
      listingName: string;
    }
  | {
      kind: 'balance';
      /** 계약 id (계약 상세 주소에 쓴다) */
      id: string;
      /** 잔금일 (YYYY-MM-DD) */
      date: string;
      /** 계약 상태 */
      status: GoodplaceContractStatus;
      caseCode: string;
      customerName: string;
      listingName: string;
      /** 잔금(만원) */
      balance: number;
    };

function seoulDateRangeToInstants(from: string, to: string) {
  return {
    gte: new Date(toDateOnly(from).getTime() - SEOUL_OFFSET_MS),
    lt: new Date(toDateOnly(to).getTime() - SEOUL_OFFSET_MS),
  };
}

function toSeoulDateString(date: Date): string {
  return new Date(date.getTime() + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

const SCHEDULE_SELECT = {
  id: true,
  meetAt: true,
  meeting: {
    select: {
      code: true,
      customer: { select: { name: true } },
      id: true,
      status: true,
      title: true,
    },
  },
  meetingId: true,
  memo: true,
} as const;

const CONTRACT_INCLUDE = {
  listing: { select: { name: true } },
  meeting: { select: { code: true, customer: { select: { name: true } } } },
} as const;

@Injectable()
export class GoodplaceScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 기간 안의 미팅(미팅 일정마다 그 일시 기준), 계약(계약일 기준), 잔금(잔금일 기준)을 시간순으로 돌려준다.
   * 미팅 일정의 순번(N번째 미팅)은 기간 밖 일정까지 세어 매긴다.
   */
  async list({ from, to }: ScheduleQueryDto): Promise<ScheduleItem[]> {
    const days = (toDateOnly(to).getTime() - toDateOnly(from).getTime()) / (24 * 60 * 60 * 1000);

    if (days <= 0 || days > MAX_RANGE_DAYS) {
      throw new BadRequestException(`Range must be 1 to ${MAX_RANGE_DAYS} days`);
    }

    const dateRange = { gte: toDateOnly(from), lt: toDateOnly(to) };
    const [schedules, contracts, balances] = await this.prisma.$transaction([
      this.prisma.goodplaceMeetingSchedule.findMany({
        orderBy: [{ meetAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: SCHEDULE_SELECT,
        where: {
          meetAt: seoulDateRangeToInstants(from, to),
          meeting: { status: { in: SCHEDULED_MEETING_STATUSES } },
        },
      }),
      this.prisma.goodplaceContract.findMany({
        include: CONTRACT_INCLUDE,
        orderBy: [{ contractedOn: 'asc' }, { createdAt: 'asc' }],
        where: { contractedOn: dateRange, status: { in: SCHEDULED_CONTRACT_STATUSES } },
      }),
      this.prisma.goodplaceContract.findMany({
        include: CONTRACT_INCLUDE,
        orderBy: [{ balanceDueOn: 'asc' }, { createdAt: 'asc' }],
        where: { balanceDueOn: dateRange, status: { in: SCHEDULED_CONTRACT_STATUSES } },
      }),
    ]);

    const sequences = await this.countSequences(schedules);

    return [
      ...schedules.map(
        (schedule): ScheduleItem => ({
          caseCode: schedule.meeting.code,
          customerName: schedule.meeting.customer.name,
          date: toSeoulDateString(schedule.meetAt),
          id: schedule.id,
          kind: 'meeting',
          meetAt: schedule.meetAt.toISOString(),
          meetingId: schedule.meetingId,
          memo: schedule.memo,
          sequence: sequences.get(schedule.id) ?? 1,
          status: schedule.meeting.status,
          title: schedule.meeting.title,
        }),
      ),
      ...contracts.map(
        (contract): ScheduleItem => ({
          caseCode: contract.meeting.code,
          customerName: contract.meeting.customer.name,
          date: toDateString(contract.contractedOn),
          id: contract.id,
          kind: 'contract',
          listingName: contract.listing.name,
          status: contract.status,
        }),
      ),
      ...balances.map(
        (contract): ScheduleItem => ({
          balance: contract.balance,
          caseCode: contract.meeting.code,
          customerName: contract.meeting.customer.name,
          date: toDateString(contract.balanceDueOn),
          id: contract.id,
          kind: 'balance',
          listingName: contract.listing.name,
          status: contract.status,
        }),
      ),
    ];
  }

  /** 보이는 일정의 미팅들에 대해 모든 일정을 한 번에 읽어 일정 id별 순번을 매긴다. */
  private async countSequences(schedules: { meetingId: string }[]): Promise<Map<string, number>> {
    const meetingIds = [...new Set(schedules.map((schedule) => schedule.meetingId))];
    const sequences = new Map<string, number>();

    if (meetingIds.length === 0) {
      return sequences;
    }

    const all = await this.prisma.goodplaceMeetingSchedule.findMany({
      orderBy: [{ meetAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, meetingId: true },
      where: { meetingId: { in: meetingIds } },
    });
    const counts = new Map<string, number>();

    for (const schedule of all) {
      const sequence = (counts.get(schedule.meetingId) ?? 0) + 1;
      counts.set(schedule.meetingId, sequence);
      sequences.set(schedule.id, sequence);
    }

    return sequences;
  }
}
