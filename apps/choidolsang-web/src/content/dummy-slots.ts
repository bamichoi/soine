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

/** 더미 아카이브 사진 한 장. 01·07·12는 가로 사진이다. */
const WIDE_ARCHIVE = new Set([1, 7, 12]);

function archiveFile(n: number): string {
  return dummy(`archive-${String(n).padStart(2, '0')}`);
}

function archiveSize(n: number) {
  return WIDE_ARCHIVE.has(n) ? WIDE : PORTRAIT;
}

/** 아카이브 기록 한 건의 사진 묶음. alt를 비워 두면 기록 제목을 쓴다. */
function archivePhotos(numbers: number[]): RawSlotGroupItem[] {
  return numbers.map((n, index) => ({
    id: `p${index + 1}`,
    order: index + 1,
    src: archiveFile(n),
    ...archiveSize(n),
  }));
}

/** 아카이브 기록별 사진 번호 (더미 파일 14장을 돌려 쓴다) */
const ARCHIVE_PHOTOS: [recordId: string, numbers: number[]][] = [
  ['2026-11-baekja', [1, 4, 8, 11, 14, 2, 5, 9]],
  ['2026-10-moon-jar', [3, 7, 10, 13, 6, 12, 1]],
  ['2026-09-deulkkot', [2, 6, 9, 12, 5, 3]],
  ['2026-08-hanok', [5, 13, 11, 4, 8, 10, 14, 7, 1, 2]],
  ['2026-07-garden', [13, 12, 6, 9, 3, 10]],
];

/** 표지: 2026-07-garden은 일부러 비워 둔다 (사진 첫 장을 표지로 쓰는지 확인용). */
const ARCHIVE_COVERS: [recordId: string, number: number][] = [
  ['2026-11-baekja', 4],
  ['2026-10-moon-jar', 3],
  ['2026-09-deulkkot', 2],
  ['2026-08-hanok', 5],
];

for (const [recordId, n] of ARCHIVE_COVERS) {
  SINGLE_SLOTS.set(`archive-${recordId}-cover`, { src: archiveFile(n), ...archiveSize(n) });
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
  ...ARCHIVE_PHOTOS.map(([recordId, numbers]): [string, RawSlotGroupItem[]] => [
    `archive-${recordId}-photos`,
    archivePhotos(numbers),
  ]),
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
