import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../prisma/prisma.service';
import type { PushConfig } from './push-config';
import { toTestPushMessage } from './push-messages';
import { PUSH_CONFIG, PUSH_SENDER, type PushSender } from './push-sender';
import {
  isAllowedPushEndpoint,
  isValidAuthSecret,
  isValidP256dh,
  PUSH_DEVICE_LIMIT,
  PUSH_TEST_INTERVAL_MS,
  trimUserAgent,
} from './push-subscription-rules';

/** 기기 구독 상태 (이 기기 기준) */
export type PushSubscriptionState = {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
};

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

const STATE_SELECT = { lastFailureAt: true, lastSuccessAt: true } as const;

function toState(row: { lastSuccessAt: Date | null; lastFailureAt: Date | null }) {
  return {
    lastFailureAt: row.lastFailureAt?.toISOString() ?? null,
    lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
  };
}

function subscriptionNotFound() {
  return new NotFoundException('Push subscription not found');
}

/** 푸시 설정(VAPID 키)이 없으면 503 push_unavailable */
export function pushUnavailable() {
  return new ServiceUnavailableException({
    error: 'push_unavailable',
    message: 'Web push is not configured',
    statusCode: HttpStatus.SERVICE_UNAVAILABLE,
  });
}

/**
 * 기기 웹 푸시 구독 (ADR-0027 3절). 모든 조회·수정은 adminId = 세션 관리자로 거른다.
 * 다른 관리자의 구독은 보이지도 바뀌지도 않는다(없는 것처럼 404). 예외는 PUT: 같은 endpoint를
 * 다른 관리자가 갖고 있으면 그 기기에서 다른 사람이 로그인해 켠 것이라 지금 관리자로 옮긴다(3-1).
 * 사람이 확정해야 함: 구독 API 권한(본인 제한), endpoint 검증, 구독 삭제 시점(끌 때·404/410·계정 삭제).
 */
@Injectable()
export class AdminPushService {
  private readonly logger = new Logger(AdminPushService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PUSH_CONFIG) private readonly config: PushConfig | null,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
  ) {}

  /** 공개키만 내보낸다. 설정이 없으면 503 */
  getConfig(): { publicKey: string } {
    if (!this.config) {
      throw pushUnavailable();
    }

    return { publicKey: this.config.publicKey };
  }

  /**
   * 이 기기 구독을 저장한다. 같은 endpoint가 내 것이면 키를 고치고, 다른 관리자 것이면 지우고 내 것으로 새로 만든다.
   * 기기는 관리자마다 10대까지(409).
   */
  async subscribe(
    adminId: string,
    input: PushSubscriptionInput,
    userAgent: unknown,
  ): Promise<PushSubscriptionState> {
    if (!isAllowedPushEndpoint(input.endpoint)) {
      throw new BadRequestException('Unsupported push endpoint');
    }

    if (!(isValidP256dh(input.keys.p256dh) && isValidAuthSecret(input.keys.auth))) {
      throw new BadRequestException('Invalid push subscription keys');
    }

    const { endpoint } = input;
    const otherDevices = await this.prisma.adminPushSubscription.count({
      where: { adminId, endpoint: { not: endpoint } },
    });

    if (otherDevices >= PUSH_DEVICE_LIMIT) {
      throw new ConflictException('Push device limit reached');
    }

    const keys = { auth: input.keys.auth, p256dh: input.keys.p256dh };
    const agent = trimUserAgent(userAgent);
    const [, row] = await this.prisma.$transaction([
      // 같은 기기를 다른 관리자가 쓰던 구독은 지운다(한 기기는 한 사람만 받는다).
      this.prisma.adminPushSubscription.deleteMany({
        where: { adminId: { not: adminId }, endpoint },
      }),
      this.prisma.adminPushSubscription.upsert({
        create: { ...keys, adminId, endpoint, userAgent: agent },
        select: STATE_SELECT,
        update: { ...keys, userAgent: agent },
        where: { endpoint },
      }),
    ]);

    return toState(row);
  }

  /** 이 기기 구독 상태. 내 구독이 아니면 404 */
  async status(adminId: string, endpoint: string): Promise<PushSubscriptionState> {
    const row = await this.prisma.adminPushSubscription.findFirst({
      select: STATE_SELECT,
      where: { adminId, endpoint },
    });

    if (!row) {
      throw subscriptionNotFound();
    }

    return toState(row);
  }

  /** 이 기기에서 끄기. 내 구독만 지운다. 없어도 성공 */
  async unsubscribe(adminId: string, endpoint: string): Promise<void> {
    await this.prisma.adminPushSubscription.deleteMany({ where: { adminId, endpoint } });
  }

  /**
   * 이 기기에만 시험 알림. 받을 서비스 설정과 상관없다. 기기마다 10초에 한 번(429).
   * 보내기 결과는 성공·실패 시각으로 남기고, 404/410이면 구독을 지운다.
   */
  async sendTest(adminId: string, endpoint: string, now = new Date()): Promise<void> {
    if (!this.config) {
      throw pushUnavailable();
    }

    const row = await this.prisma.adminPushSubscription.findFirst({
      select: { auth: true, endpoint: true, id: true, p256dh: true },
      where: { adminId, endpoint },
    });

    if (!row) {
      throw subscriptionNotFound();
    }

    // 시각 조건을 건 updateMany로 잡아 두 번 눌러도 한 번만 통과한다.
    const { count } = await this.prisma.adminPushSubscription.updateMany({
      data: { lastTestAt: now },
      where: {
        id: row.id,
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        OR: [
          { lastTestAt: null },
          { lastTestAt: { lte: new Date(now.getTime() - PUSH_TEST_INTERVAL_MS) } },
        ],
      },
    });

    if (count === 0) {
      throw new HttpException('Try again in a few seconds', HttpStatus.TOO_MANY_REQUESTS);
    }

    // 저장할 때 검사했지만 보내기 직전에도 다시 본다(DB에 이상한 값이 있어도 보내지 않게).
    if (!isAllowedPushEndpoint(row.endpoint)) {
      this.logger.warn(`push test skipped: subscription ${row.id} has an unsupported endpoint`);
      return;
    }

    const result = await this.sender.send(row, toTestPushMessage(now), this.config);
    await recordSendResult(this.prisma, this.logger, row.id, result, now);
  }
}

/** 보내기 결과 기록: 성공이면 실패 수를 0으로, 404/410이면 구독 삭제, 그 밖이면 실패 수·시각 */
export async function recordSendResult(
  prisma: PrismaService,
  logger: Logger,
  subscriptionId: string,
  result: Awaited<ReturnType<PushSender['send']>>,
  now: Date,
): Promise<void> {
  if (result.ok) {
    await prisma.adminPushSubscription.updateMany({
      data: { failureCount: 0, lastSuccessAt: now },
      where: { id: subscriptionId },
    });
    return;
  }

  // 로그에는 구독 id·상태 코드만 남긴다(endpoint·키는 쓰지 않는다).
  logger.warn(`push send failed: subscription ${subscriptionId}, status ${result.statusCode}`);

  if (result.gone) {
    await prisma.adminPushSubscription.deleteMany({ where: { id: subscriptionId } });
    return;
  }

  await prisma.adminPushSubscription.updateMany({
    data: { failureCount: { increment: 1 }, lastFailureAt: now },
    where: { id: subscriptionId },
  });
}
