import type { AdminService } from '../admin-session/admin-service';
import type { ChoidolsangNotificationsService } from '../choidolsang/notifications/notifications.service';
import type { GoodplaceNotificationsService } from '../goodplace/notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { PushConfig } from './push-config';
import { PushDispatchJob } from './push-dispatch.job';
import { PushDispatchService } from './push-dispatch.service';
import type { PushMessage } from './push-messages';
import type { PushSendResult, PushTarget } from './push-sender';

const CONFIG: PushConfig = {
  privateKey: 'private',
  publicKey: 'public',
  subject: 'https://x.test',
};
/** 한국 시각 12:00 (조용한 시간 아님) */
const NOON = new Date('2026-12-02T03:00:00.000Z');
/** 한국 시각 23:00 (조용한 시간) */
const NIGHT = new Date('2026-12-02T14:00:00.000Z');

type NotificationRow = {
  id: string;
  kind: string;
  refCode: string | null;
  linkPath: string;
  createdAt: Date;
  readAt: Date | null;
  resolvedAt: Date | null;
  pushedAt: Date | null;
};

type SubscriptionRow = PushTarget & {
  id: string;
  adminId: string;
  createdAt: Date;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  failureCount: number;
};

type Access = { adminId: string; service: AdminService; pushEnabled: boolean };

function notification(id: string, overrides: Partial<NotificationRow> = {}): NotificationRow {
  return {
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    id,
    kind: 'reservation_overdue',
    linkPath: `/choidolsang/reservations/${id}`,
    pushedAt: null,
    readAt: null,
    refCode: id.toUpperCase(),
    resolvedAt: null,
    ...overrides,
  };
}

function subscription(id: string, adminId: string): SubscriptionRow {
  return {
    adminId,
    auth: 'auth',
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    failureCount: 0,
    id,
    lastFailureAt: null,
    lastSuccessAt: null,
    p256dh: 'p256dh',
  };
}

type NotificationWhere = { pushedAt?: null; resolvedAt?: null; id?: { in: string[] } };

/** 알림 표 하나를 메모리 배열로 흉내 낸다(쓰는 조건만 해석한다). */
function notificationTable(rows: NotificationRow[]) {
  const matches = (row: NotificationRow, where: NotificationWhere) =>
    (where.pushedAt === undefined || row.pushedAt === null) &&
    (where.resolvedAt === undefined || row.resolvedAt === null) &&
    (where.id === undefined || where.id.in.includes(row.id));

  return {
    findMany: jest.fn(({ where }: { where: NotificationWhere }) =>
      Promise.resolve(
        rows
          .filter((row) => matches(row, where))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      ),
    ),
    updateMany: jest.fn(
      ({ data, where }: { data: Partial<NotificationRow>; where: NotificationWhere }) => {
        const targets = rows.filter((row) => matches(row, where));
        for (const row of targets) {
          Object.assign(row, data);
        }
        return Promise.resolve({ count: targets.length });
      },
    ),
  };
}

function createDispatch({
  choidolsang = [],
  goodplace = [],
  subscriptions = [],
  access = [],
  config = CONFIG,
  respond = () => ({ ok: true }),
}: {
  choidolsang?: NotificationRow[];
  goodplace?: NotificationRow[];
  subscriptions?: SubscriptionRow[];
  access?: Access[];
  config?: PushConfig | null;
  respond?: (target: PushTarget, message: PushMessage) => PushSendResult;
}) {
  type SubscriptionWhere = {
    id?: string;
    admin?: { services: { some: { service: AdminService; pushEnabled: boolean } } };
  };
  const subscriptionMatches = (row: SubscriptionRow, where: SubscriptionWhere) => {
    if (where.id !== undefined && row.id !== where.id) {
      return false;
    }

    const some = where.admin?.services.some;
    return (
      !some ||
      access.some(
        (item) =>
          item.adminId === row.adminId &&
          item.service === some.service &&
          item.pushEnabled === some.pushEnabled,
      )
    );
  };
  const adminPushSubscription = {
    deleteMany: jest.fn(({ where }: { where: SubscriptionWhere }) => {
      const kept = subscriptions.filter((row) => !subscriptionMatches(row, where));
      const count = subscriptions.length - kept.length;
      subscriptions.splice(0, subscriptions.length, ...kept);
      return Promise.resolve({ count });
    }),
    findMany: jest.fn(({ where }: { where: SubscriptionWhere }) =>
      Promise.resolve(subscriptions.filter((row) => subscriptionMatches(row, where))),
    ),
    updateMany: jest.fn(
      ({
        data,
        where,
      }: {
        data: Omit<Partial<SubscriptionRow>, 'failureCount'> & {
          failureCount?: number | { increment: number };
        };
        where: SubscriptionWhere;
      }) => {
        for (const row of subscriptions.filter((item) => subscriptionMatches(item, where))) {
          const { failureCount, ...rest } = data;
          Object.assign(row, rest);

          if (typeof failureCount === 'number') {
            row.failureCount = failureCount;
          } else if (failureCount) {
            row.failureCount += failureCount.increment;
          }
        }
        return Promise.resolve({ count: 1 });
      },
    ),
  };
  const prisma = {
    adminPushSubscription,
    choidolsangNotification: notificationTable(choidolsang),
    goodplaceNotification: notificationTable(goodplace),
  };
  const choidolsangNotifications = {
    deleteOldResolved: jest.fn(() => Promise.resolve()),
    syncOverdueReservations: jest.fn(() => Promise.resolve()),
  };
  const goodplaceNotifications = {
    deleteOldResolved: jest.fn(() => Promise.resolve()),
    syncIdleMeetings: jest.fn(() => Promise.resolve()),
    syncOverdueContracts: jest.fn(() => Promise.resolve()),
  };
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const send = jest.fn((target: PushTarget, message: PushMessage) => {
    sent.push({ endpoint: target.endpoint, message });
    return Promise.resolve(respond(target, message));
  });

  return {
    choidolsangNotifications,
    goodplaceNotifications,
    prisma,
    send,
    sent,
    service: new PushDispatchService(
      prisma as unknown as PrismaService,
      choidolsangNotifications as unknown as ChoidolsangNotificationsService,
      goodplaceNotifications as unknown as GoodplaceNotificationsService,
      config,
      { send },
    ),
    subscriptions,
  };
}

describe('PushDispatchService', () => {
  it('syncs both services with the same functions as the notification list', async () => {
    const mock = createDispatch({});

    await mock.service.run(NOON);

    expect(mock.choidolsangNotifications.syncOverdueReservations).toHaveBeenCalledWith(NOON);
    expect(mock.choidolsangNotifications.deleteOldResolved).toHaveBeenCalledWith(NOON);
    expect(mock.goodplaceNotifications.syncOverdueContracts).toHaveBeenCalledWith(NOON);
    expect(mock.goodplaceNotifications.syncIdleMeetings).toHaveBeenCalledWith(NOON);
    expect(mock.goodplaceNotifications.deleteOldResolved).toHaveBeenCalledWith(NOON);
  });

  it('sends a new notification once to each device of admins who have access and push on', async () => {
    const choidolsang = [notification('r1')];
    const mock = createDispatch({
      access: [
        { adminId: 'kim', pushEnabled: true, service: 'choidolsang' },
        // 권한은 있지만 푸시를 끈 관리자
        { adminId: 'lee', pushEnabled: false, service: 'choidolsang' },
        // 다른 서비스 권한만 있는 관리자
        { adminId: 'park', pushEnabled: true, service: 'goodplace' },
      ],
      choidolsang,
      subscriptions: [
        subscription('kim-phone', 'kim'),
        subscription('kim-laptop', 'kim'),
        subscription('lee-phone', 'lee'),
        subscription('park-phone', 'park'),
      ],
    });

    const first = await mock.service.run(NOON);
    const second = await mock.service.run(new Date(NOON.getTime() + 10 * 60 * 1000));

    expect(mock.sent.map((item) => item.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/kim-phone',
      'https://fcm.googleapis.com/fcm/send/kim-laptop',
    ]);
    expect(mock.sent[0]?.message).toMatchObject({
      tag: 'choidolsang:r1',
      title: '초이돌상 · 업무 완료가 필요해요',
    });
    expect(choidolsang[0]?.pushedAt).toEqual(NOON);
    expect(first).toEqual({ attempted: 2, processed: 1, skipped: null });
    expect(second).toEqual({ attempted: 0, processed: 0, skipped: null });
  });

  it('marks pushedAt before sending so a failed send is not retried', async () => {
    const choidolsang = [notification('r1')];
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang,
      respond: () => ({ gone: false, ok: false, statusCode: 500 }),
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    await mock.service.run(NOON);
    await mock.service.run(new Date(NOON.getTime() + 10 * 60 * 1000));

    expect(mock.send).toHaveBeenCalledTimes(1);
    expect(mock.subscriptions[0]).toMatchObject({ failureCount: 1, lastFailureAt: NOON });
  });

  it('sends one push per notification, oldest first, without grouping', async () => {
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'goodplace' }],
      goodplace: [
        notification('c2', {
          createdAt: new Date('2026-12-01T15:00:00.000Z'),
          kind: 'contract_overdue',
        }),
        notification('c1', {
          createdAt: new Date('2026-11-30T15:00:00.000Z'),
          kind: 'contract_overdue',
        }),
        notification('m1', {
          createdAt: new Date('2026-12-01T16:00:00.000Z'),
          kind: 'meeting_idle',
        }),
      ],
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    await mock.service.run(NOON);

    expect(mock.sent.map((item) => item.message.tag)).toEqual([
      'goodplace:c1',
      'goodplace:c2',
      'goodplace:m1',
    ]);
  });

  it('does not send already read notifications, but marks them as processed', async () => {
    const choidolsang = [notification('r1', { readAt: NOON })];
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang,
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    await mock.service.run(NOON);

    expect(mock.send).not.toHaveBeenCalled();
    expect(choidolsang[0]?.pushedAt).toEqual(NOON);
  });

  it('does not send resolved notifications', async () => {
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang: [notification('r1', { resolvedAt: NOON })],
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    await mock.service.run(NOON);

    expect(mock.send).not.toHaveBeenCalled();
  });

  it('keeps notifications for the morning during quiet hours (22:00-08:00 Seoul)', async () => {
    const choidolsang = [notification('r1')];
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang,
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    const night = await mock.service.run(NIGHT);

    expect(night.skipped).toBe('quiet');
    expect(mock.send).not.toHaveBeenCalled();
    expect(choidolsang[0]?.pushedAt).toBeNull();
    // 알림 맞추기는 조용한 시간에도 한다.
    expect(mock.choidolsangNotifications.syncOverdueReservations).toHaveBeenCalledWith(NIGHT);

    // 08:00(한국 시각) 작업에서 보낸다.
    await mock.service.run(new Date('2026-12-02T23:00:00.000Z'));
    expect(mock.send).toHaveBeenCalledTimes(1);
  });

  it('deletes a subscription the push service answered 404/410 for, and skips it afterwards', async () => {
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang: [
        notification('r1', { createdAt: new Date('2026-11-30T00:00:00.000Z') }),
        notification('r2'),
      ],
      respond: (target) =>
        target.endpoint.endsWith('/gone')
          ? { gone: true, ok: false, statusCode: 410 }
          : { ok: true },
      subscriptions: [subscription('gone', 'kim'), subscription('kim-phone', 'kim')],
    });

    await mock.service.run(NOON);

    expect(mock.subscriptions.map((row) => row.id)).toEqual(['kim-phone']);
    expect(
      mock.sent.map((item) => `${item.message.tag} → ${item.endpoint.split('/').pop()}`),
    ).toEqual([
      'choidolsang:r1 → gone',
      'choidolsang:r1 → kim-phone',
      'choidolsang:r2 → kim-phone',
    ]);
    expect(mock.subscriptions[0]).toMatchObject({ failureCount: 0, lastSuccessAt: NOON });
  });

  it('only marks notifications as processed when push is not configured', async () => {
    const choidolsang = [notification('r1')];
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang,
      config: null,
      subscriptions: [subscription('kim-phone', 'kim')],
    });

    const result = await mock.service.run(NIGHT);

    expect(result).toEqual({ attempted: 0, processed: 1, skipped: 'disabled' });
    expect(mock.send).not.toHaveBeenCalled();
    expect(choidolsang[0]?.pushedAt).toEqual(NIGHT);
  });

  it('never sends to an endpoint outside the push services, even if it is in the database', async () => {
    const odd = { ...subscription('odd', 'kim'), endpoint: 'https://example.com/push' };
    const mock = createDispatch({
      access: [{ adminId: 'kim', pushEnabled: true, service: 'choidolsang' }],
      choidolsang: [notification('r1')],
      subscriptions: [odd],
    });

    await mock.service.run(NOON);

    expect(mock.send).not.toHaveBeenCalled();
  });
});

describe('PushDispatchJob', () => {
  it('skips a run while the previous one is still going', async () => {
    let finish: () => void = () => undefined;
    const run = jest.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ attempted: 0, processed: 0, skipped: null });
        }),
    );
    const job = new PushDispatchJob({ run } as unknown as PushDispatchService);

    const first = job.runOnce(NOON);
    await expect(job.runOnce(NOON)).resolves.toBe(false);
    finish();
    await expect(first).resolves.toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('keeps going after a failed run', async () => {
    const run = jest
      .fn()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({ attempted: 0, processed: 0, skipped: null });
    const job = new PushDispatchJob({ run } as unknown as PushDispatchService);

    await expect(job.runOnce(NOON)).resolves.toBe(true);
    await expect(job.runOnce(NOON)).resolves.toBe(true);
  });
});
