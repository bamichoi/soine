import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  formatDate,
  GoodplaceNotificationsService,
  toContractOverdueDraft,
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
function createPrismaMock(contracts: Contract[], rows: Row[] = []) {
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
  const prisma = {
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    goodplaceContract: contract,
    goodplaceNotification: notification,
  };

  return {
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
