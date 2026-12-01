// 후속 평가 상태 표시 (docs/design/agent-chat.md 11절, ADR-0021 9-1 S-9).
// 디자인 시안의 결과(확인 필요·보통·좋음)와 점수는 자리 표시였다. 단델리온 명세의 목록에는 상태(status)만 있어
// 상태로 거른다. 거르기는 받은 목록에서 한다(명세에 쿼리 없음).
import type { FollowUpStatus, FollowUpSummary } from './agent-types';

export const FOLLOW_UP_STATUSES = [
  'registered',
  'observing',
  'evaluating',
  'completed',
  'failed',
] as const satisfies readonly FollowUpStatus[];

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  completed: '평가 완료',
  evaluating: '평가 중',
  failed: '평가 실패',
  observing: '관찰 중',
  registered: '등록됨',
};

export const FOLLOW_UP_STATUS_TONES: Record<
  FollowUpStatus,
  'active' | 'done' | 'idle' | 'muted' | 'negative'
> = {
  completed: 'done',
  evaluating: 'active',
  failed: 'negative',
  observing: 'idle',
  registered: 'muted',
};

export type FollowUpFilter = FollowUpStatus | 'all';

export function parseFollowUpFilter(value: string | null): FollowUpFilter {
  return value && (FOLLOW_UP_STATUSES as readonly string[]).includes(value)
    ? (value as FollowUpStatus)
    : 'all';
}

export function filterFollowUps(items: FollowUpSummary[], filter: FollowUpFilter) {
  return filter === 'all' ? items : items.filter((item) => item.status === filter);
}
