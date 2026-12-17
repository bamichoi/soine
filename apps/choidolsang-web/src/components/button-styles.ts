// 버튼 모양 (명세 4-5, 2026-12-17 변경): 둥근 모서리 없는 1px 검정 테두리, 누르면 반전.
const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 border px-5 text-[13px] transition-colors';

export const OUTLINE_BUTTON = `${BASE} cursor-pointer border-ink hover:bg-ink hover:text-paper`;

/** 주소가 아직 없어 누를 수 없는 버튼 */
export const DISABLED_BUTTON = `${BASE} cursor-not-allowed border-line text-muted`;
