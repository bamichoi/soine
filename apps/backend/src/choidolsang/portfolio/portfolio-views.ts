import type {
  ChoidolsangPortfolioImage,
  ChoidolsangPortfolioPhoto,
} from '../../generated/prisma/client';
import { fileNameOf } from './media-keys';
import {
  CATALOG_ID_PATTERN,
  type PhotoWarning,
  photoWarnings,
  type Ratio,
  type SlotDefinition,
  specForPosition,
} from './portfolio-catalog';

// 포트폴리오 응답 모양 (ADR-0031 결정 6·10). 응답에 원본 키·내부 키를 넣지 않는다.
// 관리자 응답에는 올린 사람 이름을 넣고, 공개 응답에는 넣지 않는다.

/** 변환본 한 장 (DB variants jsonb) */
export type VariantRecord = { w: number; h: number; key: string; bytes: number };

export type PhotoRow = ChoidolsangPortfolioPhoto & {
  image: ChoidolsangPortfolioImage;
  mobileImage: ChoidolsangPortfolioImage | null;
};

export type SrcSetItem = { w: number; url: string };

export type PortfolioImageView = {
  id: string;
  /** 회전 반영 원본 크기 */
  width: number;
  height: number;
  /** 가장 큰 변환본 */
  src: string;
  /** 가장 작은 변환본 (목록 미리보기) */
  thumb: string;
  srcSet: SrcSetItem[];
  createdAt: string;
  createdByName: string | null;
};

export type PortfolioPhotoView = {
  id: string;
  slotKey: string;
  position: number;
  alt: string | null;
  focalX: number;
  focalY: number;
  image: PortfolioImageView;
  mobileImage: PortfolioImageView | null;
  /** 작음·방향 경고 (목록에 없는 자리는 빈 배열) */
  warnings: PhotoWarning[];
  mobileWarnings: PhotoWarning[];
  /** 경고 문장에 쓰는 이 사진의 권장 크기 (예: 2560×1440). 목록에 없는 자리는 null */
  recommended: string | null;
  mobileRecommended: string | null;
  createdAt: string;
  createdByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
};

export type PhotoThumb = { url: string; focalX: number; focalY: number };

export type UnlistedSlotName = {
  /** 컨셉·기록 (모양을 모르면 null) */
  label: '컨셉' | '아카이브' | null;
  /** 컨셉·기록 id 또는 자리 키 전체 */
  id: string;
  /** 표지·사진 (모양을 모르면 null) */
  part: '표지' | '사진' | null;
};

export type SlotSummaryView = {
  key: string;
  group: SlotDefinition['group'];
  name: string;
  kind: SlotDefinition['kind'];
  maxCount: number;
  count: number;
  listSubtitle: string;
  fallbackNote: string | null;
  previewRatio: Ratio;
  cover: PhotoThumb | null;
};

export type UnlistedSlotSummaryView = {
  key: string;
  name: UnlistedSlotName;
  kind: SlotDefinition['kind'];
  count: number;
  cover: PhotoThumb | null;
};

export type SlotListView = {
  slots: SlotSummaryView[];
  unlistedSlots: UnlistedSlotSummaryView[];
  /** 저장소가 켜져 있는가 (꺼져 있으면 올리기·사진 받기가 503) */
  storageEnabled: boolean;
};

export type SlotDetailView = {
  key: string;
  /** 목록에 있는 자리인가. 아니면 삭제만 된다 */
  listed: boolean;
  group: SlotDefinition['group'] | null;
  name: string;
  unlistedName: UnlistedSlotName | null;
  kind: SlotDefinition['kind'];
  maxCount: number;
  guide: SlotDefinition['guide'] | null;
  frames: SlotDefinition['frames'];
  previewRatio: Ratio;
  hasAlt: boolean;
  defaultAlt: string | null;
  mobile: { recommendedText: string; minimumText: string } | null;
  upload: { formatsText: string; maxBytes: number; maxText: string };
  storageEnabled: boolean;
  photos: PortfolioPhotoView[];
};

export type PublicImage = { src: string; srcSet: SrcSetItem[] };

export type PublicSlotPhoto = {
  id: string;
  order: number;
  alt: string | null;
  focalX: number;
  focalY: number;
  width: number;
  height: number;
  image: PublicImage;
  mobile: (PublicImage & { width: number; height: number }) | null;
  /** 공유 미리보기 JPEG 주소 (home-feature·site-og만) */
  og: string | null;
};

export type PublicPortfolioView = {
  concepts: { id: string; name: string; components: string[] }[];
  archiveRecords: { id: string; title: string; conceptId: string | null; desc: string | null }[];
  slots: Record<string, PublicSlotPhoto[]>;
};

function isVariantRecord(value: unknown): value is VariantRecord {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;
  return (
    typeof item.w === 'number' &&
    typeof item.h === 'number' &&
    typeof item.key === 'string' &&
    typeof item.bytes === 'number'
  );
}

/** DB jsonb → 변환본 목록 (폭 오름차순). 모양이 틀린 칸은 뺀다. */
export function readVariants(value: unknown): VariantRecord[] {
  return Array.isArray(value)
    ? value.filter(isVariantRecord).sort((left, right) => left.w - right.w)
    : [];
}

/** 이미지 행의 모든 파일 키 (원본·변환본·공유용) */
export function imageKeys(image: ChoidolsangPortfolioImage): string[] {
  return [
    image.originalKey,
    ...readVariants(image.variants).map((variant) => variant.key),
    ...(image.ogKey ? [image.ogKey] : []),
  ];
}

export class MediaUrls {
  constructor(private readonly baseUrl: string) {}

  url(imageId: string, key: string): string {
    return `${this.baseUrl}/${imageId}/${fileNameOf(key)}`;
  }

  publicImage(image: ChoidolsangPortfolioImage): PublicImage {
    const srcSet = readVariants(image.variants).map((variant) => ({
      url: this.url(image.id, variant.key),
      w: variant.w,
    }));

    return { src: srcSet.at(-1)?.url ?? '', srcSet };
  }

  imageView(image: ChoidolsangPortfolioImage): PortfolioImageView {
    const { src, srcSet } = this.publicImage(image);

    return {
      createdAt: image.createdAt.toISOString(),
      createdByName: image.createdByName,
      height: image.height,
      id: image.id,
      src,
      srcSet,
      thumb: srcSet[0]?.url ?? '',
      width: image.width,
    };
  }

  thumb(photo: PhotoRow): PhotoThumb {
    const first = readVariants(photo.image.variants)[0];

    return {
      focalX: photo.focalX,
      focalY: photo.focalY,
      url: first ? this.url(photo.image.id, first.key) : '',
    };
  }

  photoView(photo: PhotoRow, slot: SlotDefinition | null): PortfolioPhotoView {
    const rule = slot ? specForPosition(slot, photo.position) : null;
    const mobileRule = slot?.mobile?.spec ?? null;

    return {
      alt: photo.alt,
      createdAt: photo.createdAt.toISOString(),
      createdByName: photo.createdByName,
      focalX: photo.focalX,
      focalY: photo.focalY,
      id: photo.id,
      image: this.imageView(photo.image),
      mobileImage: photo.mobileImage ? this.imageView(photo.mobileImage) : null,
      mobileRecommended: mobileRule && photo.mobileImage ? mobileRule.recommended : null,
      mobileWarnings:
        mobileRule && photo.mobileImage
          ? photoWarnings(mobileRule, photo.mobileImage.width, photo.mobileImage.height)
          : [],
      position: photo.position,
      recommended: rule?.recommended ?? null,
      slotKey: photo.slotKey,
      updatedAt: photo.updatedAt.toISOString(),
      updatedByName: photo.updatedByName,
      warnings: rule ? photoWarnings(rule, photo.image.width, photo.image.height) : [],
    };
  }

  publicPhoto(photo: PhotoRow, slot: SlotDefinition): PublicSlotPhoto {
    const mobile = photo.mobileImage
      ? {
          ...this.publicImage(photo.mobileImage),
          height: photo.mobileImage.height,
          width: photo.mobileImage.width,
        }
      : null;

    return {
      alt: slot.hasAlt ? photo.alt : null,
      focalX: photo.focalX,
      focalY: photo.focalY,
      height: photo.image.height,
      id: photo.id,
      image: this.publicImage(photo.image),
      mobile,
      og: slot.makesOg && photo.image.ogKey ? this.url(photo.image.id, photo.image.ogKey) : null,
      order: photo.position,
      width: photo.image.width,
    };
  }
}

const UNLISTED_KEY_PATTERN = /^(concept|archive)-(.+)-(cover|photos)$/;

/** 목록에 없는 자리 키 → 이름 조각. concept-{id}-cover → 컨셉 {id} · 표지 */
export function unlistedSlotName(key: string): UnlistedSlotName {
  const match = UNLISTED_KEY_PATTERN.exec(key);

  if (!match || !CATALOG_ID_PATTERN.test(match[2])) {
    return { id: key, label: null, part: null };
  }

  return {
    id: match[2],
    label: match[1] === 'concept' ? '컨셉' : '아카이브',
    part: match[3] === 'cover' ? '표지' : '사진',
  };
}

/** 목록에 없는 자리의 종류: …-photos와 home-feature는 묶음, 나머지는 낱장 */
export function unlistedSlotKind(key: string): SlotDefinition['kind'] {
  return key.endsWith('-photos') || key === 'home-feature' ? 'group' : 'single';
}

/** 화면 제목 등에 쓰는 글자 이름 */
export function unlistedSlotTitle(name: UnlistedSlotName): string {
  return name.label && name.part ? `${name.label} ${name.id} · ${name.part}` : name.id;
}
