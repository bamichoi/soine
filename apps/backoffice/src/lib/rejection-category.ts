// 초이돌상 문의 거절 사유 종류 (ADR-0025). 라벨은 이 파일 한 곳에서만 정한다.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).

/** 거절 사유 종류. 순서는 화면에 보이는 순서다. */
export const REJECTION_CATEGORIES = [
  'schedule_conflict',
  'price',
  'location',
  'no_response',
  'other',
] as const;
export type RejectionCategory = (typeof REJECTION_CATEGORIES)[number];

export const REJECTION_CATEGORY_LABELS: Record<RejectionCategory, string> = {
  location: '지역',
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  no_response: '연락 끊김',
  other: '기타',
  price: '가격',
  // biome-ignore lint/style/useNamingConvention: 백엔드 enum 값(snake_case)을 키로 쓴다.
  schedule_conflict: '일정 중복',
};

export function isRejectionCategory(value: unknown): value is RejectionCategory {
  return typeof value === 'string' && (REJECTION_CATEGORIES as readonly string[]).includes(value);
}

/**
 * 상세에 보이는 거절 사유 한 줄: '일정 중복 · 글'.
 * 종류나 글이 없으면 있는 것만, 둘 다 없으면 null.
 */
export function formatRejection(
  category: RejectionCategory | null,
  reason: string | null,
): string | null {
  const parts = [category ? REJECTION_CATEGORY_LABELS[category] : null, reason?.trim() || null];
  const text = parts.filter((part): part is string => part !== null).join(' · ');

  return text === '' ? null : text;
}
