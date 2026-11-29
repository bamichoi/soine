import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AdminService } from '../admin-session/admin-service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import {
  AdminAuthService,
  type AdminServiceRequirement,
  ANY_ADMIN_SERVICE,
} from './admin-auth.service';

export const ADMIN_SERVICE_KEY = 'adminService';

/// 컨트롤러가 어느 서비스 권한을 가진 관리자만 허용하는지 지정한다. AdminSessionGuard와 함께 쓴다.
export const RequireAdminService = (service: AdminService) =>
  SetMetadata(ADMIN_SERVICE_KEY, service);

/// 서비스 공통 API(계정 메뉴, 내 비밀번호)용. 로그인했고 어느 서비스든 권한이 하나 있으면 통과한다 (ADR-0015).
/// admin/<service>/ 아래 컨트롤러에는 쓰지 않는다(controller-guards.spec.ts가 확인한다).
export const RequireAnyAdminService = () => SetMetadata(ADMIN_SERVICE_KEY, ANY_ADMIN_SERVICE);

// 로그인했고 그 서비스 권한이 있는 관리자만 통과시킨다 (ADR-0014 결정 4).
// 세션은 모든 서비스가 함께 쓰므로 이 가드가 유일한 서비스 경계다.
// admin/<service>/ 아래 컨트롤러는 모두 이 가드와 경로에 맞는 RequireAdminService를 달아야 한다
// (controller-guards.spec.ts가 확인한다).
@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly adminAuthService: AdminAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const service = this.reflector.getAllAndOverride<AdminServiceRequirement | undefined>(
      ADMIN_SERVICE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!service) {
      throw new Error(
        'AdminSessionGuard requires @RequireAdminService() or @RequireAnyAdminService()',
      );
    }

    const request = context.switchToHttp().getRequest<Request>();
    const adminId = request.session?.adminId;

    if (!adminId) {
      throw new UnauthorizedException('Login required');
    }

    // 권한을 세션에 복사해 두지 않고 요청마다 DB에서 확인한다(권한 변경이 바로 반영되게).
    const access = await this.adminAuthService.checkServiceAccess(adminId, service);

    if (access === 'no-admin') {
      throw new UnauthorizedException('Login required');
    }

    if (access === 'no-access') {
      throw new ForbiddenException('No access to this service');
    }

    return true;
  }
}
