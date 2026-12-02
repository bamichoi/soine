// 백오피스 헤더 알림의 서비스 공통 부분 (ADR-0013, ADR-0016).
// 테이블은 서비스 스키마마다 따로 두고(choidolsang.notifications, goodplace.notifications),
// 여기에는 DB를 건드리지 않는 모양·상수·맞추기 계산만 둔다. Prisma 호출은 서비스마다 쓴다.

/** 알림 목록에 보여 주는 최대 개수 */
export const NOTIFICATION_LIST_LIMIT = 50;

/** 처리된 알림을 지우기 전까지 두는 기간(일). resolvedAt 기준 */
export const RESOLVED_NOTIFICATION_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type NotificationItem<Kind extends string = string> = {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  /** 설명 앞에 보여 줄 관련 번호 (예: 예약 번호, 케이스 번호) */
  refCode: string | null;
  linkPath: string;
  /** 알림 시각. 원본이 처리가 필요해진 시각 */
  createdAt: string;
  readAt: string | null;
};

export type NotificationListResponse<Kind extends string = string> = {
  /** 처리되지 않은 알림, 최근 것부터 최대 50개 */
  items: NotificationItem<Kind>[];
  /** 처리되지 않았고 읽지 않은 알림 수 */
  unreadCount: number;
};

/** 원본에서 만든 알림 내용. sourceKey로 하나만 둔다. */
export type NotificationDraft = {
  sourceKey: string;
  title: string;
  body: string;
  refCode: string | null;
  linkPath: string;
  createdAt: Date;
};

type NotificationRow<Kind extends string> = Omit<NotificationDraft, 'sourceKey'> & {
  id: string;
  kind: Kind;
  readAt: Date | null;
};

/** 이미 있는 알림 중 맞추기에 필요한 값 */
export type ExistingNotification = NotificationDraft & { resolvedAt: Date | null };

export const EXISTING_NOTIFICATION_SELECT = {
  body: true,
  createdAt: true,
  linkPath: true,
  refCode: true,
  resolvedAt: true,
  sourceKey: true,
  title: true,
} as const;

export function toNotificationItem<Kind extends string>(
  row: NotificationRow<Kind>,
): NotificationItem<Kind> {
  return {
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    id: row.id,
    kind: row.kind,
    linkPath: row.linkPath,
    readAt: row.readAt?.toISOString() ?? null,
    refCode: row.refCode,
    title: row.title,
  };
}

/** 이 시각보다 먼저 처리된 알림은 지운다 */
export function getResolvedCutoff(now: Date): Date {
  return new Date(now.getTime() - RESOLVED_NOTIFICATION_RETENTION_DAYS * DAY_MS);
}

function isSameContent(current: ExistingNotification, draft: NotificationDraft): boolean {
  return (
    current.resolvedAt === null &&
    current.title === draft.title &&
    current.body === draft.body &&
    current.refCode === draft.refCode &&
    current.linkPath === draft.linkPath &&
    current.createdAt.getTime() === draft.createdAt.getTime()
  );
}

export type NotificationSyncPlan = {
  /** 아직 알림이 없는 원본 */
  create: NotificationDraft[];
  /**
   * 내용이 바뀌었거나 처리됐다가 다시 열린 알림. 다시 열면 읽지 않음으로 두고,
   * 웹 푸시도 다시 보내도록 pushedAt을 비운다(ADR-0027 2-2). 이름·날짜만 바뀐 알림은 다시 보내지 않는다.
   */
  update: {
    sourceKey: string;
    data: Omit<NotificationDraft, 'sourceKey'> & {
      resolvedAt: null;
      readAt?: null;
      pushedAt?: null;
    };
  }[];
};

/** 원본에서 만든 알림 내용과 이미 있는 알림을 견주어 만들 것·고칠 것을 고른다. */
export function planNotificationSync(
  drafts: NotificationDraft[],
  existing: ExistingNotification[],
): NotificationSyncPlan {
  const existingByKey = new Map(existing.map((row) => [row.sourceKey, row]));
  const plan: NotificationSyncPlan = { create: [], update: [] };

  for (const draft of drafts) {
    const current = existingByKey.get(draft.sourceKey);

    if (!current) {
      plan.create.push(draft);
      continue;
    }

    if (isSameContent(current, draft)) {
      continue;
    }

    const { sourceKey, ...content } = draft;
    plan.update.push({
      data: {
        ...content,
        ...(current.resolvedAt ? { pushedAt: null, readAt: null } : {}),
        resolvedAt: null,
      },
      sourceKey,
    });
  }

  return plan;
}
