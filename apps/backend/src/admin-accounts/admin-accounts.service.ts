import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { deleteAdminSessions, hashAdminPassword } from '../admin-auth/admin-password';
import { type AdminService, sortAdminServices } from '../admin-session/admin-service';
import { DEFAULT_PAGE_SIZE, type Pagination, toPagination } from '../common/page-size';
import { Prisma } from '../generated/prisma/client';
import { pickSearch, type SortOrder } from '../goodplace/common/list-query';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../prisma/prisma.service';
import type {
  AccountSearchField,
  AccountSortField,
  CreateAccountDto,
  ListAccountsQueryDto,
} from './dto/admin-account.dto';

/** 계정 메뉴 응답. 비밀번호 해시와 로그인 실패 횟수는 절대 넣지 않는다. */
export type AdminAccount = {
  id: string;
  email: string;
  name: string;
  /** ADMIN_SERVICES 순서. 하나 이상 */
  services: AdminService[];
  /** 로그인 잠금 중인지 (lockedUntil이 지금보다 뒤) */
  locked: boolean;
  createdAt: string;
  /** 푸시를 받을 서비스(관리자별, ADR-0027 2-1-1). 권한 있는 서비스 중 켠 것, ADMIN_SERVICES 순서 */
  pushServices: AdminService[];
  /** 이 관리자가 푸시를 켠 기기 수. 기기 자체(주소 등)는 내보내지 않는다 */
  pushDeviceCount: number;
  /** 푸시 받을 서비스를 마지막으로 바꾼 시각과 사람. 바꾼 적이 없으면 null */
  pushUpdatedAt: string | null;
  pushUpdatedBy: { id: string; name: string } | null;
};

export type AdminAccountListResponse = {
  items: AdminAccount[];
  pagination: Pagination;
};

// 해시를 읽지 않도록 고른 열만 가져온다.
const ACCOUNT_SELECT = {
  createdAt: true,
  email: true,
  id: true,
  lockedUntil: true,
  name: true,
  services: {
    select: {
      pushEnabled: true,
      pushUpdatedAt: true,
      pushUpdatedBy: { select: { id: true, name: true } },
      service: true,
    },
  },
  _count: { select: { pushSubscriptions: true } },
} as const;

type AccountRecord = {
  id: string;
  email: string;
  name: string;
  lockedUntil: Date | null;
  createdAt: Date;
  services: {
    service: string;
    pushEnabled: boolean;
    pushUpdatedAt: Date | null;
    pushUpdatedBy: { id: string; name: string } | null;
  }[];
  _count: { pushSubscriptions: number };
};

/** 서비스별 푸시 변경 기록 중 가장 최근 것 */
function pickLatestPushUpdate(services: AccountRecord['services']) {
  let latest: AccountRecord['services'][number] | null = null;

  for (const row of services) {
    if (row.pushUpdatedAt && (!latest?.pushUpdatedAt || row.pushUpdatedAt > latest.pushUpdatedAt)) {
      latest = row;
    }
  }

  return latest;
}

export function toAccount(record: AccountRecord, now = new Date()): AdminAccount {
  const latestPushUpdate = pickLatestPushUpdate(record.services);

  return {
    createdAt: record.createdAt.toISOString(),
    email: record.email,
    id: record.id,
    locked: record.lockedUntil !== null && record.lockedUntil > now,
    name: record.name,
    pushDeviceCount: record._count.pushSubscriptions,
    pushServices: sortAdminServices(
      record.services.filter((row) => row.pushEnabled).map(({ service }) => service),
    ),
    pushUpdatedAt: latestPushUpdate?.pushUpdatedAt?.toISOString() ?? null,
    pushUpdatedBy: latestPushUpdate?.pushUpdatedBy ?? null,
    services: sortAdminServices(record.services.map(({ service }) => service)),
  };
}

export function buildAccountWhere(
  query: string,
  field: AccountSearchField = 'all',
): Prisma.AdminWhereInput {
  if (!query) {
    return {};
  }

  return pickSearch<Prisma.AdminWhereInput>(
    {
      email: { email: { contains: query, mode: 'insensitive' } },
      name: { name: { contains: query, mode: 'insensitive' } },
    },
    field,
  );
}

const ACCOUNT_ORDER_BY: Record<
  AccountSortField,
  (order: SortOrder) => Prisma.AdminOrderByWithRelationInput
> = {
  createdAt: (order) => ({ createdAt: order }),
  email: (order) => ({ email: order }),
  name: (order) => ({ name: order }),
};

function accountNotFound() {
  return new NotFoundException('Account not found');
}

function emailConflict() {
  return new ConflictException('An account with this email already exists');
}

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

// 백오피스 관리자 계정 관리 (ADR-0015). 계정은 서비스 공통이라 어느 서비스 백오피스에서 봐도 같다.
// 로그인한 관리자는 누구나 모든 계정을 관리한다. 자기 자신을 지우는 것,
// 자기 계정에서 지금 보고 있는 서비스 권한을 빼는 것, 권한을 0개로 만드는 것은 막는다.
// 사람이 확정해야 함: 관리 권한 정책(모든 관리자가 모든 계정 관리), 삭제 동작, 세션 정리.
@Injectable()
export class AdminAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    {
      field = 'all',
      order = 'desc',
      page = 1,
      q = '',
      size = DEFAULT_PAGE_SIZE,
      sort = 'createdAt',
    }: ListAccountsQueryDto = {},
    now = new Date(),
  ): Promise<AdminAccountListResponse> {
    const where = buildAccountWhere(q, field);
    const [total, accounts] = await this.prisma.$transaction([
      this.prisma.admin.count({ where }),
      this.prisma.admin.findMany({
        orderBy: [ACCOUNT_ORDER_BY[sort](order), { createdAt: 'desc' }, { id: 'asc' }],
        select: ACCOUNT_SELECT,
        skip: (page - 1) * size,
        take: size,
        where,
      }),
    ]);

    return {
      items: accounts.map((account) => toAccount(account, now)),
      pagination: toPagination(page, size, total),
    };
  }

  async findOne(id: string, now = new Date()): Promise<AdminAccount> {
    const account = await this.prisma.admin.findUnique({ select: ACCOUNT_SELECT, where: { id } });

    if (!account) {
      throw accountNotFound();
    }

    return toAccount(account, now);
  }

  /** 이메일이 겹치면(대소문자 무시) 409. 계정과 권한을 한 번에 만든다. */
  async create(input: CreateAccountDto): Promise<AdminAccount> {
    const email = input.email.trim().toLowerCase();

    // 옛 데이터에 대문자 이메일이 남아 있을 수 있어 대소문자를 무시하고 한 번 더 확인한다.
    const existing = await this.prisma.admin.findFirst({
      select: { id: true },
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (existing) {
      throw emailConflict();
    }

    const passwordHash = await hashAdminPassword(input.password);

    try {
      const account = await this.prisma.admin.create({
        data: {
          email,
          name: input.name,
          passwordHash,
          services: { create: sortAdminServices(input.services).map((service) => ({ service })) },
        },
        select: ACCOUNT_SELECT,
      });

      return toAccount(account);
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw emailConflict();
      }

      throw error;
    }
  }

  async rename(id: string, name: string): Promise<AdminAccount> {
    try {
      const account = await this.prisma.admin.update({
        data: { name },
        select: ACCOUNT_SELECT,
        where: { id },
      });

      return toAccount(account);
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw accountNotFound();
      }

      throw error;
    }
  }

  /**
   * 서비스 권한을 통째로 바꾼다(하나 이상은 DTO가 확인한다).
   * 자기 계정이면 지금 보고 있는 서비스(currentService) 권한은 뺄 수 없다: 409.
   */
  async replaceServices(
    id: string,
    services: AdminService[],
    actorId: string,
    currentService: AdminService,
  ): Promise<AdminAccount> {
    const next = sortAdminServices(services);

    if (id === actorId && !next.includes(currentService)) {
      throw new ConflictException('You cannot remove your access to the current service');
    }

    await this.ensureExists(id);

    // 지우고 다시 넣기를 한 트랜잭션으로 해 권한이 0개인 순간이 밖에서 보이지 않게 한다.
    await this.prisma.$transaction([
      this.prisma.adminServiceAccess.deleteMany({
        where: { adminId: id, service: { notIn: next } },
      }),
      this.prisma.adminServiceAccess.createMany({
        data: next.map((service) => ({ adminId: id, service })),
        skipDuplicates: true,
      }),
    ]);

    return this.findOne(id);
  }

  /**
   * 한 관리자의 서비스 하나 푸시 받기 켜기·끄기 (ADR-0027 2-1-1, 8절 D-6·D-7).
   * 본인과 다른 관리자 모두 같은 API로 바꾼다(계정 관리와 같은 가드). 바꾼 사람·시각을 남긴다.
   * 계정이 없으면 404, 그 계정에 그 서비스 권한이 없으면 400(권한 행이 곧 설정 행이다).
   * 사람이 확정해야 함: 다른 관리자의 푸시를 누구나 끌 수 있는 정책(ADR-0015 누구나 관리를 따름).
   */
  async setPushEnabled(
    id: string,
    service: AdminService,
    enabled: boolean,
    actorId: string,
    now = new Date(),
  ): Promise<AdminAccount> {
    await this.ensureExists(id);

    const { count } = await this.prisma.adminServiceAccess.updateMany({
      data: { pushEnabled: enabled, pushUpdatedAt: now, pushUpdatedById: actorId },
      where: { adminId: id, service },
    });

    if (count === 0) {
      throw new BadRequestException('This account has no access to the service');
    }

    return this.findOne(id, now);
  }

  /**
   * 비밀번호 재설정(관리자가 임시 비밀번호를 정한다). 그 계정의 세션은 모두 지운다.
   * 자기 계정은 '내 비밀번호 바꾸기'(현재 비밀번호 확인)로만 바꾼다: 409.
   * 잠금도 함께 풀어 바로 새 비밀번호로 로그인할 수 있게 한다.
   */
  async resetPassword(id: string, password: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new ConflictException('Use the change-password endpoint for your own account');
    }

    await this.ensureExists(id);
    const passwordHash = await hashAdminPassword(password);

    await this.prisma.$transaction([
      this.prisma.admin.update({
        data: { failedLoginAttempts: 0, lockedUntil: null, passwordHash },
        select: { id: true },
        where: { id },
      }),
      deleteAdminSessions(this.prisma, id),
    ]);
  }

  /** 로그인 잠금 풀기 */
  async unlock(id: string): Promise<AdminAccount> {
    try {
      const account = await this.prisma.admin.update({
        data: { failedLoginAttempts: 0, lockedUntil: null },
        select: ACCOUNT_SELECT,
        where: { id },
      });

      return toAccount(account);
    } catch (error) {
      if (isPrismaError(error, 'P2025')) {
        throw accountNotFound();
      }

      throw error;
    }
  }

  /**
   * 계정 삭제(되돌릴 수 없다). 권한은 외래키로 함께 지워지고, 그 계정의 세션도 모두 지운다.
   * 자기 자신은 지울 수 없다: 409.
   */
  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new ConflictException('You cannot delete your own account');
    }

    await this.ensureExists(id);

    await this.prisma.$transaction([
      this.prisma.admin.deleteMany({ where: { id } }),
      deleteAdminSessions(this.prisma, id),
    ]);
  }

  private async ensureExists(id: string): Promise<void> {
    const account = await this.prisma.admin.findUnique({ select: { id: true }, where: { id } });

    if (!account) {
      throw accountNotFound();
    }
  }
}
