import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminPushService } from './admin-push.service';
import type { PushConfig } from './push-config';
import type { PushSender } from './push-sender';

const CONFIG: PushConfig = {
  privateKey: 'private',
  publicKey: 'public',
  subject: 'https://x.test',
};
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-1';
const KEYS = {
  auth: Buffer.alloc(16, 3).toString('base64url'),
  p256dh: Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 7)]).toString('base64url'),
};
const NOW = new Date('2026-12-02T03:00:00.000Z');

function createService({
  config = CONFIG,
  send = jest.fn(() => Promise.resolve({ ok: true as const })),
}: {
  config?: PushConfig | null;
  send?: jest.Mock;
} = {}) {
  const subscription = {
    count: jest.fn((): Promise<number> => Promise.resolve(0)),
    deleteMany: jest.fn((args: unknown) => ({ deleteMany: args })),
    findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
    updateMany: jest.fn((): Promise<{ count: number }> => Promise.resolve({ count: 1 })),
    upsert: jest.fn((args: unknown) => ({ upsert: args })),
  };
  const transaction = jest.fn((operations: unknown[]) =>
    Promise.resolve(operations.map(() => ({ lastFailureAt: null, lastSuccessAt: null }))),
  );
  const prisma = { $transaction: transaction, adminPushSubscription: subscription };
  const sender: PushSender = { send };

  return {
    send,
    service: new AdminPushService(prisma as unknown as PrismaService, config, sender),
    subscription,
    transaction,
  };
}

describe('AdminPushService', () => {
  it('gives out only the public key, or 503 when push is not configured', () => {
    expect(createService().service.getConfig()).toEqual({ publicKey: 'public' });
    expect(() => createService({ config: null }).service.getConfig()).toThrow(
      ServiceUnavailableException,
    );
  });

  describe('subscribe', () => {
    it('rejects an endpoint outside the push services or over http with 400', async () => {
      const { service, transaction } = createService();

      for (const endpoint of ['https://example.com/push', 'http://fcm.googleapis.com/fcm/send/x']) {
        await expect(
          service.subscribe('me', { endpoint, keys: KEYS }, 'ua'),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rejects keys with the wrong length with 400', async () => {
      const { service } = createService();

      await expect(
        service.subscribe('me', { endpoint: ENDPOINT, keys: { ...KEYS, auth: 'AAAA' } }, 'ua'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows at most 10 devices per admin (409)', async () => {
      const { service, subscription } = createService();
      subscription.count.mockResolvedValue(10);

      await expect(
        service.subscribe('me', { endpoint: ENDPOINT, keys: KEYS }, 'ua'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(subscription.count).toHaveBeenCalledWith({
        where: { adminId: 'me', endpoint: { not: ENDPOINT } },
      });
    });

    it('moves a device that another admin turned on to the current admin', async () => {
      const { service, subscription, transaction } = createService();

      await service.subscribe('me', { endpoint: ENDPOINT, keys: KEYS }, 'Mozilla/5.0');

      expect(subscription.deleteMany).toHaveBeenCalledWith({
        where: { adminId: { not: 'me' }, endpoint: ENDPOINT },
      });
      expect(subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { ...KEYS, adminId: 'me', endpoint: ENDPOINT, userAgent: 'Mozilla/5.0' },
          update: { ...KEYS, userAgent: 'Mozilla/5.0' },
          where: { endpoint: ENDPOINT },
        }),
      );
      expect(transaction).toHaveBeenCalledTimes(1);
    });
  });

  it("does not show another admin's subscription (404)", async () => {
    const { service, subscription } = createService();

    await expect(service.status('me', ENDPOINT)).rejects.toBeInstanceOf(NotFoundException);
    expect(subscription.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { adminId: 'me', endpoint: ENDPOINT } }),
    );
  });

  it('removes only my own subscription', async () => {
    const { service, subscription } = createService();

    await service.unsubscribe('me', ENDPOINT);

    expect(subscription.deleteMany).toHaveBeenCalledWith({
      where: { adminId: 'me', endpoint: ENDPOINT },
    });
  });

  describe('sendTest', () => {
    const row = { auth: KEYS.auth, endpoint: ENDPOINT, id: 'sub-1', p256dh: KEYS.p256dh };

    it("returns 404 for another admin's device and sends nothing", async () => {
      const { send, service } = createService();

      await expect(service.sendTest('me', ENDPOINT, NOW)).rejects.toBeInstanceOf(NotFoundException);
      expect(send).not.toHaveBeenCalled();
    });

    it('sends a test to this device only and records the success', async () => {
      const { send, service, subscription } = createService();
      subscription.findFirst.mockResolvedValue(row);

      await service.sendTest('me', ENDPOINT, NOW);

      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[0]).toBe(row);
      expect(send.mock.calls[0]?.[1]).toMatchObject({ title: '소이네 · 시험 알림', url: '/' });
      expect(subscription.updateMany).toHaveBeenLastCalledWith({
        data: { failureCount: 0, lastSuccessAt: NOW },
        where: { id: 'sub-1' },
      });
    });

    it('answers 429 within 10 seconds of the last test', async () => {
      const { send, service, subscription } = createService();
      subscription.findFirst.mockResolvedValue(row);
      subscription.updateMany.mockResolvedValueOnce({ count: 0 });

      const error = await service.sendTest('me', ENDPOINT, NOW).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(send).not.toHaveBeenCalled();
      expect(subscription.updateMany.mock.calls[0]).toEqual([
        {
          data: { lastTestAt: NOW },
          where: {
            id: 'sub-1',
            // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
            OR: [{ lastTestAt: null }, { lastTestAt: { lte: new Date(NOW.getTime() - 10_000) } }],
          },
        },
      ]);
    });

    it('deletes the subscription when the push service answers 410', async () => {
      const send = jest.fn(() => Promise.resolve({ gone: true, ok: false, statusCode: 410 }));
      const { service, subscription } = createService({ send });
      subscription.findFirst.mockResolvedValue(row);

      await service.sendTest('me', ENDPOINT, NOW);

      expect(subscription.deleteMany).toHaveBeenCalledWith({ where: { id: 'sub-1' } });
    });

    it('answers 503 when push is not configured', async () => {
      const { service } = createService({ config: null });

      await expect(service.sendTest('me', ENDPOINT, NOW)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });
  });
});
