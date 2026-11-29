import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  ChoidolsangNotificationsService,
  formatSeoulDateTime,
  toOverdueDraft,
} from './notifications.service';

const NOW = new Date('2026-11-29T03:00:00.000Z');
const OVERDUE_RESERVATION = {
  code: 'R7K3FQ9A',
  customerName: '김고객',
  eventAt: new Date('2026-11-28T05:00:00.000Z'),
  id: 'reservation-1',
};
const SOURCE_KEY = 'reservation-overdue:reservation-1';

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
function createPrismaMock(reservations: (typeof OVERDUE_RESERVATION)[], rows: Row[] = []) {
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
  const prisma = {
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    choidolsangNotification: notification,
    choidolsangReservation: { findMany: jest.fn(() => Promise.resolve(reservations)) },
  };

  return {
    notification,
    rows,
    service: new ChoidolsangNotificationsService(prisma as unknown as PrismaService),
  };
}

describe('toOverdueDraft', () => {
  it('names the reservation, its code and the event time in Seoul', () => {
    expect(toOverdueDraft(OVERDUE_RESERVATION)).toEqual({
      body: '2026.11.28 14:00 행사가 끝났어요. 업무 완료를 눌러 주세요.',
      createdAt: OVERDUE_RESERVATION.eventAt,
      linkPath: '/choidolsang/reservations/R7K3FQ9A',
      refCode: 'R7K3FQ9A',
      sourceKey: SOURCE_KEY,
      title: '「김고객 님 돌상」 업무 완료가 필요해요',
    });
    expect(formatSeoulDateTime(new Date('2026-12-31T15:30:00.000Z'))).toBe('2027.01.01 00:30');
  });
});

describe('ChoidolsangNotificationsService', () => {
  it('creates one notification per overdue reservation, even when listed again', async () => {
    const mock = createPrismaMock([OVERDUE_RESERVATION]);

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
          body: '2026.11.28 14:00 행사가 끝났어요. 업무 완료를 눌러 주세요.',
          createdAt: '2026-11-28T05:00:00.000Z',
          id: 'notification-1',
          kind: 'reservation_overdue',
          linkPath: '/choidolsang/reservations/R7K3FQ9A',
          readAt: null,
          refCode: 'R7K3FQ9A',
          title: '「김고객 님 돌상」 업무 완료가 필요해요',
        },
      ],
      unreadCount: 1,
    });
  });

  it('drops the notification once the reservation is completed or cancelled', async () => {
    const reservations = [OVERDUE_RESERVATION];
    const mock = createPrismaMock(reservations);
    await mock.service.list(NOW);

    reservations.pop();
    const result = await mock.service.list(NOW);

    expect(result).toEqual({ items: [], unreadCount: 0 });
    expect(mock.rows[0]?.resolvedAt).toEqual(NOW);
  });

  it('updates the text when the reservation changes and reopens it as unread', async () => {
    const reservations = [OVERDUE_RESERVATION];
    const mock = createPrismaMock(reservations, [
      {
        ...toOverdueDraft({ ...OVERDUE_RESERVATION, customerName: '이전이름' }),
        id: 'notification-1',
        kind: 'reservation_overdue',
        readAt: NOW,
        resolvedAt: NOW,
      },
    ]);

    const result = await mock.service.list(NOW);

    expect(result.unreadCount).toBe(1);
    expect(result.items[0]?.title).toBe('「김고객 님 돌상」 업무 완료가 필요해요');
    expect(mock.notification.createMany).not.toHaveBeenCalled();
  });

  it('marks every open notification as read', async () => {
    const mock = createPrismaMock([
      OVERDUE_RESERVATION,
      { ...OVERDUE_RESERVATION, code: 'B2C3D4E5', id: 'reservation-2' },
    ]);
    expect((await mock.service.list(NOW)).unreadCount).toBe(2);

    await mock.service.readAll(NOW);
    const result = await mock.service.list(NOW);

    expect(result.unreadCount).toBe(0);
    expect(result.items.map((item) => item.readAt)).toEqual([NOW.toISOString(), NOW.toISOString()]);
  });

  it('marks one notification as read and keeps the first read time', async () => {
    const mock = createPrismaMock([OVERDUE_RESERVATION]);
    await mock.service.list(NOW);

    await mock.service.read('notification-1', NOW);
    await mock.service.read('notification-1', new Date('2026-11-30T00:00:00.000Z'));

    expect(mock.rows[0]?.readAt).toEqual(NOW);
    expect((await mock.service.list(NOW)).unreadCount).toBe(0);
  });

  it('deletes notifications resolved more than 30 days ago and keeps the rest', async () => {
    const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
    // 60일 전 행사인데 아직 업무 완료 안 된 예약. 그 알림은 처리 안 된 채 남아야 한다.
    const stillOverdue = { ...OVERDUE_RESERVATION, eventAt: daysAgo(60), id: 'reservation-3' };
    const resolved = (id: string, reservationId: string, resolvedAt: Date): Row => ({
      ...toOverdueDraft({ ...OVERDUE_RESERVATION, eventAt: daysAgo(60), id: reservationId }),
      id,
      kind: 'reservation_overdue',
      readAt: null,
      resolvedAt,
    });
    const mock = createPrismaMock(
      [stillOverdue],
      [
        resolved('old', 'reservation-1', daysAgo(31)),
        resolved('recent', 'reservation-2', daysAgo(29)),
        {
          ...toOverdueDraft(stillOverdue),
          id: 'open',
          kind: 'reservation_overdue',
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
