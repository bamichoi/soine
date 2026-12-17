// 이미지 슬롯 조회 계층 (명세 5절).
// 화면 코드는 사진 경로를 직접 쓰지 않고, 슬롯 키로 getSlot/getSlotGroup을 불러 받은 값만 그린다.
// 데이터가 어디서 오는지(지금은 더미 모듈, 나중에 백엔드 API)는 ImageSlotSource 구현만 바꾸면 된다.

/** 낱장 슬롯 키 */
export type SingleSlotKey =
  | 'about-hero'
  | 'contact-side'
  | 'site-og'
  | `concept-${string}-cover`
  | `archive-${string}-cover`;

/** 묶음 슬롯 키 */
export type GroupSlotKey = 'home-feature' | `concept-${string}-photos` | `archive-${string}-photos`;

/** 데이터 소스가 돌려주는 날것의 값. 비었거나 틀린 값이 섞여 있을 수 있다. */
export type RawSlotImage = {
  src?: string | null;
  srcMobile?: string | null;
  alt?: string | null;
  focalX?: number | null;
  focalY?: number | null;
  width?: number | null;
  height?: number | null;
};

export type RawSlotGroupItem = RawSlotImage & {
  id: string;
  order?: number | null;
};

/** 화면이 받는 정리된 사진 한 장 */
export type SlotImage = {
  src: string;
  srcMobile?: string;
  alt: string;
  /** 자를 때 남길 중심(%, 0~100) */
  focalX: number;
  focalY: number;
  width?: number;
  height?: number;
};

export type SlotGroupItem = SlotImage & {
  id: string;
  order: number;
};

/** 슬롯 데이터를 꺼내 오는 곳. 더미 모듈이든 백엔드 API든 이 모양만 맞추면 된다. */
export type ImageSlotSource = {
  findSlot(key: SingleSlotKey): Promise<RawSlotImage | null>;
  findSlotGroup(key: GroupSlotKey): Promise<RawSlotGroupItem[]>;
};

export type SlotOptions = {
  /** alt가 비었을 때 쓸 문구. 없으면 DEFAULT_SLOT_ALT */
  defaultAlt?: string;
};

export const DEFAULT_SLOT_ALT = '초이돌상 돌상 사진';

const DEFAULT_FOCAL = 50;

export function conceptCoverKey(conceptId: string): SingleSlotKey {
  return `concept-${conceptId}-cover`;
}

export function conceptPhotosKey(conceptId: string): GroupSlotKey {
  return `concept-${conceptId}-photos`;
}

/** 아카이브 기록 한 건의 표지 사진 */
export function archiveCoverKey(recordId: string): SingleSlotKey {
  return `archive-${recordId}-cover`;
}

/** 아카이브 기록 한 건의 사진 묶음 */
export function archivePhotosKey(recordId: string): GroupSlotKey {
  return `archive-${recordId}-photos`;
}

export function cleanText(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeFocal(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_FOCAL;
  }
  return Math.min(100, Math.max(0, value));
}

function positiveSize(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** 날것의 슬롯 값을 정리한다. 원본 주소가 없으면 빈 슬롯(null). */
export function normalizeSlotImage(
  raw: RawSlotImage | null | undefined,
  options: SlotOptions = {},
): SlotImage | null {
  const src = cleanText(raw?.src);
  if (!raw || src === '') {
    return null;
  }
  const srcMobile = cleanText(raw.srcMobile);
  const alt = cleanText(raw.alt) || cleanText(options.defaultAlt) || DEFAULT_SLOT_ALT;
  const image: SlotImage = {
    src,
    alt,
    focalX: normalizeFocal(raw.focalX),
    focalY: normalizeFocal(raw.focalY),
  };
  if (srcMobile !== '') {
    image.srcMobile = srcMobile;
  }
  const width = positiveSize(raw.width);
  const height = positiveSize(raw.height);
  if (width && height) {
    image.width = width;
    image.height = height;
  }
  return image;
}

/** 묶음을 정리한다. 빈 장은 빼고, 사람이 정한 order 순(같으면 받은 순)으로 세운다. */
export function normalizeSlotGroup(
  rawItems: RawSlotGroupItem[] | null | undefined,
  options: SlotOptions = {},
): SlotGroupItem[] {
  if (!Array.isArray(rawItems)) {
    return [];
  }
  const items: { item: SlotGroupItem; index: number }[] = [];
  for (const [index, raw] of rawItems.entries()) {
    const image = normalizeSlotImage(raw, options);
    const id = cleanText(raw?.id);
    if (!image || id === '') {
      continue;
    }
    const order =
      typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : Number.MAX_VALUE;
    items.push({
      index,
      item: { ...image, id, order },
    });
  }
  items.sort((a, b) => a.item.order - b.item.order || a.index - b.index);
  return items.map(({ item }) => item);
}

export type SlotReader = {
  getSlot(key: SingleSlotKey, options?: SlotOptions): Promise<SlotImage | null>;
  getSlotGroup(key: GroupSlotKey, options?: SlotOptions): Promise<SlotGroupItem[]>;
};

/**
 * 소스를 받아 화면용 조회 함수를 만든다.
 * 소스가 실패하면 그 슬롯은 빈 슬롯으로 본다 (명세 7절: 사진 실패 = 빈 슬롯 모습).
 */
export function createSlotReader(source: ImageSlotSource): SlotReader {
  return {
    async getSlot(key, options) {
      try {
        return normalizeSlotImage(await source.findSlot(key), options);
      } catch {
        return null;
      }
    },
    async getSlotGroup(key, options) {
      try {
        return normalizeSlotGroup(await source.findSlotGroup(key), options);
      } catch {
        return [];
      }
    },
  };
}
