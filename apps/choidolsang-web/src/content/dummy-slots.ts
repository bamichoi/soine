// 더미 이미지 슬롯 데이터 (1차). 실제 사진·DB·S3가 준비되면 이 파일 대신 백엔드 API 소스로 바꾼다.
// 사진 경로 문자열은 이 파일에만 둔다. 화면 코드는 슬롯 키로만 사진을 부른다.
import type {
  GroupSlotKey,
  ImageSlotSource,
  RawSlotGroupItem,
  RawSlotImage,
  SingleSlotKey,
} from '../lib/image-slots.ts';

const DIR = '/images/dummy';

function dummy(name: string): string {
  return `${DIR}/${name}.svg`;
}

const PORTRAIT = { width: 1200, height: 1500 };
const WIDE = { width: 1800, height: 1200 };

const SINGLE_SLOTS = new Map<string, RawSlotImage>([
  [
    'about-hero',
    {
      src: dummy('about-hero'),
      srcMobile: dummy('about-hero-mobile'),
      alt: '대청마루에 차린 백색 돌상',
      focalX: 50,
      focalY: 55,
      width: 2400,
      height: 1200,
    },
  ],
  ['about-story-1', { src: dummy('about-story-1'), alt: '상차림을 준비하는 손', ...PORTRAIT }],
  ['about-story-2', { src: dummy('about-story-2'), alt: '돌상 위 소품 가까이', ...PORTRAIT }],
  [
    'contact-side',
    { src: dummy('contact-side'), alt: '연회장에 차린 돌상 옆모습', width: 1200, height: 1800 },
  ],
  ['site-og', { src: dummy('site-og'), alt: '', width: 1200, height: 630 }],
  ['concept-baekja-cover', { src: dummy('concept-baekja-cover'), alt: '백자 돌상', ...PORTRAIT }],
  [
    'concept-deulkkot-cover',
    { src: dummy('concept-deulkkot-cover'), alt: '들꽃 돌상', ...PORTRAIT },
  ],
  // alt를 비워 두면 기본 문구(`{컨셉 이름} 돌상`)를 쓴다.
  ['concept-moon-jar-cover', { src: dummy('concept-moon-jar-cover'), ...PORTRAIT }],
  // concept-modern-white-cover 는 일부러 비워 둔다 (빈 슬롯 모습 확인용).
]);

function archiveItem(
  n: number,
  conceptId: string | null,
  takenAt: string | null,
  wide = false,
): RawSlotGroupItem {
  const name = `archive-${String(n).padStart(2, '0')}`;
  return {
    id: name,
    order: n,
    src: dummy(name),
    alt: '실제로 차린 돌상 사진',
    conceptId,
    takenAt,
    wide,
    ...(wide ? WIDE : PORTRAIT),
  };
}

const GROUP_SLOTS = new Map<string, RawSlotGroupItem[]>([
  [
    'home-feature',
    [
      {
        id: 'home-feature-1',
        order: 1,
        src: dummy('home-feature-1'),
        srcMobile: dummy('home-feature-1-mobile'),
        alt: '한옥 대청에 차린 백색 돌상',
        width: 2560,
        height: 1440,
      },
      {
        id: 'home-feature-2',
        order: 2,
        src: dummy('home-feature-2'),
        srcMobile: dummy('home-feature-2-mobile'),
        alt: '돌상 위 떡과 과일 가까이',
        width: 2560,
        height: 1440,
      },
      {
        id: 'home-feature-3',
        order: 3,
        src: dummy('home-feature-3'),
        alt: '아이가 돌잡이 하는 모습',
        focalX: 40,
        width: 2560,
        height: 1440,
      },
      {
        id: 'home-feature-4',
        order: 4,
        src: dummy('home-feature-4'),
        alt: '실내 연회장 돌상 전경',
        width: 2560,
        height: 1440,
      },
    ],
  ],
  [
    'archive',
    [
      archiveItem(1, 'baekja', '2026-11', true),
      archiveItem(2, 'deulkkot', null),
      archiveItem(3, 'moon-jar', '2026-10'),
      archiveItem(4, 'baekja', null),
      archiveItem(5, null, '2026-09'),
      archiveItem(6, 'deulkkot', '2026-09'),
      archiveItem(7, 'moon-jar', null, true),
      archiveItem(8, 'baekja', '2026-08'),
      archiveItem(9, 'deulkkot', null),
      archiveItem(10, 'moon-jar', '2026-07'),
      archiveItem(11, 'baekja', null),
      archiveItem(12, 'deulkkot', '2026-06', true),
      archiveItem(13, null, null),
      archiveItem(14, 'baekja', '2026-05'),
    ],
  ],
  [
    'concept-baekja-photos',
    [
      { id: 'b1', order: 1, src: dummy('concept-baekja-photos-1'), alt: '백자 돌상 전경', ...WIDE },
      {
        id: 'b2',
        order: 2,
        src: dummy('concept-baekja-photos-2'),
        alt: '백자 항아리 가까이',
        ...PORTRAIT,
      },
      {
        id: 'b3',
        order: 3,
        src: dummy('concept-baekja-photos-3'),
        alt: '떡과 과일 차림',
        ...PORTRAIT,
      },
    ],
  ],
  [
    'concept-deulkkot-photos',
    [
      {
        id: 'd1',
        order: 1,
        src: dummy('concept-deulkkot-photos-1'),
        alt: '들꽃 돌상 전경',
        ...WIDE,
      },
      {
        id: 'd2',
        order: 2,
        src: dummy('concept-deulkkot-photos-2'),
        alt: '들꽃 장식 가까이',
        ...PORTRAIT,
      },
    ],
  ],
]);

/** 저장소 안 더미 모듈을 읽는 슬롯 소스. 백엔드 API로 바꿀 때 같은 모양의 소스를 새로 만든다. */
export const dummySlotSource: ImageSlotSource = {
  findSlot(key: SingleSlotKey) {
    return Promise.resolve(SINGLE_SLOTS.get(key) ?? null);
  },
  findSlotGroup(key: GroupSlotKey) {
    return Promise.resolve(GROUP_SLOTS.get(key) ?? []);
  },
};
