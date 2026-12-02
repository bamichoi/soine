import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AdminAccountsController, parseServiceParam } from './admin-accounts.controller';
import type { AdminAccountsService } from './admin-accounts.service';
import {
  CreateAccountDto,
  ReplaceAccountServicesDto,
  ResetAccountPasswordDto,
  UpdateAccountDto,
  UpdateAccountPushSettingDto,
} from './dto/admin-account.dto';

function requestOf(adminId?: string): Request {
  return { session: { adminId }, sessionID: 'current-session' } as unknown as Request;
}

describe('AdminAccountsController', () => {
  let service: Record<string, jest.Mock>;
  let controller: AdminAccountsController;

  beforeEach(() => {
    service = {
      remove: jest.fn(() => Promise.resolve()),
      replaceServices: jest.fn(() => Promise.resolve({})),
      resetPassword: jest.fn(() => Promise.resolve()),
      setPushEnabled: jest.fn(() => Promise.resolve({})),
    };
    controller = new AdminAccountsController(service as unknown as AdminAccountsService);
  });

  it('passes the logged-in admin and the current service when replacing services', async () => {
    await controller.replaceServices(
      'account-1',
      { currentService: 'goodplace', services: ['goodplace'] },
      requestOf('me'),
    );

    expect(service.replaceServices).toHaveBeenCalledWith(
      'account-1',
      ['goodplace'],
      'me',
      'goodplace',
    );
  });

  it('passes the logged-in admin when deleting and resetting a password', async () => {
    await controller.remove('account-1', requestOf('me'));
    await controller.resetPassword('account-1', { password: 'temporary-pass-1' }, requestOf('me'));

    expect(service.remove).toHaveBeenCalledWith('account-1', 'me');
    expect(service.resetPassword).toHaveBeenCalledWith('account-1', 'temporary-pass-1', 'me');
  });

  it('passes the logged-in admin as the one who changed a push setting', async () => {
    await controller.updatePushSetting(
      'account-1',
      'goodplace',
      { enabled: false },
      requestOf('me'),
    );

    expect(service.setPushEnabled).toHaveBeenCalledWith('account-1', 'goodplace', false, 'me');
  });

  it('accepts only known services in the push-settings path (404 otherwise)', () => {
    expect(parseServiceParam('choidolsang')).toBe('choidolsang');
    expect(() => parseServiceParam('kkiru')).toThrow(NotFoundException);
  });

  it('rejects a push setting change without a logged-in admin with 401', () => {
    expect(() =>
      controller.updatePushSetting('account-1', 'goodplace', { enabled: true }, requestOf()),
    ).toThrow(UnauthorizedException);
    expect(service.setPushEnabled).not.toHaveBeenCalled();
  });

  it('rejects a request without a logged-in admin with 401', () => {
    expect(() => controller.remove('account-1', requestOf())).toThrow(UnauthorizedException);
    expect(service.remove).not.toHaveBeenCalled();
  });

  // DTO를 type import로 바꾸면 ValidationPipe가 검증을 건너뛴다. 실제 클래스가 메타데이터에 있는지 확인한다.
  it.each([
    ['create', 0, CreateAccountDto],
    ['update', 1, UpdateAccountDto],
    ['replaceServices', 1, ReplaceAccountServicesDto],
    ['resetPassword', 1, ResetAccountPasswordDto],
    ['updatePushSetting', 2, UpdateAccountPushSettingDto],
  ])('%s validates its body with the runtime DTO class', (method, index, dto) => {
    const types: unknown[] = Reflect.getMetadata(
      'design:paramtypes',
      AdminAccountsController.prototype,
      method as string,
    );
    expect(types[index as number]).toBe(dto);
  });
});
