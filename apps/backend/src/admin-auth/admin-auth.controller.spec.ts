import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ADMIN_SESSION_COOKIE_NAME } from '../admin-session/admin-session';
import { AdminAuthController } from './admin-auth.controller';
import type { AdminAuthService, AdminProfile } from './admin-auth.service';
import type { AdminLoginDto } from './dto/admin-login.dto';

type FakeSession = {
  adminId?: string;
  regenerate: jest.Mock;
  save: jest.Mock;
  destroy: jest.Mock;
};

function createSession(adminId?: string): FakeSession {
  const session: FakeSession = {
    adminId,
    destroy: jest.fn((callback: (error?: unknown) => void) => callback()),
    // express-session의 regenerate는 새 빈 세션으로 바꾼다.
    regenerate: jest.fn((callback: (error?: unknown) => void) => {
      session.adminId = undefined;
      callback();
    }),
    save: jest.fn((callback: (error?: unknown) => void) => callback()),
  };

  return session;
}

const PROFILE: AdminProfile = {
  email: 'admin@soine.local',
  id: 'admin-1',
  name: '관리자',
  services: ['choidolsang', 'goodplace'],
};

const BODY: AdminLoginDto = {
  email: 'admin@soine.local',
  password: 'correct-password',
  service: 'goodplace',
};

describe('AdminAuthController', () => {
  let login: jest.Mock;
  let findProfile: jest.Mock;
  let changeOwnPassword: jest.Mock;
  let controller: AdminAuthController;

  beforeEach(() => {
    login = jest.fn();
    findProfile = jest.fn();
    changeOwnPassword = jest.fn(() => Promise.resolve());
    controller = new AdminAuthController({
      changeOwnPassword,
      findProfile,
      login,
    } as unknown as AdminAuthService);
  });

  describe('login', () => {
    it('passes the chosen service and creates a new session on success', async () => {
      login.mockResolvedValue(PROFILE);
      const session = createSession('previous-admin');

      await expect(controller.login(BODY, { session } as unknown as Request)).resolves.toEqual(
        PROFILE,
      );
      expect(login).toHaveBeenCalledWith('admin@soine.local', 'correct-password', 'goodplace');
      expect(session.regenerate).toHaveBeenCalled();
      expect(session.adminId).toBe('admin-1');
      expect(session.save).toHaveBeenCalled();
    });

    it.each([
      ['401 wrong password', new UnauthorizedException()],
      ['429 locked', new HttpException('locked', HttpStatus.TOO_MANY_REQUESTS)],
      ['403 no access to the chosen service', new ForbiddenException()],
    ])('does not create a session on %s', async (_label, error) => {
      login.mockRejectedValue(error);
      const session = createSession();

      await expect(controller.login(BODY, { session } as unknown as Request)).rejects.toBe(error);
      expect(session.regenerate).not.toHaveBeenCalled();
      expect(session.save).not.toHaveBeenCalled();
      expect(session.adminId).toBeUndefined();
    });
  });

  describe('me', () => {
    it('returns the profile with services', async () => {
      findProfile.mockResolvedValue(PROFILE);

      await expect(
        controller.me({ session: createSession('admin-1') } as unknown as Request),
      ).resolves.toEqual(PROFILE);
      expect(findProfile).toHaveBeenCalledWith('admin-1');
    });

    it('rejects a request without a logged-in admin with 401', async () => {
      await expect(
        controller.me({ session: createSession() } as unknown as Request),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(findProfile).not.toHaveBeenCalled();
    });

    it('destroys the session and rejects with 401 when the admin no longer exists', async () => {
      findProfile.mockResolvedValue(null);
      const session = createSession('admin-1');

      await expect(controller.me({ session } as unknown as Request)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(session.destroy).toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('destroys the shared session and clears the single admin cookie', async () => {
      const session = createSession('admin-1');
      const clearCookie = jest.fn();

      await controller.logout(
        { session } as unknown as Request,
        { clearCookie } as unknown as Response,
      );
      expect(session.destroy).toHaveBeenCalled();
      expect(clearCookie).toHaveBeenCalledWith(ADMIN_SESSION_COOKIE_NAME, { path: '/' });
      expect(ADMIN_SESSION_COOKIE_NAME).toBe('soine.admin.sid');
    });
  });

  describe('changePassword', () => {
    const body = { currentPassword: 'correct-password', newPassword: 'new-password-123' };

    it('changes the password of the logged-in admin and keeps the current session', async () => {
      const session = createSession('admin-1');

      await controller.changePassword(body, {
        session,
        sessionID: 'sid-1',
      } as unknown as Request);
      expect(changeOwnPassword).toHaveBeenCalledWith(
        'admin-1',
        'correct-password',
        'new-password-123',
        'sid-1',
      );
      expect(session.destroy).not.toHaveBeenCalled();
    });

    it('rejects a request without a logged-in admin with 401', async () => {
      await expect(
        controller.changePassword(body, { session: createSession() } as unknown as Request),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(changeOwnPassword).not.toHaveBeenCalled();
    });
  });
});
