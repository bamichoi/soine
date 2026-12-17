// 포트폴리오 화면 계산 (디자인 명세 docs/design/choidolsang-backoffice-portfolio.md). 순수 함수라 단위 시험에서 바로 부른다.
import type {
  PortfolioFrame,
  PortfolioImage,
  PortfolioRatio,
  PortfolioSlotGroup,
  PortfolioUnlistedName,
  PortfolioWarning,
} from './choidolsang-portfolio-types.ts';

export const PORTFOLIO_MAX_BYTES = 30 * 1024 * 1024;
export const PORTFOLIO_ACCEPT = 'image/jpeg,image/png,image/webp';
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const HEIC_NAME_PATTERN = /\.(heic|heif)$/i;

export const PORTFOLIO_GROUP_TITLES: Record<PortfolioSlotGroup, string> = {
  archive: '아카이브',
  common: '사이트 공통',
  concept: '컨셉',
};

export const PORTFOLIO_MESSAGES = {
  failed: '올리지 못했어요. 다시 올려 주세요.',
  format: 'JPEG, PNG, WebP 사진만 올릴 수 있어요. 아이폰 HEIC 사진은 JPEG로 바꿔 올려 주세요.',
  orderFailed: '순서를 저장하지 못했어요. 다시 해 주세요.',
  saved: '저장했어요. 고객 사이트에는 1분 안에 보여요.',
  saveFailed: '저장하지 못했어요. 잠시 후 다시 해 주세요.',
  size: '사진 한 장은 30MB까지 올릴 수 있어요.',
  storageOff: '지금은 사진을 올릴 수 없어요. 잠시 후 다시 해 주세요.',
  tooLarge: '사진이 너무 커요. 크기를 줄여 올려 주세요.',
  tooSmall: '사진이 너무 작아요. 긴 변이 300px 넘는 사진을 올려 주세요.',
} as const;

/** 보내기 전에 화면이 거른다: 형식(HEIC 포함)·30MB. 문제가 없으면 null */
export function prefilterFile(file: { name: string; type: string; size: number }): string | null {
  if (HEIC_NAME_PATTERN.test(file.name) || !ACCEPTED_TYPES.has(file.type)) {
    return PORTFOLIO_MESSAGES.format;
  }

  if (file.size > PORTFOLIO_MAX_BYTES) {
    return PORTFOLIO_MESSAGES.size;
  }

  return null;
}

export type UploadFailure = { message: string; retryable: boolean };

type ErrorLike = { status?: unknown; reason?: unknown };

/** 업로드 실패 → 문구(명세 5-7)와 '다시 올리기'를 보일지 */
export function uploadFailure(error: unknown, maxCount: number): UploadFailure {
  const { status, reason } = (
    typeof error === 'object' && error !== null ? error : {}
  ) as ErrorLike;

  if (status === 413) {
    return { message: PORTFOLIO_MESSAGES.size, retryable: false };
  }

  if (status === 409) {
    return { message: `이 자리는 최대 ${maxCount}장이에요.`, retryable: false };
  }

  if (status === 503) {
    return { message: PORTFOLIO_MESSAGES.storageOff, retryable: true };
  }

  if (status === 400 && reason === 'Image is too small') {
    return { message: PORTFOLIO_MESSAGES.tooSmall, retryable: false };
  }

  if (status === 400 && reason === 'Image has too many pixels') {
    return { message: PORTFOLIO_MESSAGES.tooLarge, retryable: false };
  }

  if (status === 400 && reason === 'Unsupported image format') {
    return { message: PORTFOLIO_MESSAGES.format, retryable: false };
  }

  return { message: PORTFOLIO_MESSAGES.failed, retryable: true };
}

/** 경고 태그 글 */
export function warningTag(warning: PortfolioWarning): string {
  if (warning === 'small') {
    return '권장보다 작음';
  }

  return warning === 'portrait' ? '세로 사진' : '가로 사진';
}

/** 경고 문장 (명세 5-7) */
export function warningText(warning: PortfolioWarning, recommended: string | null): string {
  if (warning === 'small') {
    return `권장 크기(${recommended ?? '권장 크기'})보다 작아서 큰 화면에서 흐려 보일 수 있어요.`;
  }

  return warning === 'portrait'
    ? '가로 자리에 세로 사진이라 위아래가 많이 잘려요. 초점을 확인해 주세요.'
    : '세로 자리에 가로 사진이라 좌우가 많이 잘려요. 초점을 확인해 주세요.';
}

/** `2 / 3장` */
export function slotCountText(count: number, maxCount: number): string {
  return `${count} / ${maxCount}장`;
}

/** 목록 줄 보조기기 이름 */
export function slotRowLabel(name: string, count: number, maxCount: number): string {
  return count === 0 ? `${name}, 비어 있음` : `${name}, ${maxCount}장 중 ${count}장`;
}

const DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  month: 'numeric',
  timeZone: 'Asia/Seoul',
});

/** `12월 17일` (한국 시각) */
export function formatShortDate(iso: string): string {
  const parts = DATE_FORMAT.formatToParts(new Date(iso));
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return `${month}월 ${day}일`;
}

/** `4032 × 3024 · 12월 17일 김초이` (지금 파일을 올린 날·사람) */
export function imageMetaText(image: PortfolioImage): string {
  const who = image.createdByName ? ` ${image.createdByName}` : '';
  return `${image.width} × ${image.height} · ${formatShortDate(image.createdAt)}${who}`;
}

/** 묶음 안 위치에 맞는 미리보기 틀 */
export function framesForPosition(frames: PortfolioFrame[], position: number): PortfolioFrame[] {
  return frames.filter(
    (frame) => frame.appliesTo === 'all' || (frame.appliesTo === 'first') === (position === 1),
  );
}

/** 사진 줄 미리보기 비율: 그 사진에 맞는 첫 틀 */
export function rowRatio(
  frames: PortfolioFrame[],
  position: number,
  fallback: PortfolioRatio,
): PortfolioRatio {
  return framesForPosition(frames, position)[0]?.ratio ?? fallback;
}

/** CSS aspect-ratio 값 */
export function ratioCss(ratio: PortfolioRatio): string {
  return `${ratio.w} / ${ratio.h}`;
}

/** CSS object-position 값 */
export function focalCss(focalX: number, focalY: number): string {
  return `${focalX}% ${focalY}%`;
}

/** 목록에서 한 칸 옮긴 새 배열 */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }

  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

function clampFocal(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export type Focal = { x: number; y: number };

/** 초점 칸 키보드: 화살표 5%(Shift 1%), Home 가운데. 처리하지 않는 키면 null */
export function focalFromKey(key: string, shiftKey: boolean, focal: Focal): Focal | null {
  const step = shiftKey ? 1 : 5;
  let next: Focal | null = null;

  if (key === 'Home') {
    next = { x: 50, y: 50 };
  } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
    next = { x: focal.x + (key === 'ArrowLeft' ? -step : step), y: focal.y };
  } else if (key === 'ArrowUp' || key === 'ArrowDown') {
    next = { x: focal.x, y: focal.y + (key === 'ArrowUp' ? -step : step) };
  }

  return next ? { x: clampFocal(next.x), y: clampFocal(next.y) } : null;
}

/** 사진 위 누른 자리(사진 안 비율) → 초점 */
export function focalFromPoint(
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
): Focal {
  return {
    x: clampFocal(width > 0 ? (offsetX / width) * 100 : 50),
    y: clampFocal(height > 0 ? (offsetY / height) * 100 : 50),
  };
}

/** 남은 자리만큼 앞에서부터 받는다. 넘친 장수도 함께 */
export function takeRoom<T>(files: T[], room: number): { taken: T[]; dropped: number } {
  const taken = files.slice(0, Math.max(0, room));
  return { dropped: files.length - taken.length, taken };
}

/** 목록에 없는 자리 글자 이름: 컨셉 {id} · 표지 */
export function unlistedSlotText(name: PortfolioUnlistedName): string {
  return name.label && name.part ? `${name.label} ${name.id} · ${name.part}` : name.id;
}
