// 웹 푸시 실제 DB 통합 시험 (ADR-0027). 가짜 Prisma로는 확인되지 않는 것을 본다:
// 받을 기기 고르기(권한 행 pushEnabled ⋈ 구독), pushedAt 채우기, 404/410 구독 삭제, 다른 관리자 구독 404, 계정 삭제 → 구독 삭제.
//
// PUSH_INTEGRATION_DATABASE_URL(없으면 CI가 넣는 DANDELION_INTEGRATION_DATABASE_URL)이 있을 때만 돈다.
// 마이그레이션을 적용한 버리는 DB를 가리켜야 한다. 실제 푸시 서비스로는 보내지 않는다(가짜 sender).
// 알림 맞추기(sync)는 가짜로 바꿔, 이 시험이 만든 알림이 실제 원본과 맞춰져 처리됨이 되지 않게 한다.
import { randomUUID } from 'node:crypto';
import type { ChoidolsangNotificationsService } from '../choidolsang/notifications/notifications.service';
import type { GoodplaceNotificationsService } from '../goodplace/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminPushService } from './admin-push.service';
import type { PushConfig } from './push-config';
import { PushDispatchService } from './push-dispatch.service';
import type { PushMessage } from './push-messages';
import type { PushSendResult, PushTarget } from './push-sender';

const DATABASE_URL =
  process.env.PUSH_INTEGRATION_DATABASE_URL ?? process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

const CONFIG: PushConfig = {
  privateKey: 'private',
  publicKey: 'public',
  subject: 'https://x.test',
};
/** 한국 시각 12:00 */
const NOON = new Date('2026-12-02T03:00:00.000Z');
const P256DH = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url');
const AUTH = Buffer.alloc(16, 3).toString('base64url');

function endpoint(label: string): string {
  return `https://fcm.googleapis.com/fcm/send/it-${label}-${randomUUID()}`;
}

describeWithDatabase('web push (real database)', () => {
  let prisma: PrismaService;
  let previousDatabaseUrl: string | undefined;
  const adminIds: string[] = [];
  const notificationIds: string[] = [];
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const goneEndpoints = new Set<string>();

  beforeAll(async () => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    prisma = new PrismaService();
    await prisma.onModuleInit();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.choidolsangNotification.deleteMany({ where: { id: { in: notificationIds } } });
      await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
      await prisma.onModuleDestroy();
    }

    process.env.DATABASE_URL = previousDatabaseUrl;
  });

  async function createAdmin(pushEnabled: boolean, endpoints: string[]) {
    const id = randomUUID();
    adminIds.push(id);
    await prisma.admin.create({
      data: {
        email: `it-push-${id}@soine.test`,
        id,
        name: '통합시험',
        passwordHash: 'not-a-real-hash',
        pushSubscriptions: {
          create: endpoints.map((item) => ({ auth: AUTH, endpoint: item, p256dh: P256DH })),
        },
        services: { create: [{ pushEnabled, service: 'choidolsang' }] },
      },
    });
    return id;
  }

  function createDispatch() {
    const sender = {
      send: (target: PushTarget, message: PushMessage): Promise<PushSendResult> => {
        sent.push({ endpoint: target.endpoint, message });
        return Promise.resolve(
          goneEndpoints.has(target.endpoint)
            ? { gone: true, ok: false, statusCode: 410 }
            : { ok: true },
        );
      },
    };
    const noop = () => Promise.resolve();

    return new PushDispatchService(
      prisma,
      {
        deleteOldResolved: noop,
        syncOverdueReservations: noop,
      } as unknown as ChoidolsangNotificationsService,
      {
        deleteOldResolved: noop,
        syncIdleMeetings: noop,
        syncOverdueContracts: noop,
      } as unknown as GoodplaceNotificationsService,
      CONFIG,
      sender,
    );
  }

  it('sends once to the devices of admins with push on, deletes gone devices and marks pushedAt', async () => {
    const onPhone = endpoint('on-phone');
    const onGone = endpoint('on-gone');
    const offPhone = endpoint('off-phone');
    goneEndpoints.add(onGone);
    const onAdmin = await createAdmin(true, [onPhone, onGone]);
    await createAdmin(false, [offPhone]);

    const notification = await prisma.choidolsangNotification.create({
      data: {
        body: '시험',
        kind: 'reservation_overdue',
        linkPath: '/choidolsang/reservations/ITPUSH01',
        refCode: 'ITPUSH01',
        sourceKey: `it-push:${randomUUID()}`,
        title: '시험',
      },
    });
    notificationIds.push(notification.id);

    await createDispatch().run(NOON);
    await createDispatch().run(new Date(NOON.getTime() + 10 * 60 * 1000));

    const ours = sent.filter((item) => item.message.tag === `choidolsang:${notification.id}`);
    expect(ours.map((item) => item.endpoint).sort()).toEqual([onGone, onPhone].sort());
    expect(ours[0]?.message.body).toContain('ITPUSH01');

    const after = await prisma.choidolsangNotification.findUnique({
      where: { id: notification.id },
    });
    expect(after?.pushedAt).toEqual(NOON);

    const remaining = await prisma.adminPushSubscription.findMany({
      where: { adminId: onAdmin },
    });
    expect(remaining.map((row) => row.endpoint)).toEqual([onPhone]);
    expect(remaining[0]?.lastSuccessAt).toEqual(NOON);
  });

  it("hides another admin's device and removes devices with the account", async () => {
    const otherEndpoint = endpoint('other');
    const other = await createAdmin(true, [otherEndpoint]);
    const me = await createAdmin(true, []);
    const service = new AdminPushService(prisma, CONFIG, {
      send: () => Promise.resolve({ ok: true }),
    });

    await expect(service.status(me, otherEndpoint)).rejects.toMatchObject({ status: 404 });
    await service.unsubscribe(me, otherEndpoint);
    expect(await prisma.adminPushSubscription.count({ where: { endpoint: otherEndpoint } })).toBe(
      1,
    );

    await prisma.admin.delete({ where: { id: other } });
    expect(await prisma.adminPushSubscription.count({ where: { endpoint: otherEndpoint } })).toBe(
      0,
    );
  });

  it('moves a device to the admin who turns it on there', async () => {
    const shared = endpoint('shared');
    const first = await createAdmin(true, [shared]);
    const second = await createAdmin(true, []);
    const service = new AdminPushService(prisma, CONFIG, {
      send: () => Promise.resolve({ ok: true }),
    });

    await service.subscribe(
      second,
      { endpoint: shared, keys: { auth: AUTH, p256dh: P256DH } },
      'ua',
    );

    const rows = await prisma.adminPushSubscription.findMany({ where: { endpoint: shared } });
    expect(rows.map((row) => row.adminId)).toEqual([second]);
    expect(rows[0]?.adminId).not.toBe(first);
  });
});
