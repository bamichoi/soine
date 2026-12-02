import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminAccountsService, buildAccountWhere, toAccount } from './admin-accounts.service';
import {
  CreateAccountDto,
  ReplaceAccountServicesDto,
  ResetAccountPasswordDto,
  UpdateAccountPushSettingDto,
} from './dto/admin-account.dto';

const NOW = new Date('2026-11-29T03:00:00.000Z');

// DB에서 읽힌 행. 해시가 섞여 들어와도 응답에는 나가지 않아야 한다.
function accountRecord(overrides: Record<string, unknown> = {}) {
  return {
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    email: 'kim@soine.local',
    failedLoginAttempts: 3,
    id: 'account-1',
    lockedUntil: null as Date | null,
    name: '김관리',
    passwordHash: '$argon2id$secret-hash',
    services: [
      { pushEnabled: false, pushUpdatedAt: null, pushUpdatedBy: null, service: 'goodplace' },
      { pushEnabled: true, pushUpdatedAt: null, pushUpdatedBy: null, service: 'choidolsang' },
    ],
    _count: { pushSubscriptions: 2 },
    ...overrides,
  };
}

function createService() {
  const admin = {
    count: jest.fn(() => 'count'),
    create: jest.fn((): Promise<unknown> => Promise.resolve(accountRecord())),
    deleteMany: jest.fn(() => 'admin.deleteMany'),
    findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
    findMany: jest.fn(() => 'findMany'),
    findUnique: jest.fn((): Promise<unknown> => Promise.resolve(accountRecord())),
    update: jest.fn((): Promise<unknown> => Promise.resolve(accountRecord())),
  };
  const adminServiceAccess = {
    createMany: jest.fn(() => 'access.createMany'),
    deleteMany: jest.fn(() => 'access.deleteMany'),
    updateMany: jest.fn((): Promise<{ count: number }> => Promise.resolve({ count: 1 })),
  };
  const executeRaw = jest.fn(() => 'executeRaw');
  const transaction = jest.fn((operations: unknown[]) =>
    Promise.resolve(
      operations[0] === 'count' ? [1, [accountRecord()]] : operations.map(() => undefined),
    ),
  );
  const prisma = {
    $executeRaw: executeRaw,
    $transaction: transaction,
    admin,
    adminServiceAccess,
  } as unknown as PrismaService;

  return {
    admin,
    adminServiceAccess,
    executeRaw,
    service: new AdminAccountsService(prisma),
    transaction,
  };
}

/** $executeRaw 태그 템플릿 호출의 SQL과 값 */
function rawCall(executeRaw: jest.Mock, index = 0) {
  const [strings, ...values] = executeRaw.mock.calls[index] as [TemplateStringsArray, ...unknown[]];
  return { sql: strings.join('?'), values };
}

const pipe = new ValidationPipe({ forbidNonWhitelisted: true, transform: true, whitelist: true });

function validate(metatype: new () => object, body: Record<string, unknown>) {
  return pipe.transform(body, { metatype, type: 'body' });
}

describe('toAccount', () => {
  it('never includes the password hash or failure count', () => {
    const account = toAccount(accountRecord(), NOW);

    expect(account).toEqual({
      createdAt: '2026-11-01T00:00:00.000Z',
      email: 'kim@soine.local',
      id: 'account-1',
      locked: false,
      name: '김관리',
      pushDeviceCount: 2,
      pushServices: ['choidolsang'],
      pushUpdatedAt: null,
      pushUpdatedBy: null,
      services: ['choidolsang', 'goodplace'],
    });
    expect(JSON.stringify(account)).not.toContain('argon2');
  });

  it('shows who changed the push settings last, across services', () => {
    const lee = { id: 'account-2', name: '이관리' };
    const park = { id: 'account-3', name: '박관리' };
    const account = toAccount(
      accountRecord({
        services: [
          {
            pushEnabled: true,
            pushUpdatedAt: new Date('2026-11-20T00:00:00.000Z'),
            pushUpdatedBy: lee,
            service: 'choidolsang',
          },
          {
            pushEnabled: false,
            pushUpdatedAt: new Date('2026-11-25T00:00:00.000Z'),
            pushUpdatedBy: park,
            service: 'goodplace',
          },
        ],
      }),
      NOW,
    );

    expect(account.pushUpdatedAt).toBe('2026-11-25T00:00:00.000Z');
    expect(account.pushUpdatedBy).toEqual(park);
    expect(account.pushServices).toEqual(['choidolsang']);
  });

  it('is locked only while lockedUntil is in the future', () => {
    expect(toAccount(accountRecord({ lockedUntil: new Date(NOW.getTime() + 1) }), NOW).locked).toBe(
      true,
    );
    expect(toAccount(accountRecord({ lockedUntil: new Date(NOW.getTime() - 1) }), NOW).locked).toBe(
      false,
    );
  });
});

describe('buildAccountWhere', () => {
  it('searches name and email, or only the chosen field', () => {
    expect(buildAccountWhere('kim')).toEqual({
      // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
      OR: [
        { email: { contains: 'kim', mode: 'insensitive' } },
        { name: { contains: 'kim', mode: 'insensitive' } },
      ],
    });
    expect(buildAccountWhere('kim', 'email')).toEqual({
      email: { contains: 'kim', mode: 'insensitive' },
    });
    expect(buildAccountWhere('')).toEqual({});
  });
});

describe('account DTOs', () => {
  const valid = {
    email: ' New@Soine.Local ',
    name: ' 새 관리자 ',
    password: 'temporary-pass-1',
    services: ['goodplace'],
  };

  it('lowercases the email and trims the name', async () => {
    await expect(validate(CreateAccountDto, valid)).resolves.toMatchObject({
      email: 'new@soine.local',
      name: '새 관리자',
    });
  });

  it('rejects an account without any service with 400', async () => {
    await expect(validate(CreateAccountDto, { ...valid, services: [] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      validate(ReplaceAccountServicesDto, { currentService: 'goodplace', services: [] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unknown or repeated services with 400', async () => {
    await expect(
      validate(CreateAccountDto, { ...valid, services: ['kkiru'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate(CreateAccountDto, { ...valid, services: ['goodplace', 'goodplace'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires a password of at least 12 characters', async () => {
    await expect(
      validate(CreateAccountDto, { ...valid, password: 'short-pass1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate(ResetAccountPasswordDto, { password: 'a'.repeat(11) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(validate(ResetAccountPasswordDto, { password: 'a'.repeat(12) })).resolves.toEqual({
      password: 'a'.repeat(12),
    });
  });
});

describe('AdminAccountsService', () => {
  it('lists accounts without reading the password hash', async () => {
    const { admin, service } = createService();

    const result = await service.list({ order: 'asc', sort: 'name' }, NOW);

    const findManyArgs = admin.findMany.mock.calls[0] as unknown as [
      { select: object; orderBy: unknown },
    ];
    expect(findManyArgs[0].select).not.toHaveProperty('passwordHash');
    expect(findManyArgs[0].orderBy).toEqual([
      { name: 'asc' },
      { createdAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(result.items[0]).not.toHaveProperty('passwordHash');
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
  });

  it('returns 404 for a missing account', async () => {
    const { admin, service } = createService();
    admin.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('create', () => {
    const input = {
      email: 'new@soine.local',
      name: '새 관리자',
      password: 'temporary-pass-1',
      services: ['goodplace', 'choidolsang'] as ('choidolsang' | 'goodplace')[],
    };

    it('hashes the password with argon2id and creates the account with its services', async () => {
      const { admin, service } = createService();

      const account = await service.create(input);

      const [{ data }] = admin.create.mock.calls[0] as unknown as [
        { data: { email: string; passwordHash: string; services: unknown } },
      ];
      expect(data.email).toBe('new@soine.local');
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      await expect(argon2.verify(data.passwordHash, input.password)).resolves.toBe(true);
      expect(data.services).toEqual({
        create: [{ service: 'choidolsang' }, { service: 'goodplace' }],
      });
      expect(account).not.toHaveProperty('passwordHash');
    });

    it('rejects an email that already exists (case-insensitive) with 409', async () => {
      const { admin, service } = createService();
      admin.findFirst.mockResolvedValue({ id: 'other' });

      await expect(service.create(input)).rejects.toBeInstanceOf(ConflictException);
      expect(admin.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: { equals: 'new@soine.local', mode: 'insensitive' } },
        }),
      );
      expect(admin.create).not.toHaveBeenCalled();
    });

    it('turns a unique violation from a concurrent create into 409', async () => {
      const { admin, service } = createService();
      admin.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          clientVersion: 'test',
          code: 'P2002',
          meta: { target: ['email'] },
        }),
      );

      await expect(service.create(input)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('replaceServices', () => {
    it('replaces the services in one transaction', async () => {
      const { adminServiceAccess, service, transaction } = createService();

      await service.replaceServices('account-1', ['goodplace'], 'me', 'choidolsang');

      expect(adminServiceAccess.deleteMany).toHaveBeenCalledWith({
        where: { adminId: 'account-1', service: { notIn: ['goodplace'] } },
      });
      expect(adminServiceAccess.createMany).toHaveBeenCalledWith({
        data: [{ adminId: 'account-1', service: 'goodplace' }],
        skipDuplicates: true,
      });
      expect(transaction).toHaveBeenCalledWith(['access.deleteMany', 'access.createMany']);
    });

    it('does not let an admin remove their own access to the current service (409)', async () => {
      const { service, transaction } = createService();

      await expect(
        service.replaceServices('me', ['goodplace'], 'me', 'choidolsang'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('lets an admin remove their own access to another service', async () => {
      const { service, transaction } = createService();

      await service.replaceServices('me', ['choidolsang'], 'me', 'choidolsang');
      expect(transaction).toHaveBeenCalled();
    });

    it('returns 404 for a missing account', async () => {
      const { admin, service } = createService();
      admin.findUnique.mockResolvedValue(null);

      await expect(
        service.replaceServices('missing', ['goodplace'], 'me', 'goodplace'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('keeps the push setting of services that stay (only adds new rows)', async () => {
      const { adminServiceAccess, service } = createService();

      await service.replaceServices('account-1', ['choidolsang', 'goodplace'], 'me', 'goodplace');

      // 남는 서비스 행은 지우지도 고치지도 않는다: pushEnabled가 그대로다. 새 행은 기본값(켬)으로 생긴다.
      expect(adminServiceAccess.deleteMany).toHaveBeenCalledWith({
        where: { adminId: 'account-1', service: { notIn: ['choidolsang', 'goodplace'] } },
      });
      expect(adminServiceAccess.createMany).toHaveBeenCalledWith({
        data: [
          { adminId: 'account-1', service: 'choidolsang' },
          { adminId: 'account-1', service: 'goodplace' },
        ],
        skipDuplicates: true,
      });
      expect(adminServiceAccess.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('setPushEnabled', () => {
    const at = new Date('2026-11-29T04:00:00.000Z');

    it("lets an admin turn off another admin's push for a service and records who did it", async () => {
      const { adminServiceAccess, service } = createService();

      const account = await service.setPushEnabled('account-1', 'goodplace', false, 'me', at);

      expect(adminServiceAccess.updateMany).toHaveBeenCalledWith({
        data: { pushEnabled: false, pushUpdatedAt: at, pushUpdatedById: 'me' },
        where: { adminId: 'account-1', service: 'goodplace' },
      });
      expect(account.id).toBe('account-1');
    });

    it('lets an admin change their own push setting with the same API', async () => {
      const { adminServiceAccess, service } = createService();

      await service.setPushEnabled('me', 'choidolsang', true, 'me', at);

      expect(adminServiceAccess.updateMany).toHaveBeenCalledWith({
        data: { pushEnabled: true, pushUpdatedAt: at, pushUpdatedById: 'me' },
        where: { adminId: 'me', service: 'choidolsang' },
      });
    });

    it('rejects a service the account has no access to with 400', async () => {
      const { adminServiceAccess, service } = createService();
      adminServiceAccess.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.setPushEnabled('account-1', 'goodplace', true, 'me', at),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns 404 for a missing account', async () => {
      const { admin, adminServiceAccess, service } = createService();
      admin.findUnique.mockResolvedValue(null);

      await expect(
        service.setPushEnabled('missing', 'goodplace', true, 'me', at),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(adminServiceAccess.updateMany).not.toHaveBeenCalled();
    });

    it('accepts only a boolean enabled value', async () => {
      await expect(validate(UpdateAccountPushSettingDto, { enabled: false })).resolves.toEqual({
        enabled: false,
      });
      await expect(
        validate(UpdateAccountPushSettingDto, { enabled: 'yes' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(validate(UpdateAccountPushSettingDto, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('resetPassword', () => {
    it('sets a new argon2id hash, unlocks the account and deletes all its sessions', async () => {
      const { admin, executeRaw, service, transaction } = createService();

      await service.resetPassword('account-1', 'temporary-pass-2', 'me');

      const [{ data }] = admin.update.mock.calls[0] as unknown as [
        { data: { passwordHash: string; failedLoginAttempts: number; lockedUntil: null } },
      ];
      expect(data.failedLoginAttempts).toBe(0);
      expect(data.lockedUntil).toBeNull();
      await expect(argon2.verify(data.passwordHash, 'temporary-pass-2')).resolves.toBe(true);

      const raw = rawCall(executeRaw);
      expect(raw.sql).toContain('DELETE FROM "admin"."admin_sessions"');
      expect(raw.sql).toContain(`"sess"->>'adminId'`);
      expect(raw.values).toEqual(['account-1', '']);
      expect(transaction).toHaveBeenCalledTimes(1);
    });

    it('does not reset your own password this way (409)', async () => {
      const { admin, service } = createService();

      await expect(service.resetPassword('me', 'temporary-pass-2', 'me')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(admin.update).not.toHaveBeenCalled();
    });
  });

  it('unlocks an account', async () => {
    const { admin, service } = createService();

    const account = await service.unlock('account-1');

    expect(admin.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { failedLoginAttempts: 0, lockedUntil: null },
        where: { id: 'account-1' },
      }),
    );
    expect(account.locked).toBe(false);
  });

  it('returns 404 when unlocking a missing account', async () => {
    const { admin, service } = createService();
    admin.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Not found', {
        clientVersion: 'test',
        code: 'P2025',
      }),
    );

    await expect(service.unlock('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('remove', () => {
    it('deletes the account and all its sessions together', async () => {
      const { admin, executeRaw, service, transaction } = createService();

      await service.remove('account-1', 'me');

      expect(admin.deleteMany).toHaveBeenCalledWith({ where: { id: 'account-1' } });
      expect(rawCall(executeRaw).values).toEqual(['account-1', '']);
      expect(transaction).toHaveBeenCalledWith(['admin.deleteMany', 'executeRaw']);
    });

    it('does not let an admin delete themselves (409)', async () => {
      const { admin, service } = createService();

      await expect(service.remove('me', 'me')).rejects.toBeInstanceOf(ConflictException);
      expect(admin.deleteMany).not.toHaveBeenCalled();
    });

    it('returns 404 for a missing account', async () => {
      const { admin, service } = createService();
      admin.findUnique.mockResolvedValue(null);

      await expect(service.remove('missing', 'me')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
