// 버튼 모양 (명세 4-5). 채움은 카카오톡 문의 한 종류만, 나머지 이동은 테두리.
const BASE =
  'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2.5 border border-ink px-7 text-sm tracking-[0.04em] transition-colors';

export const OUTLINE_BUTTON = `${BASE} hover:bg-ink hover:text-paper`;

export const FILLED_BUTTON = `${BASE} bg-ink text-paper hover:bg-black`;

/** 주소가 아직 없어 누를 수 없는 채움 버튼 */
export const FILLED_BUTTON_DISABLED =
  'inline-flex min-h-12 cursor-not-allowed items-center justify-center gap-2.5 border border-line bg-line px-7 text-sm tracking-[0.04em] text-muted';
