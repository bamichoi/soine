import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  formatDate,
  GoodplaceNotificationsService,
  toContractOverdueDraft,
  toMeetingIdleDraft,
} from './notifications.service';

// 2026-11-29 12:00 (한국 시각)
const NOW = new Date('2026-11-29T03:00:00.000Z');
const SOURCE_KEY = 'contract-overdue:contract-1';

type Contract = {
  id: string;
  status: string;
  balanceDueOn: Date;
  listing: { name: string };
  meeting: { code: string };
};

const OVERDUE_CONTRACT: Contract = {
  balanceDueOn: new Date('2026-11-28T00:00:00.000Z'),
  id: 'contract-1',
  listing: { name: '성수동 1층 상가' },
  meeting: { code: 'K7K3FQ9A' },
  status: 'contracting',
};

type Meeting = {
  id: string;
  code: string;
  title: string;
  status: string;
  /** 미팅 기록 날짜들 (DATE 컬럼, UTC 자정) */
  recordedOns: Date[];
  /** 미팅 일정 시각들 */
  scheduleMeetAts?: Date[];
};

// 마지막 기록 2026-11-20 → 2026-11-27 00:00(한국 시각)부터 알림 대상
const IDLE_MEETING: Meeting = {
  code: 'M3ETING1',
  id: 'meeting-1',
  recordedOns: [new Date('2026-11-10T00:00:00.000Z'), new Date('2026-11-20T00:00:00.000Z')],
  status: 'meeting',
  title: '성수동 카페 창업',
};
const IDLE_SOURCE_KEY = 'meeting-idle:meeting-1:2026-11-20';

type Row = {
  id: string;
  kind: string;
  title: string;
  body: string;
  refCode: string | null;
  linkPath: string;
  sourceKey: string;
  createdAt: Date;
  readAt: Date | null;
  resolvedAt: Date | null;
};

// 알림 테이블을 메모리 배열로 흉내 낸다. 쓰는 조건(where)만 해석한다.
// 계약 조회는 실제 조건(status, balanceDueOn < 오늘)대로 걸러 경계를 함께 확인한다.
// 미팅 기록·일정 묶기(groupBy)도 실제 조건(미팅 상태, 일정 시각 범위)대로 흉내 낸다.
function createPrismaMock(contracts: Contract[], rows: Row[] = [], meetings: Meeting[] = []) {
  type Where = {
    id?: string;
    kind?: string;
    readAt?: null;
    resolvedAt?: null | { lt: Date };
    sourceKey?: { in?: string[]; notIn?: string[] };
  };
  const matches = (row: Row, where: Where) =>
    (where.id === undefined || row.id === where.id) &&
    (where.kind === undefined || row.kind === where.kind) &&
    (where.readAt === undefined || row.readAt === null) &&
    (where.resolvedAt === undefined ||
      (where.resolvedAt === null
        ? row.resolvedAt === null
        : row.resolvedAt !== null && row.resolvedAt < where.resolvedAt.lt)) &&
    (where.sourceKey?.in === undefined || where.sourceKey.in.includes(row.sourceKey)) &&
    (where.sourceKey?.notIn === undefined || !where.sourceKey.notIn.includes(row.sourceKey));
  const notification = {
    count: jest.fn(({ where }: { where: Where }) =>
      Promise.resolve(rows.filter((row) => matches(row, where)).length),
    ),
    createMany: jest.fn(({ data }: { data: Omit<Row, 'id' | 'readAt' | 'resolvedAt'>[] }) => {
      for (const item of data) {
        rows.push({
          ...item,
          id: `notification-${rows.length + 1}`,
          readAt: null,
          resolvedAt: null,
        });
      }
      return Promise.resolve({ count: data.length });
    }),
    deleteMany: jest.fn(({ where }: { where: Where }) => {
      const before = rows.length;
      const kept = rows.filter((row) => !matches(row, where));
      rows.splice(0, rows.length, ...kept);
      return Promise.resolve({ count: before - kept.length });
    }),
    findMany: jest.fn(({ where }: { where: Where }) =>
      Promise.resolve(
        rows
          .filter((row) => matches(row, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      ),
    ),
    findUnique: jest.fn(({ where }: { where: { id: string } }) =>
      Promise.resolve(rows.find((row) => row.id === where.id) ?? null),
    ),
    update: jest.fn(({ data, where }: { data: Partial<Row>; where: { sourceKey: string } }) => {
      const row = rows.find((item) => item.sourceKey === where.sourceKey);
      Object.assign(row ?? {}, data);
      return Promise.resolve(row);
    }),
    updateMany: jest.fn(({ data, where }: { data: Partial<Row>; where: Where }) => {
      const targets = rows.filter((row) => matches(row, where));
      for (const row of targets) {
        Object.assign(row, data);
      }
      return Promise.resolve({ count: targets.length });
    }),
  };
  const contract = {
    findMany: jest.fn(({ where }: { where: { status: string; balanceDueOn: { lt: Date } } }) =>
      Promise.resolve(
        contracts.filter(
          (item) =>
            item.status === where.status &&
            item.balanceDueOn.getTime() < where.balanceDueOn.lt.getTime(),
        ),
      ),
    ),
  };
  type StatusWhere = { status: { in: string[] } };
  const latest = (meeting: Meeting) =>
    meeting.recordedOns.reduce<Date | null>(
      (max, date) => (max === null || date > max ? date : max),
      null,
    );
  const meetingRecord = {
    groupBy: jest.fn(({ where }: { where: { meeting: StatusWhere } }) =>
      Promise.resolve(
        meetings
          .filter((meeting) => where.meeting.status.in.includes(meeting.status))
          .map((meeting) => ({ _max: { recordedOn: latest(meeting) }, meetingId: meeting.id }))
          .filter((group) => group._max.recordedOn !== null),
      ),
    ),
  };
  type ScheduleWhere = { meeting: StatusWhere; meetAt: { lt?: Date; gte?: Date } };
  const inRange = (meetAt: Date, range: ScheduleWhere['meetAt']) =>
    (range.lt === undefined || meetAt < range.lt) &&
    (range.gte === undefined || meetAt >= range.gte);
  const meetingSchedule = {
    groupBy: jest.fn(({ where }: { where: ScheduleWhere }) =>
      Promise.resolve(
        meetings
          .filter((meeting) => where.meeting.status.in.includes(meeting.status))
          .map((meeting) => {
            const times = (meeting.scheduleMeetAts ?? []).filter((meetAt) =>
              inRange(meetAt, where.meetAt),
            );
            const max = times.reduce<Date | null>(
              (latestAt, meetAt) => (latestAt === null || meetAt > latestAt ? meetAt : latestAt),
              null,
            );
            return { _max: { meetAt: max }, count: times.length, meetingId: meeting.id };
          })
          .filter((group) => group.count > 0)
          .map(({ _max, meetingId }) => ({ _max, meetingId })),
      ),
    ),
  };
  const meeting = {
    findMany: jest.fn(({ where }: { where: StatusWhere & { id: { in: string[] } } }) =>
      Promise.resolve(
        meetings
          .filter((item) => where.status.in.includes(item.status) && where.id.in.includes(item.id))
          .map(({ code, id, title }) => ({ code, id, title })),
      ),
    ),
  };
  const prisma = {
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    goodplaceContract: contract,
    goodplaceMeeting: meeting,
    goodplaceMeetingRecord: meetingRecord,
    goodplaceMeetingSchedule: meetingSchedule,
    goodplaceNotification: notification,
  };

  return {
    meeting,
    meetingRecord,
    notification,
    rows,
    service: new GoodplaceNotificationsService(prisma as unknown as PrismaService),
  };
}

describe('toContractOverdueDraft', () => {
  it('names the listing, the case code and the balance due date, from the next Seoul midnight', () => {
    expect(toContractOverdueDraft(OVERDUE_CONTRACT)).toEqual({
      body: '잔금일 2026.11.28이 지났어요. 계약완료나 계약취소를 눌러 주세요.',
      // 2026-11-29 00:00 (한국 시각)
      createdAt: new Date('2026-11-28T15:00:00.000Z'),
      linkPath: '/goodplace/contracts/contract-1',
      refCode: 'K7K3FQ9A',
      sourceKey: SOURCE_KEY,
      title: '「성수동 1층 상가」 계약 처리가 필요해요',
    });
    expect(formatDate(new Date('2027-01-05T00:00:00.000Z'))).toBe('2027.01.05');
  });
});

describe('GoodplaceNotificationsService', () => {
  it('creates one notification per overdue contract, even when listed again', async () => {
    const mock = createPrismaMock([OVERDUE_CONTRACT]);

    const first = await mock.service.list(NOW);
    const second = await mock.service.list(NOW);

    expect(mock.rows).toHaveLength(1);
    expect(mock.notification.createMany).toHaveBeenCalledTimes(1);
    expect(mock.notification.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(first).toEqual(second);
    expect(first).toEqual({
      items: [
        {
          body: '잔금일 2026.11.28이 지났어요. 계약완료나 계약취소를 눌러 주세요.',
          createdAt: '2026-11-28T15:00:00.000Z',
          id: 'notification-1',
          kind: 'contract_overdue',
          linkPath: '/goodplace/contracts/contract-1',
          readAt: null,
          refCode: 'K7K3FQ9A',
          title: '「성수동 1층 상가」 계약 처리가 필요해요',
        },
      ],
      unreadCount: 1,
    });
  });

  it('waits until the day after the balance due date, at Seoul midnight', async () => {
    const dueToday = { ...OVERDUE_CONTRACT, balanceDueOn: new Date('2026-11-29T00:00:00.000Z') };

    // 잔금일 당일 23:59 (한국 시각): 아직 아니다.
    const mock = createPrismaMock([dueToday]);
    expect((await mock.service.list(new Date('2026-11-29T14:59:59.999Z'))).items).toEqual([]);

    // 다음 날 00:00 (한국 시각): 알림이 생기고, 알림 시각도 그때다.
    const result = await mock.service.list(new Date('2026-11-29T15:00:00.000Z'));
    expect(result.items.map((item) => item.createdAt)).toEqual(['2026-11-29T15:00:00.000Z']);
  });

  it('drops the notification once the contract is completed or cancelled', async () => {
    const contracts = [OVERDUE_CONTRACT, { ...OVERDUE_CONTRACT, id: 'contract-2' }];
    const mock = createPrismaMock(contracts);
    expect((await mock.service.list(NOW)).unreadCount).toBe(2);

    contracts[0] = { ...OVERDUE_CONTRACT, status: 'completed' };
    contracts[1] = { ...OVERDUE_CONTRACT, id: 'contract-2', status: 'cancelled' };
    const result = await mock.service.list(NOW);

    expect(result).toEqual({ items: [], unreadCount: 0 });
    expect(mock.rows.map((row) => row.resolvedAt)).toEqual([NOW, NOW]);
  });

  it('drops the notification when the balance due date moves to today or later', async () => {
    const contracts = [OVERDUE_CONTRACT];
    const mock = createPrismaMock(contracts);
    await mock.service.list(NOW);

    contracts[0] = { ...OVERDUE_CONTRACT, balanceDueOn: new Date('2026-11-29T00:00:00.000Z') };
    const result = await mock.service.list(NOW);

    expect(result.items).toEqual([]);
    expect(mock.rows[0]?.resolvedAt).toEqual(NOW);
  });

  it('reopens a resolved notification as unread with the new text', async () => {
    const mock = createPrismaMock(
      [OVERDUE_CONTRACT],
      [
        {
          ...toContractOverdueDraft({ ...OVERDUE_CONTRACT, listing: { name: '이전 매물' } }),
          id: 'notification-1',
          kind: 'contract_overdue',
          readAt: NOW,
          resolvedAt: NOW,
        },
      ],
    );

    const result = await mock.service.list(NOW);

    expect(result.unreadCount).toBe(1);
    expect(result.items[0]?.title).toBe('「성수동 1층 상가」 계약 처리가 필요해요');
    expect(mock.notification.createMany).not.toHaveBeenCalled();
  });

  it('marks every open notification as read', async () => {
    const mock = createPrismaMock([OVERDUE_CONTRACT, { ...OVERDUE_CONTRACT, id: 'contract-2' }]);
    expect((await mock.service.list(NOW)).unreadCount).toBe(2);

    await mock.service.readAll(NOW);
    const result = await mock.service.list(NOW);

    expect(result.unreadCount).toBe(0);
    expect(result.items.map((item) => item.readAt)).toEqual([NOW.toISOString(), NOW.toISOString()]);
  });

  it('marks one notification as read and keeps the first read time', async () => {
    const mock = createPrismaMock([OVERDUE_CONTRACT]);
    await mock.service.list(NOW);

    await mock.service.read('notification-1', NOW);
    await mock.service.read('notification-1', new Date('2026-11-30T00:00:00.000Z'));

    expect(mock.rows[0]?.readAt).toEqual(NOW);
    expect((await mock.service.list(NOW)).unreadCount).toBe(0);
  });

  it('deletes notifications resolved more than 30 days ago and keeps the rest', async () => {
    const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
    // 60일 전 잔금일인데 아직 계약예정인 계약. 그 알림은 처리 안 된 채 남아야 한다.
    const stillOverdue = {
      ...OVERDUE_CONTRACT,
      balanceDueOn: new Date('2026-09-30T00:00:00.000Z'),
      id: 'contract-3',
    };
    const resolved = (id: string, contractId: string, resolvedAt: Date): Row => ({
      ...toContractOverdueDraft({ ...stillOverdue, id: contractId }),
      id,
      kind: 'contract_overdue',
      readAt: null,
      resolvedAt,
    });
    const mock = createPrismaMock(
      [stillOverdue],
      [
        resolved('old', 'contract-1', daysAgo(31)),
        resolved('recent', 'contract-2', daysAgo(29)),
        {
          ...toContractOverdueDraft(stillOverdue),
          id: 'open',
          kind: 'contract_overdue',
          readAt: null,
          resolvedAt: null,
        },
      ],
    );

    const result = await mock.service.list(NOW);

    expect(mock.rows.map((row) => row.id)).toEqual(['recent', 'open']);
    expect(result.items.map((item) => item.id)).toEqual(['open']);
  });

  it('rejects an unknown notification', async () => {
    const mock = createPrismaMock([]);

    await expect(
      mock.service.read('00000000-0000-4000-8000-000000000000', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('toMeetingIdleDraft', () => {
  it('names the meeting and links to its detail, from Seoul midnight 7 days after the last record', () => {
    expect(
      toMeetingIdleDraft({
        ...IDLE_MEETING,
        baseOn: new Date('2026-11-20T00:00:00.000Z'),
      }),
    ).toEqual({
      body: '확인이 필요할 것 같아요.',
      // 2026-11-27 00:00 (한국 시각)
      createdAt: new Date('2026-11-26T15:00:00.000Z'),
      linkPath: '/goodplace/meetings/M3ETING1',
      refCode: 'M3ETING1',
      sourceKey: IDLE_SOURCE_KEY,
      title: '「성수동 카페 창업」 미팅을 한 지 7일이 지났어요',
    });
  });
});

describe('GoodplaceNotificationsService meeting idle', () => {
  const idleItems = (result: { items: { kind: string }[] }) =>
    result.items.filter((item) => item.kind === 'meeting_idle');

  it('waits until Seoul midnight 7 days after the last record', async () => {
    const mock = createPrismaMock([], [], [IDLE_MEETING]);

    // 2026-11-26 23:59 (한국 시각): 아직 아니다.
    expect(idleItems(await mock.service.list(new Date('2026-11-26T14:59:59.999Z')))).toEqual([]);

    // 2026-11-27 00:00 (한국 시각): 알림이 생기고, 알림 시각도 그때다.
    const result = await mock.service.list(new Date('2026-11-26T15:00:00.000Z'));
    expect(result.items).toEqual([
      {
        body: '확인이 필요할 것 같아요.',
        createdAt: '2026-11-26T15:00:00.000Z',
        id: 'notification-1',
        kind: 'meeting_idle',
        linkPath: '/goodplace/meetings/M3ETING1',
        readAt: null,
        refCode: 'M3ETING1',
        title: '「성수동 카페 창업」 미팅을 한 지 7일이 지났어요',
      },
    ]);
    expect(mock.rows[0]?.sourceKey).toBe(IDLE_SOURCE_KEY);
  });

  it('creates one notification per base date, even when listed again', async () => {
    const mock = createPrismaMock([], [], [IDLE_MEETING]);

    await mock.service.list(NOW);
    await mock.service.list(NOW);
    const result = await mock.service.list(NOW);

    expect(mock.rows).toHaveLength(1);
    expect(mock.notification.createMany).toHaveBeenCalledTimes(1);
    expect(result.unreadCount).toBe(1);
  });

  it('resolves the notification on a new record and notifies again 7 days later', async () => {
    const meetings = [IDLE_MEETING];
    const mock = createPrismaMock([], [], meetings);
    await mock.service.list(NOW);

    // 2026-11-28에 새 기록 → 기존 알림은 처리됨, 아직 7일이 안 됐다.
    meetings[0] = {
      ...IDLE_MEETING,
      recordedOns: [...IDLE_MEETING.recordedOns, new Date('2026-11-28T00:00:00.000Z')],
    };
    expect(await mock.service.list(NOW)).toEqual({ items: [], unreadCount: 0 });
    expect(mock.rows[0]?.resolvedAt).toEqual(NOW);

    // 2026-12-05 00:00 (한국 시각): 새 기준일로 알림이 한 번 더 생긴다.
    const later = new Date('2026-12-04T15:00:00.000Z');
    const result = await mock.service.list(later);
    expect(result.items.map((item) => item.createdAt)).toEqual(['2026-12-04T15:00:00.000Z']);
    expect(mock.rows.map((row) => row.sourceKey)).toEqual([
      IDLE_SOURCE_KEY,
      'meeting-idle:meeting-1:2026-11-28',
    ]);
  });

  it.each([
    'contracting',
    'contracted',
    'stopped',
  ])('resolves the notification when the meeting becomes %s', async (status) => {
    const meetings = [IDLE_MEETING];
    const mock = createPrismaMock([], [], meetings);
    expect((await mock.service.list(NOW)).unreadCount).toBe(1);

    meetings[0] = { ...IDLE_MEETING, status };
    expect(await mock.service.list(NOW)).toEqual({ items: [], unreadCount: 0 });
    expect(mock.rows[0]?.resolvedAt).toEqual(NOW);
  });

  it('treats a meeting back from a cancelled contract as a target', async () => {
    const mock = createPrismaMock([], [], [{ ...IDLE_MEETING, status: 'contract_cancelled' }]);

    expect(idleItems(await mock.service.list(NOW))).toHaveLength(1);
  });

  it('skips a meeting without any record or past schedule', async () => {
    const mock = createPrismaMock([], [], [{ ...IDLE_MEETING, recordedOns: [] }]);

    expect((await mock.service.list(NOW)).items).toEqual([]);
    expect(mock.meeting.findMany).not.toHaveBeenCalled();
  });

  // ADR-0026 D-3·9절 5: 기준일 = max(마지막 기록 날짜, 지난 일정의 한국 날짜), 다가오는 일정이 있으면 대상 아님
  it('uses the last past schedule for a meeting without records', async () => {
    const mock = createPrismaMock(
      [],
      [],
      [
        {
          ...IDLE_MEETING,
          recordedOns: [],
          // 2026-11-21 00:30 (한국 시각) → 기준일 2026-11-21
          scheduleMeetAts: [new Date('2026-11-20T15:30:00.000Z')],
        },
      ],
    );

    await mock.service.list(NOW);

    expect(mock.rows.map((row) => row.sourceKey)).toEqual(['meeting-idle:meeting-1:2026-11-21']);
  });

  it('takes the later of the last record and the last past schedule', async () => {
    const mock = createPrismaMock(
      [],
      [],
      [{ ...IDLE_MEETING, scheduleMeetAts: [new Date('2026-11-14T05:00:00.000Z')] }],
    );
    await mock.service.list(NOW);
    expect(mock.rows.map((row) => row.sourceKey)).toEqual([IDLE_SOURCE_KEY]);

    // 지난 일정이 기록보다 늦으면 그 날이 기준일이다(2026-11-21 → 11-28 0시부터 알림).
    const later = createPrismaMock(
      [],
      [],
      [{ ...IDLE_MEETING, scheduleMeetAts: [new Date('2026-11-21T05:00:00.000Z')] }],
    );
    const result = await later.service.list(NOW);
    expect(later.rows.map((row) => row.sourceKey)).toEqual(['meeting-idle:meeting-1:2026-11-21']);
    expect(result.items.map((item) => item.createdAt)).toEqual(['2026-11-27T15:00:00.000Z']);
  });

  it('does not notify while an upcoming schedule (today included) exists, and resolves the open one', async () => {
    const meetings = [IDLE_MEETING];
    const mock = createPrismaMock([], [], meetings);
    expect((await mock.service.list(NOW)).unreadCount).toBe(1);

    // 오늘(2026-11-29) 10:00 일정은 지금(12:00)보다 앞이어도 다가오는 일정이다.
    meetings[0] = { ...IDLE_MEETING, scheduleMeetAts: [new Date('2026-11-29T01:00:00.000Z')] };
    expect(await mock.service.list(NOW)).toEqual({ items: [], unreadCount: 0 });
    expect(mock.rows[0]?.resolvedAt).toEqual(NOW);

    // 다음 날이 되면 그 일정은 지난 일정이 되고, 7일 뒤(12-06 0시)에 새 기준일로 알림이 생긴다.
    expect((await mock.service.list(new Date('2026-11-30T03:00:00.000Z'))).items).toEqual([]);
    const result = await mock.service.list(new Date('2026-12-05T15:00:00.000Z'));
    expect(result.items.map((item) => item.createdAt)).toEqual(['2026-12-05T15:00:00.000Z']);
    expect(mock.rows.at(-1)?.sourceKey).toBe('meeting-idle:meeting-1:2026-11-29');
  });

  it('follows a renamed meeting in the title', async () => {
    const meetings = [IDLE_MEETING];
    const mock = createPrismaMock([], [], meetings);
    await mock.service.list(NOW);
    await mock.service.read('notification-1', NOW);

    meetings[0] = { ...IDLE_MEETING, title: '성수동 베이커리 창업' };
    const result = await mock.service.list(NOW);

    expect(mock.rows).toHaveLength(1);
    expect(result.items.map((item) => item.title)).toEqual([
      '「성수동 베이커리 창업」 미팅을 한 지 7일이 지났어요',
    ]);
    // 열린 알림의 이름만 바뀌면 읽음은 그대로 둔다.
    expect(result.unreadCount).toBe(0);
  });

  it('keeps contract overdue notifications apart from meeting idle notifications', async () => {
    const contracts = [OVERDUE_CONTRACT];
    const meetings = [IDLE_MEETING];
    const mock = createPrismaMock(contracts, [], meetings);
    const both = await mock.service.list(NOW);
    expect(both.items.map((item) => item.kind).sort()).toEqual([
      'contract_overdue',
      'meeting_idle',
    ]);

    // 미팅만 대상에서 빠지면 잔금일 알림은 그대로다.
    meetings[0] = { ...IDLE_MEETING, status: 'stopped' };
    expect((await mock.service.list(NOW)).items.map((item) => item.kind)).toEqual([
      'contract_overdue',
    ]);

    // 계약만 처리되면 미팅 알림은 그대로다.
    meetings[0] = IDLE_MEETING;
    contracts[0] = { ...OVERDUE_CONTRACT, status: 'completed' };
    const result = await mock.service.list(NOW);
    expect(result.items.map((item) => item.kind)).toEqual(['meeting_idle']);
    expect(mock.rows.find((row) => row.kind === 'contract_overdue')?.resolvedAt).toEqual(NOW);
  });
});
