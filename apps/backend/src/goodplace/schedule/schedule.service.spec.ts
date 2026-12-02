import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { GoodplaceScheduleService } from './schedule.service';

type Contract = {
  id: string;
  contractedOn: Date;
  balanceDueOn: Date;
  balance: number;
  status: string;
  createdAt: Date;
  listing: { name: string };
  meeting: { code: string; customer: { name: string } };
};

function day(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function contract(overrides: Partial<Contract> & { id: string }): Contract {
  return {
    balance: 2700,
    balanceDueOn: day('2026-12-01'),
    contractedOn: day('2026-11-25'),
    createdAt: day('2026-11-25'),
    listing: { name: `매물-${overrides.id}` },
    meeting: { code: 'K7K3FQ9A', customer: { name: '김임차' } },
    status: 'contracting',
    ...overrides,
  };
}

type DateRange = { gte: Date; lt: Date };
type ContractWhere = {
  contractedOn?: DateRange;
  balanceDueOn?: DateRange;
  status: { in: string[] };
};

function inRange(value: Date, range: DateRange) {
  return value >= range.gte && value < range.lt;
}

type Schedule = {
  id: string;
  meetingId: string;
  meetAt: Date;
  memo: string | null;
  createdAt: Date;
  meeting: {
    id: string;
    code: string;
    status: string;
    title: string;
    customer: { name: string };
  };
};

const MEETING = {
  code: 'M7K3FQ9A',
  customer: { name: '홍길동' },
  id: 'meeting-1',
  status: 'meeting',
  title: '연남동 카페 자리',
};

function schedule(id: string, meetAt: string, overrides: Partial<Schedule> = {}): Schedule {
  return {
    createdAt: new Date(meetAt),
    id,
    meetAt: new Date(meetAt),
    meeting: MEETING,
    meetingId: MEETING.id,
    memo: null,
    ...overrides,
  };
}

type ScheduleWhere = {
  meetAt?: DateRange;
  meeting?: { status: { in: string[] } };
  meetingId?: { in: string[] };
};

function setup(contracts: Contract[], schedules: Schedule[] = []) {
  const prisma = {
    $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    goodplaceContract: {
      findMany: jest.fn(({ where }: { where: ContractWhere }) =>
        Promise.resolve(
          contracts.filter(
            (row) =>
              where.status.in.includes(row.status) &&
              (!where.contractedOn || inRange(row.contractedOn, where.contractedOn)) &&
              (!where.balanceDueOn || inRange(row.balanceDueOn, where.balanceDueOn)),
          ),
        ),
      ),
    },
    goodplaceMeetingSchedule: {
      findMany: jest.fn(({ where }: { where: ScheduleWhere }) =>
        Promise.resolve(
          schedules
            .filter(
              (row) =>
                (!where.meetAt || inRange(row.meetAt, where.meetAt)) &&
                (!where.meeting || where.meeting.status.in.includes(row.meeting.status)) &&
                (!where.meetingId || where.meetingId.in.includes(row.meetingId)),
            )
            .sort((a, b) => a.meetAt.getTime() - b.meetAt.getTime()),
        ),
      ),
    },
  };

  return new GoodplaceScheduleService(prisma as unknown as PrismaService);
}

describe('GoodplaceScheduleService balance items', () => {
  it('shows a balance item on the balance due date, linked to the contract', async () => {
    const service = setup([contract({ id: 'contract-1' })]);

    const items = await service.list({ from: '2026-11-30', to: '2027-01-11' });

    expect(items).toEqual([
      {
        balance: 2700,
        caseCode: 'K7K3FQ9A',
        customerName: '김임차',
        date: '2026-12-01',
        id: 'contract-1',
        kind: 'balance',
        listingName: '매물-contract-1',
        status: 'contracting',
      },
    ]);
  });

  it('shows the contract and its balance separately when both fall in the range', async () => {
    const service = setup([
      contract({ id: 'contract-1', status: 'completed' }),
      contract({ balanceDueOn: day('2027-02-01'), id: 'contract-2' }),
    ]);

    const items = await service.list({ from: '2026-11-23', to: '2027-01-04' });

    expect(items.map((item) => `${item.kind}:${item.id}:${item.date}`)).toEqual([
      'contract:contract-1:2026-11-25',
      'contract:contract-2:2026-11-25',
      'balance:contract-1:2026-12-01',
    ]);
  });

  it('leaves out cancelled contracts', async () => {
    const service = setup([contract({ id: 'contract-1', status: 'cancelled' })]);

    await expect(service.list({ from: '2026-11-23', to: '2027-01-04' })).resolves.toEqual([]);
  });

  it('refuses a range that is too long', async () => {
    await expect(setup([]).list({ from: '2026-01-01', to: '2026-06-01' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('GoodplaceScheduleService meeting schedules', () => {
  // 한 미팅에 일정 셋: 11-20(첫 미팅), 12-05(2번째), 12-09(3번째)
  const SCHEDULES = [
    schedule('schedule-1', '2026-11-20T05:00:00.000Z'),
    schedule('schedule-2', '2026-12-05T05:00:00.000Z', { memo: '연남동 매물 2곳' }),
    schedule('schedule-3', '2026-12-09T05:00:00.000Z'),
  ];

  it('shows every schedule of a meeting with its schedule id and sequence', async () => {
    const service = setup([], SCHEDULES);

    const items = await service.list({ from: '2026-11-30', to: '2027-01-11' });

    expect(items).toEqual([
      {
        caseCode: 'M7K3FQ9A',
        customerName: '홍길동',
        date: '2026-12-05',
        id: 'schedule-2',
        kind: 'meeting',
        meetAt: '2026-12-05T05:00:00.000Z',
        meetingId: 'meeting-1',
        memo: '연남동 매물 2곳',
        sequence: 2,
        status: 'meeting',
        title: '연남동 카페 자리',
      },
      expect.objectContaining({ id: 'schedule-3', sequence: 3 }),
    ]);
  });

  it('uses the Seoul midnight as the range boundary', async () => {
    const service = setup(
      [],
      [
        // 2026-11-30 23:59 (한국 시각) → 범위 밖
        schedule('before', '2026-11-30T14:59:00.000Z', { meetingId: 'meeting-2' }),
        // 2026-12-01 00:00 (한국 시각) → 범위 안, 날짜는 12-01
        schedule('first', '2026-11-30T15:00:00.000Z', { meetingId: 'meeting-3' }),
      ],
    );

    const items = await service.list({ from: '2026-12-01', to: '2026-12-08' });

    expect(items.map((item) => `${item.id}:${item.date}`)).toEqual(['first:2026-12-01']);
  });

  it('hides schedules of a stopped meeting', async () => {
    const stopped = { ...MEETING, status: 'stopped' };
    const service = setup(
      [],
      SCHEDULES.map((row) => ({ ...row, meeting: stopped })),
    );

    await expect(service.list({ from: '2026-11-30', to: '2027-01-11' })).resolves.toEqual([]);
  });
});
