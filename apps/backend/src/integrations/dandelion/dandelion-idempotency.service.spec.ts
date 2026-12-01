import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DandelionError } from './dandelion-errors';
import { DandelionIdempotencyService } from './dandelion-idempotency.service';
import type { AuthenticatedDandelionContext } from './dandelion-request';

const REQUEST_HASH = 'a'.repeat(64);

function createContext(): AuthenticatedDandelionContext {
  return {
    action: 'inquiry.status',
    audited: false,
    auth: {
      idempotencyKey: 'key-0001-abcdef',
      keyId: 'dnd-choidolsang-01',
      requestHash: REQUEST_HASH,
      secretSlot: 0,
      service: 'choidolsang',
    },
    clientIp: '10.0.0.1',
    method: 'POST',
    path: '/integrations/dandelion/v1/choidolsang/inquiries/11111111-1111-4111-8111-111111111111/status',
    requestId: '22222222-2222-4222-8222-222222222222',
    startedAt: Date.now(),
    targetId: '11111111-1111-4111-8111-111111111111',
    targetType: 'inquiry',
  };
}

/**
 * 트랜잭션을 흉내 낸다. 콜백이 던지면 그 안에서 쓴 것(tx.writes)을 버리고(롤백) 다시 던진다.
 * committed에는 커밋된 쓰기만 남는다.
 */
function createPrisma(options: { locked?: boolean; stored?: Record<string, unknown> | null } = {}) {
  const committed: { table: string; data: unknown }[] = [];
  const separate: { table: string; data: unknown }[] = [];
  let pending: { table: string; data: unknown }[] = [];
  const tx = {
    $queryRaw: jest.fn(() => Promise.resolve([{ locked: options.locked ?? true }])),
    dandelionAuditLog: {
      create: jest.fn(({ data }: { data: unknown }) => {
        pending.push({ data, table: 'audit' });
        return Promise.resolve(data);
      }),
    },
    dandelionIdempotencyRecord: {
      create: jest.fn(({ data }: { data: unknown }) => {
        pending.push({ data, table: 'idempotency' });
        return Promise.resolve(data);
      }),
      delete: jest.fn(() => Promise.resolve({})),
      findUnique: jest.fn(() => Promise.resolve(options.stored ?? null)),
    },
  };
  const prisma = {
    $executeRaw: jest.fn(() => Promise.resolve(0)),
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<unknown>) => {
      pending = [];

      try {
        const result = await fn(tx);
        committed.push(...pending);
        return result;
      } finally {
        pending = [];
      }
    }),
    dandelionAuditLog: {
      create: jest.fn(({ data }: { data: unknown }) => {
        separate.push({ data, table: 'audit' });
        return Promise.resolve(data);
      }),
    },
    dandelionIdempotencyRecord: {
      createMany: jest.fn(({ data }: { data: unknown[] }) => {
        separate.push({ data: data[0], table: 'idempotency' });
        return Promise.resolve({ count: 1 });
      }),
    },
  };

  return { committed, prisma, separate, tx };
}

function createService(prisma: ReturnType<typeof createPrisma>['prisma']) {
  const client = prisma as unknown as PrismaService;
  return new DandelionIdempotencyService(client, new DandelionAuditLogService(client));
}

describe('DandelionIdempotencyService (ADR-0020 4-3)', () => {
  it('runs the business change, stores the result and the audit row in the same transaction', async () => {
    const { committed, prisma, separate, tx } = createPrisma();
    const run = jest.fn(() => Promise.resolve({ data: { status: 'pending' } }));
    const reply = await createService(prisma).execute(createContext(), {
      run,
      successStatus: 200,
    });

    expect(reply).toEqual({ body: { data: { status: 'pending' } }, headers: {}, statusCode: 200 });
    expect(run).toHaveBeenCalledWith(tx);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 2000,
      timeout: 8000,
    });
    expect(committed.map((write) => write.table)).toEqual(['idempotency', 'audit']);
    expect(committed[0]!.data).toMatchObject({
      idempotencyKey: 'key-0001-abcdef',
      keyId: 'dnd-choidolsang-01',
      requestHash: REQUEST_HASH,
      responseBody: { data: { status: 'pending' } },
      statusCode: 200,
    });
    expect(committed[1]!.data).toMatchObject({ outcome: 'succeeded', statusCode: 200 });
    expect(separate).toEqual([]);
  });

  it('stores an expiry 7 days after creation', async () => {
    const { committed, prisma } = createPrisma();
    await createService(prisma).execute(createContext(), {
      run: () => Promise.resolve({ data: {} }),
      successStatus: 201,
    });
    const record = committed[0]!.data as { createdAt: Date; expiresAt: Date };

    expect(record.expiresAt.getTime() - record.createdAt.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('answers 409 IDEMPOTENCY_IN_PROGRESS with Retry-After when the advisory lock is taken', async () => {
    const { committed, prisma, separate } = createPrisma({ locked: false });
    const run = jest.fn();
    const reply = await createService(prisma).execute(createContext(), {
      run,
      successStatus: 200,
    });

    expect(reply.statusCode).toBe(409);
    expect(reply.headers).toEqual({ 'Retry-After': '1' });
    expect(reply.body).toMatchObject({ error: { code: 'IDEMPOTENCY_IN_PROGRESS' } });
    expect(run).not.toHaveBeenCalled();
    expect(committed).toEqual([]);
    // 처리 중 응답은 멱등 행으로 저장하지 않는다(감사 로그만).
    expect(separate.map((write) => write.table)).toEqual(['audit']);
  });

  it('replays a stored result without running the business change', async () => {
    const stored = {
      expiresAt: new Date(Date.now() + 60_000),
      requestHash: REQUEST_HASH,
      responseBody: { data: { status: 'rejected' } },
      statusCode: 200,
    };
    const { committed, prisma, separate } = createPrisma({ stored });
    const run = jest.fn();
    const reply = await createService(prisma).execute(createContext(), {
      run,
      successStatus: 200,
    });

    expect(reply).toEqual({
      body: { data: { status: 'rejected' } },
      headers: { 'Idempotent-Replayed': 'true' },
      statusCode: 200,
    });
    expect(run).not.toHaveBeenCalled();
    expect(committed).toEqual([]);
    expect(separate).toEqual([
      { data: expect.objectContaining({ outcome: 'replayed' }), table: 'audit' },
    ]);
  });

  it('answers 422 IDEMPOTENCY_MISMATCH when the same key comes with another request', async () => {
    const stored = {
      expiresAt: new Date(Date.now() + 60_000),
      requestHash: 'b'.repeat(64),
      responseBody: {},
      statusCode: 200,
    };
    const { prisma, separate } = createPrisma({ stored });
    const reply = await createService(prisma).execute(createContext(), {
      run: jest.fn(),
      successStatus: 200,
    });

    expect(reply.statusCode).toBe(422);
    expect(reply.body).toMatchObject({ error: { code: 'IDEMPOTENCY_MISMATCH' } });
    expect(separate.map((write) => write.table)).toEqual(['audit']);
  });

  it('treats an expired record as new and replaces it', async () => {
    const stored = {
      expiresAt: new Date(Date.now() - 1),
      requestHash: 'b'.repeat(64),
      responseBody: {},
      statusCode: 200,
    };
    const { prisma, tx } = createPrisma({ stored });
    const run = jest.fn(() => Promise.resolve({ data: { ok: true } }));
    const reply = await createService(prisma).execute(createContext(), {
      run,
      successStatus: 200,
    });

    expect(reply.statusCode).toBe(200);
    expect(run).toHaveBeenCalled();
    expect(tx.dandelionIdempotencyRecord.delete).toHaveBeenCalled();
  });

  it('rolls everything back and stores only the result row for a business rule failure (D-13 A)', async () => {
    const { committed, prisma, separate } = createPrisma();
    const reply = await createService(prisma).execute(createContext(), {
      run: () => Promise.reject(new DandelionError('STATE_CHANGED', { currentStatus: 'rejected' })),
      successStatus: 200,
    });

    expect(reply.statusCode).toBe(409);
    expect(committed).toEqual([]);
    expect(separate.map((write) => write.table)).toEqual(['idempotency', 'audit']);
    expect(separate[0]!.data).toMatchObject({
      responseBody: {
        error: { code: 'STATE_CHANGED', details: { currentStatus: 'rejected' } },
      },
      statusCode: 409,
    });
    expect(separate[1]!.data).toMatchObject({ errorCode: 'STATE_CHANGED', outcome: 'rejected' });
    expect(prisma.dandelionIdempotencyRecord.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });

  it('maps a service ConflictException to a stored 409 STATE_CHANGED', async () => {
    const { prisma, separate } = createPrisma();
    const reply = await createService(prisma).execute(createContext(), {
      run: () => Promise.reject(new ConflictException('Reservation changed while finishing')),
      successStatus: 200,
    });

    expect(reply.body).toMatchObject({ error: { code: 'STATE_CHANGED' } });
    expect(separate[0]!.table).toBe('idempotency');
  });

  it('does not store an unexpected failure so the same key can be retried', async () => {
    const { committed, prisma, separate } = createPrisma();
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const reply = await createService(prisma).execute(createContext(), {
      run: () => Promise.reject(new Error('boom')),
      successStatus: 200,
    });
    write.mockRestore();

    expect(reply.statusCode).toBe(500);
    expect(JSON.stringify(reply.body)).not.toContain('boom');
    expect(committed).toEqual([]);
    expect(separate.map((entry) => entry.table)).toEqual(['audit']);
    expect(separate[0]!.data).toMatchObject({ outcome: 'failed', statusCode: 500 });
  });

  it('leaves neither the business change nor the success rows when writing the record fails', async () => {
    const { committed, prisma, separate, tx } = createPrisma();
    const businessWrite = jest.fn();
    tx.dandelionAuditLog.create.mockImplementationOnce(() =>
      Promise.reject(new Error('commit failed')),
    );
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const reply = await createService(prisma).execute(createContext(), {
      run: () => {
        businessWrite();
        return Promise.resolve({ data: { ok: true } });
      },
      successStatus: 200,
    });
    write.mockRestore();

    expect(businessWrite).toHaveBeenCalled();
    expect(reply.statusCode).toBe(500);
    expect(committed).toEqual([]);
    // 롤백된 성공 감사 로그 대신 실패 감사 로그를 따로 쓴다.
    expect(separate).toEqual([
      { data: expect.objectContaining({ outcome: 'failed' }), table: 'audit' },
    ]);
  });

  it('refuses a response larger than 256 KiB', async () => {
    const { committed, prisma } = createPrisma();
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const reply = await createService(prisma).execute(createContext(), {
      run: () => Promise.resolve({ data: { big: 'x'.repeat(300 * 1024) } }),
      successStatus: 200,
    });
    write.mockRestore();

    expect(reply.statusCode).toBe(500);
    expect(committed).toEqual([]);
  });

  it('records the created row as the target', async () => {
    const { committed, prisma } = createPrisma();
    const ctx = { ...createContext(), targetId: null };
    await createService(prisma).execute(ctx, {
      run: () => Promise.resolve({ data: {}, targetId: '33333333-3333-4333-8333-333333333333' }),
      successStatus: 201,
    });

    expect(committed[0]!.data).toMatchObject({
      targetId: '33333333-3333-4333-8333-333333333333',
    });
  });

  it('uses the action chosen by the endpoint', async () => {
    const { committed, prisma } = createPrisma();
    await createService(prisma).execute(createContext(), {
      action: 'inquiry.reject',
      run: () => Promise.resolve({ data: {} }),
      successStatus: 200,
    });

    expect(committed[1]!.data).toMatchObject({ action: 'inquiry.reject' });
  });
});

describe('DandelionIdempotencyService cleanup (ADR-0020 4-5)', () => {
  it('cleans up at most once a day', async () => {
    const { prisma } = createPrisma();
    const service = createService(prisma);
    const now = Date.now();

    await service.scheduleCleanup(now);
    expect(service.scheduleCleanup(now + 60_000)).toBeNull();
    await service.scheduleCleanup(now + 24 * 60 * 60 * 1000);

    // 멱등 행·감사 로그 정리 두 번씩
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(4);
  });
});
