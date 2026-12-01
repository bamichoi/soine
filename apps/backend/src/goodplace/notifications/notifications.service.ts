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
import type { GoodplaceNotificationKind } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { toDateString } from '../common/goodplace-fields';
import { buildOverdueContractWhere, getContractOverdueSince } from '../contracts/overdue';
import { getMeetingIdleCutoff, getMeetingIdleSince, MEETING_IDLE_STATUSES } from './meeting-idle';

const OVERDUE_KIND: GoodplaceNotificationKind = 'contract_overdue';
const OVERDUE_KEY_PREFIX = 'contract-overdue:';
const MEETING_IDLE_KIND: GoodplaceNotificationKind = 'meeting_idle';
const MEETING_IDLE_KEY_PREFIX = 'meeting-idle:';

export type NotificationListResponse = AdminNotificationListResponse<GoodplaceNotificationKind>;

/** 날짜(DATE 컬럼)를 화면과 같은 모양으로: 2026.11.28 */
export function formatDate(date: Date): string {
  return toDateString(date).replaceAll('-', '.');
}

/** 잔금일이 지난 계약 알림 내용 (ADR-0016) */
export function toContractOverdueDraft(contract: {
  id: string;
  balanceDueOn: Date;
  listing: { name: string };
  meeting: { code: string };
}): NotificationDraft {
  return {
    body: `잔금일 ${formatDate(contract.balanceDueOn)}이 지났어요. 계약완료나 계약취소를 눌러 주세요.`,
    createdAt: getContractOverdueSince(contract.balanceDueOn),
    linkPath: `/goodplace/contracts/${contract.id}`,
    refCode: contract.meeting.code,
    sourceKey: `${OVERDUE_KEY_PREFIX}${contract.id}`,
    title: `「${contract.listing.name}」 계약 처리가 필요해요`,
  };
}

/** 미팅 7일 진척 없음 알림 내용 (ADR-0016 결정 7). 기준일이 바뀌면 sourceKey도 바뀐다. */
export function toMeetingIdleDraft(meeting: {
  id: string;
  code: string;
  title: string;
  lastRecordedOn: Date;
}): NotificationDraft {
  return {
    body: '확인이 필요할 것 같아요.',
    createdAt: getMeetingIdleSince(meeting.lastRecordedOn),
    linkPath: `/goodplace/meetings/${meeting.code}`,
    refCode: meeting.code,
    sourceKey: `${MEETING_IDLE_KEY_PREFIX}${meeting.id}:${toDateString(meeting.lastRecordedOn)}`,
    title: `「${meeting.title}」 미팅을 한 지 7일이 지났어요`,
  };
}

/**
 * 굿플레이스 백오피스 알림. 초이돌상 알림(ADR-0013)과 같은 방식이며 관리자 공용, 읽음도 공용이다.
 * 잔금일이 지난 계약 알림은 목록을 불러올 때 맞춘다: 그런 계약마다 알림을 만들고(sourceKey),
 * 계약완료·계약취소되거나 잔금일이 오늘 이후로 바뀐 계약의 알림은 resolvedAt을 채워 목록에서 뺀다.
 * 미팅 7일 진척 없음 알림도 같은 때 맞춘다(새 기록으로 기준일이 바뀌거나 대상 상태에서 벗어나면 처리됨).
 */
@Injectable()
export class GoodplaceNotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(now = new Date()): Promise<NotificationListResponse> {
    await this.syncOverdueContracts(now);
    await this.syncIdleMeetings(now);
    await this.deleteOldResolved(now);

    const where = { resolvedAt: null };
    const [notifications, unreadCount] = await this.prisma.$transaction([
      this.prisma.goodplaceNotification.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: NOTIFICATION_LIST_LIMIT,
        where,
      }),
      this.prisma.goodplaceNotification.count({ where: { ...where, readAt: null } }),
    ]);

    return { items: notifications.map(toNotificationItem), unreadCount };
  }

  /** 처리되지 않은 알림을 모두 읽음으로 */
  async readAll(now = new Date()): Promise<void> {
    await this.prisma.goodplaceNotification.updateMany({
      data: { readAt: now },
      where: { readAt: null, resolvedAt: null },
    });
  }

  /** 알림 하나를 읽음으로. 이미 읽었으면 그대로 두고, 없으면 404 */
  async read(id: string, now = new Date()): Promise<void> {
    const { count } = await this.prisma.goodplaceNotification.updateMany({
      data: { readAt: now },
      where: { id, readAt: null },
    });

    if (count > 0) {
      return;
    }

    const exists = await this.prisma.goodplaceNotification.findUnique({
      select: { id: true },
      where: { id },
    });

    if (!exists) {
      throw new NotFoundException('Notification not found');
    }
  }

  /**
   * 처리된 지 30일이 지난 알림을 지운다(초이돌상과 같은 기준). 크론 없이 목록을 부를 때마다 함께 돈다.
   * 처리 안 된 알림(resolvedAt = null)은 지우지 않는다: 원본(계약)이 그대로면 다시 만들어진다.
   */
  async deleteOldResolved(now: Date): Promise<void> {
    await this.prisma.goodplaceNotification.deleteMany({
      where: { resolvedAt: { lt: getResolvedCutoff(now) } },
    });
  }

  /** 잔금일이 지난 계약과 알림을 맞춘다 (ADR-0016 결정 3). */
  async syncOverdueContracts(now: Date): Promise<void> {
    const contracts = await this.prisma.goodplaceContract.findMany({
      select: {
        balanceDueOn: true,
        id: true,
        listing: { select: { name: true } },
        meeting: { select: { code: true } },
      },
      where: buildOverdueContractWhere(now),
    });
    await this.syncKind(OVERDUE_KIND, contracts.map(toContractOverdueDraft), now);
  }

  /**
   * 미팅 7일 진척 없음 알림을 맞춘다 (ADR-0016 결정 7). 대상은 미팅중·계약취소 미팅이고,
   * 기준일은 그 미팅의 가장 최근 미팅 기록 날짜(recordedOn, 종류 상관없음)다.
   * 미팅별 최근 기록 날짜는 DB에서 묶어(groupBy + having) 기준일이 지난 미팅만 고른다.
   */
  async syncIdleMeetings(now: Date): Promise<void> {
    const where = { status: { in: MEETING_IDLE_STATUSES } };
    const groups = await this.prisma.goodplaceMeetingRecord.groupBy({
      _max: { recordedOn: true },
      by: ['meetingId'],
      having: { recordedOn: { _max: { lte: getMeetingIdleCutoff(now) } } },
      where: { meeting: where },
    });
    const lastRecordedOnById = new Map<string, Date>();
    for (const group of groups) {
      if (group._max.recordedOn) {
        lastRecordedOnById.set(group.meetingId, group._max.recordedOn);
      }
    }

    const meetings =
      lastRecordedOnById.size === 0
        ? []
        : await this.prisma.goodplaceMeeting.findMany({
            select: { code: true, id: true, title: true },
            where: { ...where, id: { in: [...lastRecordedOnById.keys()] } },
          });
    const drafts = meetings.flatMap((meeting) => {
      const lastRecordedOn = lastRecordedOnById.get(meeting.id);
      return lastRecordedOn ? [toMeetingIdleDraft({ ...meeting, lastRecordedOn })] : [];
    });

    await this.syncKind(MEETING_IDLE_KIND, drafts, now);
  }

  /**
   * 한 종류의 알림을 원본에서 만든 내용과 맞춘다. 여러 번·동시에 불려도 결과가 같다
   * (sourceKey 유일 제약 + createMany skipDuplicates). 다른 종류의 알림은 건드리지 않는다.
   */
  private async syncKind(
    kind: GoodplaceNotificationKind,
    drafts: NotificationDraft[],
    now: Date,
  ): Promise<void> {
    const sourceKeys = drafts.map((draft) => draft.sourceKey);

    // 더는 원본이 대상이 아닌(처리됐거나 기준이 바뀐) 알림은 처리됨으로.
    await this.prisma.goodplaceNotification.updateMany({
      data: { resolvedAt: now },
      where: { kind, resolvedAt: null, sourceKey: { notIn: sourceKeys } },
    });

    if (drafts.length === 0) {
      return;
    }

    const existing = await this.prisma.goodplaceNotification.findMany({
      select: EXISTING_NOTIFICATION_SELECT,
      where: { kind, sourceKey: { in: sourceKeys } },
    });
    const plan = planNotificationSync(drafts, existing);

    if (plan.create.length > 0) {
      await this.prisma.goodplaceNotification.createMany({
        data: plan.create.map((draft) => ({ ...draft, kind })),
        skipDuplicates: true,
      });
    }

    // 이름·기준 날짜가 바뀌었거나, 처리됐다가 다시 대상이 된 알림만 고친다.
    for (const { data, sourceKey } of plan.update) {
      await this.prisma.goodplaceNotification.update({ data, where: { sourceKey } });
    }
  }
}
