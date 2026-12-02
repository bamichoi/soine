import type { Prisma } from '../../generated/prisma/client';

// 미팅 일정 (ADR-0026). 한 미팅에 일정이 1개 이상 있고, 가장 이른 일정 시각이 첫 미팅 일시(meetings.meetAt)다.
// 일정을 더하기·고치기·지운 트랜잭션 안에서 syncMeetingFirstMeetAt으로 meetAt을 다시 맞춘다.

/** 진행중단 미팅의 일정은 더하거나 고치거나 지울 수 없다(409). */
export const MEETING_STOPPED_MESSAGE = 'Meeting is stopped';
/** 같은 미팅에 같은 시각 일정이 이미 있다(409). */
export const SCHEDULE_TAKEN_MESSAGE = 'Meeting already has a schedule at this time';
/** 하나 남은 일정은 지울 수 없다(409). 날짜·시각 수정은 된다. */
export const LAST_SCHEDULE_MESSAGE = 'Cannot remove the only schedule';
export const SCHEDULE_NOT_FOUND_MESSAGE = 'Schedule not found';

/** 일정 메모 최대 길이 */
export const SCHEDULE_MEMO_MAX_LENGTH = 1000;

/** 일정 순서: 시각, 같으면 만든 순서 (N번째 미팅 계산과 같다) */
export const SCHEDULE_ORDER = [
  { meetAt: 'asc' },
  { createdAt: 'asc' },
] satisfies Prisma.GoodplaceMeetingScheduleOrderByWithRelationInput[];

export type ScheduleTimes = {
  /** 다음 미팅 일시: 지금과 같거나 뒤인 일정 중 가장 이른 것 */
  nextMeetAt: Date | null;
  /** 최근 미팅 일시: 지금보다 앞인 일정 중 가장 늦은 것 */
  lastMeetAt: Date | null;
};

/** 일정 시각 목록에서 다음·최근 미팅 일시를 고른다(ADR-0026 결정 2). */
export function pickScheduleTimes(meetAts: Date[], now: Date): ScheduleTimes {
  let nextMeetAt: Date | null = null;
  let lastMeetAt: Date | null = null;

  for (const meetAt of meetAts) {
    if (meetAt.getTime() >= now.getTime()) {
      if (!nextMeetAt || meetAt < nextMeetAt) {
        nextMeetAt = meetAt;
      }
    } else if (!lastMeetAt || meetAt > lastMeetAt) {
      lastMeetAt = meetAt;
    }
  }

  return { lastMeetAt, nextMeetAt };
}

/**
 * 첫 미팅 일시(meetings.meetAt)를 그 미팅 일정 중 가장 이른 시각으로 맞춘다.
 * 미팅 행을 잠근 트랜잭션 안에서 일정을 바꾼 뒤에 부른다. 이미 같으면 쓰지 않는다(updatedAt을 건드리지 않는다).
 */
export async function syncMeetingFirstMeetAt(
  tx: Prisma.TransactionClient,
  meetingId: string,
): Promise<Date> {
  const first = await tx.goodplaceMeetingSchedule.findFirst({
    orderBy: SCHEDULE_ORDER,
    select: { meetAt: true },
    where: { meetingId },
  });

  if (!first) {
    // 일정은 늘 1개 이상이다. 마지막 일정은 서비스가 지우지 못하게 막는다.
    throw new Error(`Meeting ${meetingId} has no schedule`);
  }

  const meeting = await tx.goodplaceMeeting.findUniqueOrThrow({
    select: { meetAt: true },
    where: { id: meetingId },
  });

  if (meeting.meetAt.getTime() !== first.meetAt.getTime()) {
    await tx.goodplaceMeeting.update({ data: { meetAt: first.meetAt }, where: { id: meetingId } });
  }

  return first.meetAt;
}
