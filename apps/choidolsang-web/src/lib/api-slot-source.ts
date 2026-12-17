// 백오피스 포트폴리오에서 올린 사진을 백엔드 공개 API(GET /choidolsang/public/portfolio)로 받는 슬롯 소스.
// 자리에 올린 사진이 없거나 API에 닿지 못하면 대신 받은 소스(더미)를 쓴다.
import type {
  GroupSlotKey,
  ImageSlotSource,
  RawSlotGroupItem,
  RawSlotImage,
  SingleSlotKey,
} from './image-slots.ts';

type PublicPhoto = {
  id: string;
  alt: string | null;
  focalX: number;
  focalY: number;
  width: number;
  height: number;
  order: number;
  image: { src: string };
  mobile: { src: string } | null;
};

type PublicPortfolio = { slots: Record<string, PublicPhoto[]> };

/** 백엔드가 1분 캐시로 내주므로 같은 주기로 다시 읽는다 */
const REVALIDATE_SECONDS = 60;

function toRaw(photo: PublicPhoto): RawSlotGroupItem {
  return {
    id: photo.id,
    order: photo.order,
    src: photo.image?.src,
    srcMobile: photo.mobile?.src ?? null,
    alt: photo.alt,
    focalX: photo.focalX,
    focalY: photo.focalY,
    width: photo.width,
    height: photo.height,
  };
}

export function createApiSlotSource(apiUrl: string, fallback: ImageSlotSource): ImageSlotSource {
  const endpoint = `${apiUrl.replace(/\/+$/, '')}/choidolsang/public/portfolio`;

  async function load(): Promise<PublicPortfolio | null> {
    try {
      const response = await fetch(endpoint, { next: { revalidate: REVALIDATE_SECONDS } });
      return response.ok ? ((await response.json()) as PublicPortfolio) : null;
    } catch {
      return null;
    }
  }

  async function photosOf(key: string): Promise<PublicPhoto[]> {
    const portfolio = await load();
    const photos = portfolio?.slots?.[key];
    return Array.isArray(photos) ? photos : [];
  }

  return {
    async findSlot(key: SingleSlotKey): Promise<RawSlotImage | null> {
      const [first] = await photosOf(key);
      return first ? toRaw(first) : fallback.findSlot(key);
    },
    async findSlotGroup(key: GroupSlotKey): Promise<RawSlotGroupItem[]> {
      const photos = await photosOf(key);
      return photos.length > 0 ? photos.map(toRaw) : fallback.findSlotGroup(key);
    },
  };
}
