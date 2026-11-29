import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import argon2 from 'argon2';
import { type AdminService, sortAdminServices } from '../admin-session/admin-service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../prisma/prisma.service';
import { deleteAdminSessions, hashAdminPassword, verifyAdminPassword } from './admin-password';

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_DURATION_MS = 1000 * 60 * 15;

export type AdminProfile = {
  id: string;
  email: string;
  name: string;
  /** 쓸 수 있는 서비스. ADMIN_SERVICES 순서. */
  services: AdminService[];
};

/** 가드가 요청마다 확인하는 결과. 계정 없음은 401, 권한 없음은 403으로 바뀐다. */
export type AdminServiceAccessCheck = 'allowed' | 'no-admin' | 'no-access';

/** 서비스 하나가 아니라 '권한이 하나라도 있으면' 통과시키는 공통 API(계정 메뉴 등)용 값 */
export const ANY_ADMIN_SERVICE = 'any' as const;
export type AdminServiceRequirement = AdminService | typeof ANY_ADMIN_SERVICE;

const ADMIN_PROFILE_SELECT = {
  email: true,
  id: true,
  name: true,
  services: { select: { service: true } },
} as const;

type AdminProfileRecord = {
  id: string;
  email: string;
  name: string;
  services: { service: string }[];
};

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// 관리자 계정은 공통 admin 스키마에 하나로 있고, 계정마다 쓸 수 있는 서비스(admin_service_access)가 있다.
// ADR-0014. 비밀번호 해시·로그인 잠금·세션 고정 방지는 ADR-0003 그대로다.
@Injectable()
export class AdminAuthService {
  // 없는 이메일도 해시 검증 시간을 맞춰 계정 존재 여부가 응답 시간으로 드러나지 않게 한다.
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * 고른 서비스로 로그인한다. 성공하면 프로필을 돌려주고, 세션은 호출한 쪽(컨트롤러)이 만든다.
   * - 계정 없음·비밀번호 틀림: 401 (틀리면 실패 횟수를 센다)
   * - 로그인 잠금 중: 429
   * - 비밀번호는 맞지만 고른 서비스 권한이 없음: 403 (실패 횟수는 0으로 되돌린다)
   */
  async login(
    email: string,
    password: string,
    service: AdminService,
    now = new Date(),
  ): Promise<AdminProfile> {
    const admin = await this.prisma.admin.findUnique({
      select: {
        ...ADMIN_PROFILE_SELECT,
        failedLoginAttempts: true,
        lockedUntil: true,
        passwordHash: true,
      },
      where: { email: normalizeEmail(email) },
    });

    if (!admin) {
      await argon2.verify(await this.getDummyHash(), password).catch(() => false);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    // 잠금 중에는 비밀번호를 검증하지 않는다. 검증하면 잠금 중에도 401/429 차이로 비밀번호를 맞혀 볼 수 있다.
    if (admin.lockedUntil && admin.lockedUntil > now) {
      throw new HttpException('Too many failed login attempts', HttpStatus.TOO_MANY_REQUESTS);
    }

    const isPasswordValid = await argon2.verify(admin.passwordHash, password).catch(() => false);

    if (!isPasswordValid) {
      await this.recordFailedLogin(admin.id, now);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    // 비밀번호가 맞았으므로 무차별 대입 시도로 세지 않는다(권한이 없어 403이어도 되돌린다).
    if (admin.failedLoginAttempts > 0 || admin.lockedUntil) {
      await this.prisma.admin.update({
        data: { failedLoginAttempts: 0, lockedUntil: null },
        where: { id: admin.id },
      });
    }

    const profile = toProfile(admin);

    // 권한 확인은 비밀번호 확인 뒤에 한다. 비밀번호를 모르면 권한 여부가 드러나지 않는다.
    if (!profile.services.includes(service)) {
      throw new ForbiddenException('No access to this service');
    }

    return profile;
  }

  async findProfile(adminId: string): Promise<AdminProfile | null> {
    const admin = await this.prisma.admin.findUnique({
      select: ADMIN_PROFILE_SELECT,
      where: { id: adminId },
    });

    return admin ? toProfile(admin) : null;
  }

  /**
   * 요청마다 DB에서 계정과 그 서비스 권한을 다시 확인한다(권한을 빼면 다음 요청부터 막힌다).
   * ANY_ADMIN_SERVICE면 어느 서비스든 권한이 하나 있으면 통과다(계정마다 하나 이상 있다).
   */
  async checkServiceAccess(
    adminId: string,
    service: AdminServiceRequirement,
  ): Promise<AdminServiceAccessCheck> {
    const admin = await this.prisma.admin.findUnique({
      select: {
        services: {
          select: { service: true },
          ...(service === ANY_ADMIN_SERVICE ? {} : { where: { service } }),
        },
      },
      where: { id: adminId },
    });

    if (!admin) {
      return 'no-admin';
    }

    return admin.services.length > 0 ? 'allowed' : 'no-access';
  }

  /**
   * 내 비밀번호 바꾸기. 현재 비밀번호가 틀리면 400(401은 '로그인 필요'로만 쓴다. 실패 횟수는 세지 않는다).
   * 바꾸면 이 계정의 다른 세션은 모두 지우고 지금 세션(keepSessionId)만 남긴다.
   * 사람이 확정해야 함: 현재 비밀번호 오입력을 로그인 잠금 횟수에 넣을지.
   */
  async changeOwnPassword(
    adminId: string,
    currentPassword: string,
    newPassword: string,
    keepSessionId: string,
  ): Promise<void> {
    const admin = await this.prisma.admin.findUnique({
      select: { passwordHash: true },
      where: { id: adminId },
    });

    if (!admin) {
      throw new UnauthorizedException('Login required');
    }

    if (!(await verifyAdminPassword(admin.passwordHash, currentPassword))) {
      throw new BadRequestException('Current password is incorrect');
    }

    const passwordHash = await hashAdminPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.admin.update({
        data: { passwordHash },
        select: { id: true },
        where: { id: adminId },
      }),
      deleteAdminSessions(this.prisma, adminId, keepSessionId),
    ]);
  }

  private async recordFailedLogin(adminId: string, now: Date) {
    const { failedLoginAttempts } = await this.prisma.admin.update({
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
      where: { id: adminId },
    });

    if (failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      await this.prisma.admin.update({
        data: {
          failedLoginAttempts: 0,
          lockedUntil: new Date(now.getTime() + LOGIN_LOCK_DURATION_MS),
        },
        select: { failedLoginAttempts: true },
        where: { id: adminId },
      });
    }
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= argon2.hash(randomBytes(32).toString('base64url'));
    return this.dummyHash;
  }
}

function toProfile(admin: AdminProfileRecord): AdminProfile {
  return {
    email: admin.email,
    id: admin.id,
    name: admin.name,
    services: sortAdminServices(admin.services.map(({ service }) => service)),
  };
}
