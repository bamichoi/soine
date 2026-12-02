import { Inject, Injectable, Logger } from '@nestjs/common';
import { ADMIN_SERVICES, type AdminService } from '../admin-session/admin-service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangNotificationsService } from '../choidolsang/notifications/notifications.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceNotificationsService } from '../goodplace/notifications/notifications.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../prisma/prisma.service';
import { recordSendResult } from './admin-push.service';
import type { PushConfig } from './push-config';
import { type PushMessage, type PushNotificationSource, toPushMessage } from './push-messages';
import { PUSH_CONFIG, PUSH_SENDER, type PushSender, type PushTarget } from './push-sender';
import { isAllowedPushEndpoint } from './push-subscription-rules';
import { isQuietHours } from './quiet-hours';

type PendingNotification = PushNotificationSource & { readAt: Date | null };

type Recipient = PushTarget & { id: string };

export type PushDispatchResult = {
  /** quiet: 조용한 시간이라 보내지 않음, disabled: VAPID 설정이 없어 보내지 않음 */
  skipped: 'quiet' | 'disabled' | null;
  /** 이번에 푸시 처리(pushedAt)를 끝낸 알림 수 */
  processed: number;
  /** 보내기를 시도한 (알림 × 기기) 수 */
  attempted: number;
};

/**
 * 알림 맞추기 + 새 알림 웹 푸시 (ADR-0027 4절). 예약 작업(PushDispatchJob)이 10분마다 부른다.
 * 1) 두 서비스 알림을 목록 조회 때와 같은 함수로 맞춘다.
 * 2) 조용한 시간이면 멈춘다(알림은 pushedAt = null로 남아 08:00 작업에서 나간다).
 * 3) 서비스마다 처리 안 됐고 푸시 안 한 알림을 오래된 것부터 읽어 pushedAt을 먼저 채운다(최대 한 번, 재시도 없음).
 *    이미 읽은 알림은 보내지 않고 pushedAt만 채운다.
 * 4) 받을 기기: 그 서비스 권한이 있고 pushEnabled = true인 관리자의 모든 구독. 알림마다 하나씩(묶지 않음).
 * 5) 성공·실패 기록, 404/410이면 구독 삭제.
 * 사람이 확정해야 함: 받는 사람 고르기(권한·설정 확인)와 구독 삭제 시점.
 */
@Injectable()
export class PushDispatchService {
  private readonly logger = new Logger(PushDispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly choidolsangNotifications: ChoidolsangNotificationsService,
    private readonly goodplaceNotifications: GoodplaceNotificationsService,
    @Inject(PUSH_CONFIG) private readonly config: PushConfig | null,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
  ) {}

  async run(now = new Date()): Promise<PushDispatchResult> {
    await this.syncNotifications(now);

    if (this.config && isQuietHours(now)) {
      return { attempted: 0, processed: 0, skipped: 'quiet' };
    }

    const result: PushDispatchResult = {
      attempted: 0,
      processed: 0,
      skipped: this.config ? null : 'disabled',
    };

    for (const service of ADMIN_SERVICES) {
      const { processed, attempted } = await this.dispatchService(service, now);
      result.processed += processed;
      result.attempted += attempted;
    }

    return result;
  }

  /** 서비스 하나: 새 알림의 pushedAt을 먼저 채우고, 읽지 않은 알림을 받을 기기마다 하나씩 보낸다. */
  private async dispatchService(
    service: AdminService,
    now: Date,
  ): Promise<{ processed: number; attempted: number }> {
    const pending = await this.findPending(service);

    if (pending.length === 0) {
      return { attempted: 0, processed: 0 };
    }

    // 보내기 전에 pushedAt을 먼저 쓴다. 보내다 실패해도 다시 보내지 않는다(놓친 알림은 종 목록에 남아 있다).
    // 설정이 없을 때도 채운다: 나중에 키를 넣었을 때 쌓인 알림이 한꺼번에 나가지 않게(D-4).
    await this.markPushed(
      service,
      pending.map((item) => item.id),
      now,
    );

    const toSend = pending.filter((item) => item.readAt === null);

    if (!this.config || toSend.length === 0) {
      return { attempted: 0, processed: pending.length };
    }

    const recipients = await this.findRecipients(service);
    let attempted = 0;

    for (const notification of toSend) {
      attempted += await this.sendToRecipients(
        recipients,
        toPushMessage(service, notification),
        this.config,
        now,
      );
    }

    return { attempted, processed: pending.length };
  }

  /** 알림 하나를 기기마다 보낸다. 구독을 버린 기기(404/410)는 목록에서 빼 다음 알림부터 보내지 않는다. */
  private async sendToRecipients(
    recipients: Recipient[],
    message: PushMessage,
    config: PushConfig,
    now: Date,
  ): Promise<number> {
    let attempted = 0;

    for (const recipient of [...recipients]) {
      attempted += 1;
      const outcome = await this.sender.send(recipient, message, config);
      await recordSendResult(this.prisma, this.logger, recipient.id, outcome, now);

      if (!outcome.ok && outcome.gone) {
        recipients.splice(recipients.indexOf(recipient), 1);
      }
    }

    return attempted;
  }

  /** 목록 조회 때와 같은 맞추기·정리 함수를 부른다(sourceKey 덕분에 두 곳에서 불러도 결과가 같다). */
  private async syncNotifications(now: Date): Promise<void> {
    await this.choidolsangNotifications.syncOverdueReservations(now);
    await this.choidolsangNotifications.deleteOldResolved(now);
    await this.goodplaceNotifications.syncOverdueContracts(now);
    await this.goodplaceNotifications.syncIdleMeetings(now);
    await this.goodplaceNotifications.deleteOldResolved(now);
  }

  private findPending(service: AdminService): Promise<PendingNotification[]> {
    const args = {
      orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
      select: {
        createdAt: true,
        id: true,
        kind: true,
        linkPath: true,
        readAt: true,
        refCode: true,
      },
      where: { pushedAt: null, resolvedAt: null },
    };

    return service === 'choidolsang'
      ? this.prisma.choidolsangNotification.findMany(args)
      : this.prisma.goodplaceNotification.findMany(args);
  }

  private async markPushed(service: AdminService, ids: string[], now: Date): Promise<void> {
    const args = { data: { pushedAt: now }, where: { id: { in: ids }, pushedAt: null } };

    if (service === 'choidolsang') {
      await this.prisma.choidolsangNotification.updateMany(args);
    } else {
      await this.prisma.goodplaceNotification.updateMany(args);
    }
  }

  /** 그 서비스 권한이 있고 그 서비스 푸시를 켠 관리자의 모든 구독 기기 (발송 때마다 확인한다) */
  private async findRecipients(service: AdminService): Promise<Recipient[]> {
    const rows = await this.prisma.adminPushSubscription.findMany({
      orderBy: { createdAt: 'asc' },
      select: { auth: true, endpoint: true, id: true, p256dh: true },
      where: { admin: { services: { some: { pushEnabled: true, service } } } },
    });

    // 저장할 때 검사했지만 보내기 직전에도 다시 본다(DB에 이상한 값이 있어도 보내지 않게).
    return rows.filter((row) => {
      const allowed = isAllowedPushEndpoint(row.endpoint);

      if (!allowed) {
        this.logger.warn(`push skipped: subscription ${row.id} has an unsupported endpoint`);
      }

      return allowed;
    });
  }
}
