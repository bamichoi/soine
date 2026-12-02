// 후속 평가 화면 사이 한 번만 쓰는 안내(docs/design/follow-up-start.md 1절). 주소에 넣지 않는다.
// sessionStorage 한 칸에 두고 읽으면 지운다(새로 고침하면 사라진다).
import type { FollowUpFlashKind } from '@/lib/agent-errors';

const STORAGE_KEY = 'soine.follow-up.flash';

export function setFollowUpFlash(kind: FollowUpFlashKind): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, kind);
  } catch {
    // 저장소를 못 쓰면 안내만 빠진다.
  }
}

export function takeFollowUpFlash(): FollowUpFlashKind | null {
  try {
    const value = window.sessionStorage.getItem(STORAGE_KEY);
    window.sessionStorage.removeItem(STORAGE_KEY);
    return value === 'not-found' || value === 'exists' || value === 'gone' || value === 'started'
      ? value
      : null;
  } catch {
    return null;
  }
}

/** 후보 화면 노란 줄 문구(디자인 3-4) */
export const CANDIDATE_FLASH_TEXTS: Partial<Record<FollowUpFlashKind, string>> = {
  exists: '이 결정은 이미 평가가 있어요. 후보 목록을 새로 불러왔어요.',
  gone: '이 결정은 이제 평가를 시작할 수 없어요.',
  'not-found': '이 결정을 찾을 수 없어요. 후보 목록을 새로 불러왔어요.',
};
