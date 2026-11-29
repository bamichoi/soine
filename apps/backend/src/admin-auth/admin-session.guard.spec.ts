import { type ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { AdminAuthService } from './admin-auth.service';
import { AdminSessionGuard } from './admin-session.guard';

function createContext(session: { adminId?: string } | undefined): ExecutionContext {
  return {
    getClass: () => class {},
    getHandler: () => () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ session }) }),
  } as unknown as ExecutionContext;
}

describe('AdminSessionGuard', () => {
  let checkServiceAccess: jest.Mock;
  let guard: AdminSessionGuard;

  beforeEach(() => {
    checkServiceAccess = jest.fn();
    const reflector = { getAllAndOverride: jest.fn(() => 'goodplace') } as unknown as Reflector;
    guard = new AdminSessionGuard(reflector, {
      checkServiceAccess,
    } as unknown as AdminAuthService);
  });

  it('rejects a request without a session with 401', async () => {
    await expect(guard.canActivate(createContext(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(checkServiceAccess).not.toHaveBeenCalled();
  });

  it('rejects a session without an admin with 401', async () => {
    await expect(guard.canActivate(createContext({}))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(checkServiceAccess).not.toHaveBeenCalled();
  });

  it('rejects an admin that no longer exists with 401', async () => {
    checkServiceAccess.mockResolvedValue('no-admin');

    await expect(guard.canActivate(createContext({ adminId: 'admin-1' }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(checkServiceAccess).toHaveBeenCalledWith('admin-1', 'goodplace');
  });

  it('rejects an admin without access to the service with 403', async () => {
    checkServiceAccess.mockResolvedValue('no-access');

    await expect(guard.canActivate(createContext({ adminId: 'admin-1' }))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows an admin with access to the service', async () => {
    checkServiceAccess.mockResolvedValue('allowed');

    await expect(guard.canActivate(createContext({ adminId: 'admin-1' }))).resolves.toBe(true);
  });

  it('fails loudly when the controller has no RequireAdminService', async () => {
    const reflector = { getAllAndOverride: jest.fn(() => undefined) } as unknown as Reflector;
    const unconfigured = new AdminSessionGuard(reflector, {
      checkServiceAccess,
    } as unknown as AdminAuthService);

    await expect(unconfigured.canActivate(createContext({ adminId: 'admin-1' }))).rejects.toThrow(
      'requires @RequireAdminService',
    );
    expect(checkServiceAccess).not.toHaveBeenCalled();
  });

  describe('any service (shared APIs such as the account menu)', () => {
    let anyGuard: AdminSessionGuard;

    beforeEach(() => {
      const reflector = { getAllAndOverride: jest.fn(() => 'any') } as unknown as Reflector;
      anyGuard = new AdminSessionGuard(reflector, {
        checkServiceAccess,
      } as unknown as AdminAuthService);
    });

    it('rejects a request without a login with 401', async () => {
      await expect(anyGuard.canActivate(createContext({}))).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(checkServiceAccess).not.toHaveBeenCalled();
    });

    it('rejects a deleted admin with 401', async () => {
      checkServiceAccess.mockResolvedValue('no-admin');

      await expect(
        anyGuard.canActivate(createContext({ adminId: 'admin-1' })),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(checkServiceAccess).toHaveBeenCalledWith('admin-1', 'any');
    });

    it('allows an admin with access to any service', async () => {
      checkServiceAccess.mockResolvedValue('allowed');

      await expect(anyGuard.canActivate(createContext({ adminId: 'admin-1' }))).resolves.toBe(true);
    });
  });
});
