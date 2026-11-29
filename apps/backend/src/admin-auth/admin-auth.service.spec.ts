import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import argon2 from 'argon2';
import type { PrismaService } from '../prisma/prisma.service';
import {
  AdminAuthService,
  LOGIN_LOCK_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
} from './admin-auth.service';

const PASSWORD = 'correct-password';

type AdminRecord = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  services: { service: string }[];
};

describe('AdminAuthService', () => {
  let passwordHash: string;
  let admin: AdminRecord;
  let adminTable: { findUnique: jest.Mock; update: jest.Mock };
  let service: AdminAuthService;
  const now = new Date('2026-11-29T00:00:00.000Z');

  beforeAll(async () => {
    passwordHash = await argon2.hash(PASSWORD);
  });

  beforeEach(() => {
    admin = {
      email: 'admin@soine.local',
      failedLoginAttempts: 0,
      id: 'admin-1',
      lockedUntil: null,
      name: '관리자',
      passwordHash,
      services: [{ service: 'choidolsang' }],
    };
    adminTable = {
      findUnique: jest.fn(() => Promise.resolve(admin)),
      update: jest.fn(() =>
        Promise.resolve({ failedLoginAttempts: admin.failedLoginAttempts + 1 }),
      ),
    };
    service = new AdminAuthService({ admin: adminTable } as unknown as PrismaService);
  });

  describe('login', () => {
    it('returns the profile with services and normalizes the email', async () => {
      await expect(
        service.login('  Admin@Soine.LOCAL ', PASSWORD, 'choidolsang', now),
      ).resolves.toEqual({
        email: 'admin@soine.local',
        id: 'admin-1',
        name: '관리자',
        services: ['choidolsang'],
      });
      expect(adminTable.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'admin@soine.local' } }),
      );
    });

    it('lists services in ADMIN_SERVICES order', async () => {
      admin.services = [{ service: 'goodplace' }, { service: 'choidolsang' }];

      await expect(service.login(admin.email, PASSWORD, 'goodplace', now)).resolves.toEqual(
        expect.objectContaining({ services: ['choidolsang', 'goodplace'] }),
      );
    });

    it('rejects an unknown email with 401', async () => {
      adminTable.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.login('nobody@soine.local', PASSWORD, 'choidolsang', now),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(adminTable.update).not.toHaveBeenCalled();
    });

    it('rejects a wrong password with 401 and counts the failure', async () => {
      await expect(service.login(admin.email, 'wrong', 'choidolsang', now)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(adminTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { failedLoginAttempts: { increment: 1 } },
          where: { id: 'admin-1' },
        }),
      );
    });

    it('rejects a wrong password with 401 even for a service the account cannot use', async () => {
      await expect(service.login(admin.email, 'wrong', 'goodplace', now)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('locks the account after too many failures', async () => {
      adminTable.update.mockResolvedValueOnce({ failedLoginAttempts: MAX_FAILED_LOGIN_ATTEMPTS });

      await expect(service.login(admin.email, 'wrong', 'choidolsang', now)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(adminTable.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: {
            failedLoginAttempts: 0,
            lockedUntil: new Date(now.getTime() + LOGIN_LOCK_DURATION_MS),
          },
          where: { id: 'admin-1' },
        }),
      );
    });

    it('rejects a locked account with 429 even with the right password', async () => {
      admin.lockedUntil = new Date(now.getTime() + 1000);

      const error = await service
        .login(admin.email, PASSWORD, 'choidolsang', now)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it('rejects a service without access with 403 after a correct password and resets failures', async () => {
      admin.failedLoginAttempts = 2;

      await expect(service.login(admin.email, PASSWORD, 'goodplace', now)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(adminTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { failedLoginAttempts: 0, lockedUntil: null },
          where: { id: 'admin-1' },
        }),
      );
    });

    it('clears an expired lock on success', async () => {
      admin.lockedUntil = new Date(now.getTime() - 1000);

      await expect(service.login(admin.email, PASSWORD, 'choidolsang', now)).resolves.toEqual(
        expect.objectContaining({ id: 'admin-1' }),
      );
      expect(adminTable.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { failedLoginAttempts: 0, lockedUntil: null } }),
      );
    });
  });

  describe('findProfile', () => {
    it('returns the services of the admin', async () => {
      admin.services = [{ service: 'goodplace' }, { service: 'choidolsang' }];

      await expect(service.findProfile('admin-1')).resolves.toEqual({
        email: 'admin@soine.local',
        id: 'admin-1',
        name: '관리자',
        services: ['choidolsang', 'goodplace'],
      });
    });

    it('returns null for a missing admin', async () => {
      adminTable.findUnique.mockResolvedValueOnce(null);

      await expect(service.findProfile('missing')).resolves.toBeNull();
    });
  });

  describe('checkServiceAccess', () => {
    it('reads the access of the requested service from the database', async () => {
      adminTable.findUnique.mockResolvedValueOnce({ services: [{ service: 'goodplace' }] });

      await expect(service.checkServiceAccess('admin-1', 'goodplace')).resolves.toBe('allowed');
      expect(adminTable.findUnique).toHaveBeenCalledWith({
        select: { services: { select: { service: true }, where: { service: 'goodplace' } } },
        where: { id: 'admin-1' },
      });
    });

    it('reports a missing access', async () => {
      adminTable.findUnique.mockResolvedValueOnce({ services: [] });

      await expect(service.checkServiceAccess('admin-1', 'goodplace')).resolves.toBe('no-access');
    });

    it('reports a missing admin', async () => {
      adminTable.findUnique.mockResolvedValueOnce(null);

      await expect(service.checkServiceAccess('missing', 'choidolsang')).resolves.toBe('no-admin');
    });
  });

  describe('checkServiceAccess with any service', () => {
    it('allows an admin with access to any service', async () => {
      adminTable.findUnique.mockResolvedValueOnce({ services: [{ service: 'goodplace' }] });

      await expect(service.checkServiceAccess('admin-1', 'any')).resolves.toBe('allowed');
      expect(adminTable.findUnique).toHaveBeenCalledWith({
        select: { services: { select: { service: true } } },
        where: { id: 'admin-1' },
      });
    });

    it('reports a missing admin', async () => {
      adminTable.findUnique.mockResolvedValueOnce(null);

      await expect(service.checkServiceAccess('missing', 'any')).resolves.toBe('no-admin');
    });
  });

  describe('changeOwnPassword', () => {
    let transaction: jest.Mock;
    let executeRaw: jest.Mock;

    beforeEach(() => {
      transaction = jest.fn(() => Promise.resolve([]));
      executeRaw = jest.fn(() => 'executeRaw');
      adminTable.update.mockReturnValue('update');
      service = new AdminAuthService({
        $executeRaw: executeRaw,
        $transaction: transaction,
        admin: adminTable,
      } as unknown as PrismaService);
    });

    it('rejects a wrong current password with 400 and changes nothing', async () => {
      await expect(
        service.changeOwnPassword('admin-1', 'wrong', 'new-password-123', 'sid-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rejects a deleted admin with 401', async () => {
      adminTable.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.changeOwnPassword('admin-1', PASSWORD, 'new-password-123', 'sid-1'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('stores a new argon2id hash and deletes the other sessions but keeps this one', async () => {
      await service.changeOwnPassword('admin-1', PASSWORD, 'new-password-123', 'sid-1');

      const [{ data }] = adminTable.update.mock.calls[0] as [{ data: { passwordHash: string } }];
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      await expect(argon2.verify(data.passwordHash, 'new-password-123')).resolves.toBe(true);

      const [strings, ...values] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('DELETE FROM "admin"."admin_sessions"');
      expect(values).toEqual(['admin-1', 'sid-1']);
      expect(transaction).toHaveBeenCalledWith(['update', 'executeRaw']);
    });
  });
});
