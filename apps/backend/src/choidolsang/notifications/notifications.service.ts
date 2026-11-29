import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type NotificationListResponse as AdminNotificationListResponse,
  EXISTING_NOTIFICATION_SELECT,
  getResolvedCutoff,
  NOTIFICATION_LIST_LIMIT,
  type NotificationDraft,
  planNotificationSync,
  toNotificationItem,
} from '../../common/admin-notifications';
import type { ChoidolsangNotificationKind } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { buildOverdueWhere } from '../reservations/overdue';

const OVERDUE_KIND: ChoidolsangNotificationKind = 'reservation_overdue';
const OVERDUE_KEY_PREFIX = 'reservation-overdue:';

export type NotificationListResponse = AdminNotificationListResponse<ChoidolsangNotificationKind>;

const seoulDateTimeFormatter = new Intl.DateTimeFormat('ko-KR', {
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Seoul',
  year: 'numeric',
});

/** 백오피스 화면과 같은 모양: 2026.11.28 14:00 (한국 시각) */
export function formatSeoulDateTime(date: Date): string {
  const parts = Object.fromEntries(
    seoulDateTimeFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );

  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

/** 지난 예약 알림 내용 (ADR-0013) */
export function toOverdueDraft(reservation: {
  id: string;
  code: string;
  customerName: string;
  eventAt: Date;
}): NotificationDraft {
  return {
    body: `${formatSeoulDateTime(reservation.eventAt)} 행사가 끝났어요. 업무 완료를 눌러 주세요.`,
    createdAt: reservation.eventAt,
    linkPath: `/choidolsang/reservations/${reservation.code}`,
    refCode: reservation.code,
    sourceKey: `${OVERDUE_KEY_PREFIX}${reservation.id}`,
    title: `「${reservation.customerName} 님 돌상」 업무 완료가 필요해요`,
  };
}

/**
 * 초이돌상 백오피스 알림. 관리자 공용이며 읽음도 공용이다.
 * 지난 예약 알림은 별도 작업 없이 목록을 불러올 때 맞춘다: 지난 예약마다 알림을 만들고(sourceKey),
 * 업무 완료·취소되거나 행사 일시가 미래로 바뀐 예약의 알림은 resolvedAt을 채워 목록에서 뺀다.
 */
@Injectable()
export class ChoidolsangNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(now = new Date()): Promise<NotificationListResponse> {
    await this.syncOverdueReservations(now);
    await this.deleteOldResolved(now);

    const where = { resolvedAt: null };
    const [notifications, unreadCount] = await this.prisma.$transaction([
      this.prisma.choidolsangNotification.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: NOTIFICATION_LIST_LIMIT,
        where,
      }),
      this.prisma.choidolsangNotification.count({ where: { ...where, readAt: null } }),
    ]);

    return { items: notifications.map(toNotificationItem), unreadCount };
  }

  /** 처리되지 않은 알림을 모두 읽음으로 */
  async readAll(now = new Date()): Promise<void> {
    await this.prisma.choidolsangNotification.updateMany({
      data: { readAt: now },
      where: { readAt: null, resolvedAt: null },
    });
  }

  /** 알림 하나를 읽음으로. 이미 읽었으면 그대로 두고, 없으면 404 */
  async read(id: string, now = new Date()): Promise<void> {
    const { count } = await this.prisma.choidolsangNotification.updateMany({
      data: { readAt: now },
      where: { id, readAt: null },
    });

    if (count > 0) {
      return;
    }

    const exists = await this.prisma.choidolsangNotification.findUnique({
      select: { id: true },
      where: { id },
    });

    if (!exists) {
      throw new NotFoundException('Notification not found');
    }
  }

  /**
   * 처리된 지 30일이 지난 알림을 지운다. 크론 없이 목록을 부를 때마다 함께 돈다.
   * `resolvedAt` 인덱스로 범위만 지우므로 지울 행이 없으면 거의 비용이 없다.
   * 처리 안 된 알림(resolvedAt = null)은 지우지 않는다: 원본(지난 예약)이 남아 있으면
   * 다음 목록 조회 때 다시 만들어져 지운 의미가 없고, 읽음 상태만 잃는다.
   */
  async deleteOldResolved(now: Date): Promise<void> {
    await this.prisma.choidolsangNotification.deleteMany({
      where: { resolvedAt: { lt: getResolvedCutoff(now) } },
    });
  }

  /**
   * 지난 예약과 알림을 맞춘다. 여러 번·동시에 불려도 결과가 같다
   * (sourceKey 유일 제약 + createMany skipDuplicates).
   */
  async syncOverdueReservations(now: Date): Promise<void> {
    const reservations = await this.prisma.choidolsangReservation.findMany({
      select: { code: true, customerName: true, eventAt: true, id: true },
      where: buildOverdueWhere(now),
    });
    const drafts = reservations.map(toOverdueDraft);
    const sourceKeys = drafts.map((draft) => draft.sourceKey);

    // 더는 지난 예약이 아닌(완료·취소·일정 변경) 알림은 처리됨으로.
    await this.prisma.choidolsangNotification.updateMany({
      data: { resolvedAt: now },
      where: { kind: OVERDUE_KIND, resolvedAt: null, sourceKey: { notIn: sourceKeys } },
    });

    if (drafts.length === 0) {
      return;
    }

    const existing = await this.prisma.choidolsangNotification.findMany({
      select: EXISTING_NOTIFICATION_SELECT,
      where: { sourceKey: { in: sourceKeys } },
    });
    const plan = planNotificationSync(drafts, existing);

    if (plan.create.length > 0) {
      await this.prisma.choidolsangNotification.createMany({
        data: plan.create.map((draft) => ({ ...draft, kind: OVERDUE_KIND })),
        skipDuplicates: true,
      });
    }

    // 예약자 이름·행사 일시가 바뀌었거나, 처리됐다가 다시 지난 예약이 된 알림만 고친다.
    for (const { data, sourceKey } of plan.update) {
      await this.prisma.choidolsangNotification.update({ data, where: { sourceKey } });
    }
  }
}
