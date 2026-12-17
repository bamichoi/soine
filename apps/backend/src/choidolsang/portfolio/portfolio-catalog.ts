// 초이돌상 고객 사이트 사진 자리 목록(카탈로그) (ADR-0031 결정 1·2·8).
// 사이트 컨셉·아카이브 기록의 글은 이 파일 한 곳에 둔다. 글을 고치려면 이 파일을 고쳐 배포한다.
// 컨셉·기록마다 사진 자리 두 개(…-cover, …-photos)는 아래 목록에서 자동으로 만든다.
// 사이트 컨셉 id는 백오피스 '돌상 컨셉'(choidolsang.concepts, uuid)과 별개다.
// 자리 안내 문구는 디자인 명세(docs/design/choidolsang-backoffice-portfolio.md 4절)를 그대로 옮겼다.

/** 사이트 컨셉 (고객 웹 컨셉 목록·상세) */
export type SiteConcept = {
  /** 주소에 쓰는 글자 id (소문자·숫자·하이픈) */
  id: string;
  name: string;
  components: string[];
};

/** 아카이브 기록 한 건 */
export type ArchiveRecord = {
  id: string;
  title: string;
  /** 관련 사이트 컨셉 id (선택) */
  conceptId: string | null;
  /** 설명 (선택). 비어 있으면 고객 웹이 그리지 않는다 */
  desc: string | null;
};

/** 사이트 컨셉 목록. 순서대로 고객 웹에 보인다 (고객 웹 content/dummy-concepts.ts에서 옮겼다). */
export const SITE_CONCEPTS: SiteConcept[] = [
  {
    components: ['백자 달항아리', '떡 3종', '과일 5종', '병풍', '상보', '돌잡이 세트', '촛대'],
    id: 'baekja',
    name: '백자',
  },
  {
    components: ['들꽃 화병', '떡 3종', '과일 5종', '상보', '돌잡이 세트'],
    id: 'deulkkot',
    name: '들꽃',
  },
  {
    components: ['달항아리', '떡 4종', '과일 5종', '병풍', '돌잡이 세트', '촛대'],
    id: 'moon-jar',
    name: '달항아리',
  },
  {
    components: ['화이트 테이블', '떡 3종', '과일 3종', '돌잡이 세트'],
    id: 'modern-white',
    name: '모던 화이트',
  },
];

/** 아카이브 기록 목록. 순서대로 고객 웹에 보인다 (고객 웹 content/dummy-archive.ts에서 옮겼다). */
export const ARCHIVE_RECORDS: ArchiveRecord[] = [
  { conceptId: 'baekja', desc: null, id: '2026-11-baekja', title: '2026.11 Baekja' },
  { conceptId: 'moon-jar', desc: null, id: '2026-10-moon-jar', title: '2026.10 Moon Jar' },
  { conceptId: 'deulkkot', desc: null, id: '2026-09-deulkkot', title: '2026.09 Deulkkot' },
  { conceptId: null, desc: null, id: '2026-08-hanok', title: '2026.08 Hanok' },
  { conceptId: null, desc: null, id: '2026-07-garden', title: '2026.07 Garden' },
];

export type PortfolioCatalog = {
  concepts: SiteConcept[];
  archiveRecords: ArchiveRecord[];
};

export const DEFAULT_PORTFOLIO_CATALOG: PortfolioCatalog = {
  archiveRecords: ARCHIVE_RECORDS,
  concepts: SITE_CONCEPTS,
};

// ---------------------------------------------------------------- 자리

export type SlotGroupName = 'common' | 'concept' | 'archive';

export const SLOT_GROUP_TITLES: Record<SlotGroupName, string> = {
  archive: '아카이브',
  common: '사이트 공통',
  concept: '컨셉',
};

/** 비율 (가로:세로) */
export type Ratio = { w: number; h: number };

/** 권장 방향. square는 방향 경고를 하지 않는다 */
export type Orientation = 'landscape' | 'portrait' | 'any';

/** 어느 사진에 맞는 규칙인가: 모든 장, 묶음 첫 장, 둘째 장부터 */
export type AppliesTo = 'all' | 'first' | 'rest';

/** 경고 기준 (결정 8). 최소보다 작거나 방향이 다르면 경고만 하고 막지 않는다. */
export type SlotSpec = {
  appliesTo: AppliesTo;
  /** 권장 원본 (경고 문장에 쓴다. 예: 2560×1440) */
  recommended: string;
  /** 최소 크기의 긴 변·짧은 변 */
  minLong: number;
  minShort: number;
  orientation: Orientation;
};

/** 편집 창 미리보기 틀 */
export type PreviewFrame = {
  appliesTo: AppliesTo;
  /** 틀 이름 (예: 데스크톱 16:9) */
  label: string;
  ratio: Ratio;
  /** 홈 모바일 틀: 모바일 사진이 있으면 그 사진을 보인다 */
  usesMobileImage?: true;
};

/** 자리 화면 안내 카드 (명세 4절) */
export type SlotGuide = {
  whereShown: string;
  ratioText: string;
  /** 권장 크기. 값이 둘이면 두 줄 */
  recommendedText: string[];
  minimumText: string[];
  /** 편집 창 초점 안내. 없으면 null(안내 줄을 숨긴다) */
  focalHint: string | null;
};

/** 홈 사진의 모바일 사진 규칙 */
export type MobileSlotRule = {
  recommendedText: string;
  minimumText: string;
  spec: SlotSpec;
};

export type SlotDefinition = {
  key: string;
  group: SlotGroupName;
  name: string;
  kind: 'single' | 'group';
  /** 최대 장수 (낱장 1) */
  maxCount: number;
  /** 목록 둘째 줄 */
  listSubtitle: string;
  /** 비어 있어도 고객 사이트가 다른 사진을 쓰는 자리의 대체 설명 (목록 둘째 줄 끝) */
  fallbackNote: string | null;
  /** 목록 미리보기 비율 (묶음은 첫 장 기준) */
  previewRatio: Ratio;
  guide: SlotGuide;
  specs: SlotSpec[];
  frames: PreviewFrame[];
  /** 대체 텍스트를 받는 자리인가 (공유 미리보기는 받지 않는다) */
  hasAlt: boolean;
  /** 대체 텍스트가 비었을 때 고객 웹이 읽는 말 */
  defaultAlt: string | null;
  /** 공유 미리보기 JPEG(og)를 만드는 자리인가 (결정 7) */
  makesOg: boolean;
  /** 모바일 전용 사진을 받는 자리인가 (home-feature만) */
  mobile: MobileSlotRule | null;
};

/** 고객 웹 기본 대체 문구 (고객 웹 DEFAULT_SLOT_ALT) */
export const DEFAULT_SITE_ALT = '초이돌상 돌상 사진';

/** 받는 형식·한 장 크기 (모든 자리 공통, 결정 7) */
export const UPLOAD_FORMATS_TEXT = 'JPEG · PNG · WebP';
export const UPLOAD_MAX_BYTES = 30 * 1024 * 1024;
export const UPLOAD_MAX_TEXT = '30MB까지';

const ALL_RATIO_16_9: Ratio = { h: 9, w: 16 };

function spec(
  recommended: string,
  minimum: [number, number],
  orientation: Orientation,
  appliesTo: AppliesTo = 'all',
): SlotSpec {
  return {
    appliesTo,
    minLong: Math.max(...minimum),
    minShort: Math.min(...minimum),
    orientation,
    recommended,
  };
}

function frame(label: string, w: number, h: number, appliesTo: AppliesTo = 'all'): PreviewFrame {
  return { appliesTo, label, ratio: { h, w } };
}

const HOME_FEATURE: SlotDefinition = {
  defaultAlt: DEFAULT_SITE_ALT,
  fallbackNote: null,
  frames: [
    frame('데스크톱 16:9', 16, 9),
    { ...frame('모바일 9:19', 9, 19), usesMobileImage: true },
  ],
  group: 'common',
  guide: {
    focalHint:
      '모바일에서 좌우가 크게 잘려요. 아이와 상 가운데를 눌러 주세요. 너무 잘리면 모바일 사진을 따로 올려 주세요.',
    minimumText: ['1920×1080'],
    ratioText: '데스크톱 약 16:9 · 모바일 약 9:19',
    recommendedText: ['가로 2560×1440 이상'],
    whereShown: '홈 첫 화면 가득. 앞 3장이 차례로 보여요',
  },
  hasAlt: true,
  key: 'home-feature',
  kind: 'group',
  listSubtitle: '화면 가득 · 데스크톱 16:9 · 모바일 9:19',
  makesOg: true,
  maxCount: 3,
  mobile: {
    minimumText: '750×1334',
    recommendedText: '세로 1080×1920 이상',
    spec: spec('1080×1920', [750, 1334], 'portrait'),
  },
  name: '홈 첫 화면',
  previewRatio: ALL_RATIO_16_9,
  specs: [spec('2560×1440', [1920, 1080], 'landscape')],
};

const ABOUT_HERO: SlotDefinition = {
  defaultAlt: DEFAULT_SITE_ALT,
  fallbackNote: null,
  frames: [frame('7:5 (738:531)', 738, 531)],
  group: 'common',
  guide: {
    focalHint: '칸과 비율이 다르면 넘치는 쪽이 잘려요.',
    minimumText: ['1600×1150'],
    ratioText: '약 7:5 가로',
    recommendedText: ['2560×1840 이상'],
    whereShown: 'About 화면 아래 큰 사진',
  },
  hasAlt: true,
  key: 'about-hero',
  kind: 'single',
  listSubtitle: '약 7:5 가로',
  makesOg: false,
  maxCount: 1,
  mobile: null,
  name: 'About 사진',
  previewRatio: { h: 531, w: 738 },
  specs: [spec('2560×1840', [1600, 1150], 'landscape')],
};

const CONTACT_SIDE: SlotDefinition = {
  defaultAlt: DEFAULT_SITE_ALT,
  fallbackNote: null,
  frames: [frame('2:3', 2, 3)],
  group: 'common',
  guide: {
    focalHint: '가로 사진이면 좌우가 크게 잘려요.',
    minimumText: ['1000×1500'],
    ratioText: '2:3 세로',
    recommendedText: ['세로 1440×2160 이상'],
    whereShown: 'Contact 화면 옆 사진',
  },
  hasAlt: true,
  key: 'contact-side',
  kind: 'single',
  listSubtitle: '2:3 세로',
  makesOg: false,
  maxCount: 1,
  mobile: null,
  name: 'Contact 사진',
  previewRatio: { h: 3, w: 2 },
  specs: [spec('1440×2160', [1000, 1500], 'portrait')],
};

const SITE_OG: SlotDefinition = {
  defaultAlt: null,
  fallbackNote: '비어 있어 홈 첫 사진을 써요',
  frames: [frame('1.91:1', 191, 100)],
  group: 'common',
  guide: {
    focalHint: '잘라 낼 가운데를 눌러 주세요.',
    minimumText: ['1200×630'],
    ratioText: '1.91:1 가로(1200×630)',
    recommendedText: ['2400×1260 이상'],
    whereShown: '카카오톡 등으로 링크를 보낼 때 보이는 사진. 비면 홈 첫 사진을 써요',
  },
  hasAlt: false,
  key: 'site-og',
  kind: 'single',
  listSubtitle: '1.91:1 가로',
  makesOg: true,
  maxCount: 1,
  mobile: null,
  name: '공유 미리보기',
  previewRatio: { h: 100, w: 191 },
  specs: [spec('2400×1260', [1200, 630], 'landscape')],
};

/** 고정 자리 4개 (사이트 공통 순서) */
export const FIXED_SLOTS: SlotDefinition[] = [HOME_FEATURE, ABOUT_HERO, CONTACT_SIDE, SITE_OG];

export function conceptCoverKey(conceptId: string): string {
  return `concept-${conceptId}-cover`;
}

export function conceptPhotosKey(conceptId: string): string {
  return `concept-${conceptId}-photos`;
}

export function archiveCoverKey(recordId: string): string {
  return `archive-${recordId}-cover`;
}

export function archivePhotosKey(recordId: string): string {
  return `archive-${recordId}-photos`;
}

function conceptSlots(concept: SiteConcept): SlotDefinition[] {
  const defaultAlt = `${concept.name} 돌상`;

  return [
    {
      defaultAlt,
      fallbackNote: null,
      frames: [frame('목록 2:3', 2, 3), frame('상세 4:5', 4, 5)],
      group: 'concept',
      guide: {
        focalHint: '상세(4:5)에서 위아래가 잘려요. 세로 위치를 잘 정해 주세요.',
        minimumText: ['1000×1500'],
        ratioText: '목록 2:3 · 상세 4:5 세로',
        recommendedText: ['세로 1600×2400 이상'],
        whereShown: '컨셉 목록 카드와 컨셉 화면 대표 사진',
      },
      hasAlt: true,
      key: conceptCoverKey(concept.id),
      kind: 'single',
      listSubtitle: '목록 2:3 · 상세 4:5',
      makesOg: false,
      maxCount: 1,
      mobile: null,
      name: `${concept.name} · 표지`,
      previewRatio: { h: 3, w: 2 },
      specs: [spec('1600×2400', [1000, 1500], 'portrait')],
    },
    {
      defaultAlt,
      fallbackNote: null,
      frames: [frame('첫 장 3:2', 3, 2, 'first'), frame('4:5', 4, 5, 'rest')],
      group: 'concept',
      guide: {
        focalHint: '첫 장에는 가로 사진을 두세요.',
        minimumText: ['1600×1067', '800×1000'],
        ratioText: '첫 장 3:2 가로 · 둘째부터 4:5 세로',
        recommendedText: ['첫 장 2400×1600', '둘째부터 1200×1500'],
        whereShown: '컨셉 화면 아래 사진. 첫 장은 큰 가로 칸',
      },
      hasAlt: true,
      key: conceptPhotosKey(concept.id),
      kind: 'group',
      listSubtitle: '첫 장 3:2 · 둘째부터 4:5',
      makesOg: false,
      maxCount: 8,
      mobile: null,
      name: `${concept.name} · 사진`,
      previewRatio: { h: 2, w: 3 },
      specs: [
        spec('2400×1600', [1600, 1067], 'landscape', 'first'),
        spec('1200×1500', [800, 1000], 'portrait', 'rest'),
      ],
    },
  ];
}

function archiveSlots(record: ArchiveRecord): SlotDefinition[] {
  return [
    {
      defaultAlt: record.title,
      fallbackNote: '비어 있어 사진 첫 장을 써요',
      frames: [frame('4:5 (512:635)', 512, 635)],
      group: 'archive',
      guide: {
        focalHint: null,
        minimumText: ['1000×1240'],
        ratioText: '약 4:5 세로',
        recommendedText: ['세로 1440×1800 이상'],
        whereShown: '아카이브 목록 표지. 비면 사진 첫 장을 써요',
      },
      hasAlt: true,
      key: archiveCoverKey(record.id),
      kind: 'single',
      listSubtitle: '약 4:5 세로',
      makesOg: false,
      maxCount: 1,
      mobile: null,
      name: `${record.title} · 표지`,
      previewRatio: { h: 635, w: 512 },
      specs: [spec('1440×1800', [1000, 1240], 'portrait')],
    },
    {
      defaultAlt: record.title,
      fallbackNote: null,
      frames: [frame('2:3', 2, 3)],
      group: 'archive',
      guide: {
        focalHint: '가로 사진은 좌우가 크게 잘려요.',
        minimumText: ['1000×1500'],
        ratioText: '2:3 세로',
        recommendedText: ['세로 1440×2160 이상'],
        whereShown: '아카이브 기록 화면 사진',
      },
      hasAlt: true,
      key: archivePhotosKey(record.id),
      kind: 'group',
      listSubtitle: '2:3 세로',
      makesOg: false,
      maxCount: 40,
      mobile: null,
      name: `${record.title} · 사진`,
      previewRatio: { h: 3, w: 2 },
      specs: [spec('1440×2160', [1000, 1500], 'portrait')],
    },
  ];
}

/** 카탈로그의 모든 자리 (사이트 공통 → 컨셉 → 아카이브, 항목마다 표지 → 사진) */
export function buildSlots(catalog: PortfolioCatalog): SlotDefinition[] {
  return [
    ...FIXED_SLOTS,
    ...catalog.concepts.flatMap(conceptSlots),
    ...catalog.archiveRecords.flatMap(archiveSlots),
  ];
}

/** 주소·키에 쓰는 id 모양 */
export const CATALOG_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 카탈로그 검사 (결정 1). 틀린 점을 글로 돌려준다. 빈 배열이면 맞다. */
export function validateCatalog(catalog: PortfolioCatalog): string[] {
  const problems: string[] = [];
  const conceptIds = new Set<string>();

  for (const concept of catalog.concepts) {
    if (!CATALOG_ID_PATTERN.test(concept.id)) {
      problems.push(`concept id "${concept.id}" has an invalid shape`);
    }

    if (conceptIds.has(concept.id)) {
      problems.push(`concept id "${concept.id}" is duplicated`);
    }

    conceptIds.add(concept.id);
  }

  const recordIds = new Set<string>();

  for (const record of catalog.archiveRecords) {
    if (!CATALOG_ID_PATTERN.test(record.id)) {
      problems.push(`archive record id "${record.id}" has an invalid shape`);
    }

    if (recordIds.has(record.id)) {
      problems.push(`archive record id "${record.id}" is duplicated`);
    }

    if (record.conceptId !== null && !conceptIds.has(record.conceptId)) {
      problems.push(
        `archive record "${record.id}" refers to unknown concept "${record.conceptId}"`,
      );
    }

    recordIds.add(record.id);
  }

  const keys = buildSlots(catalog).map((slot) => slot.key);
  const duplicated = keys.filter((key, index) => keys.indexOf(key) !== index);

  for (const key of new Set(duplicated)) {
    problems.push(`slot key "${key}" is duplicated`);
  }

  return problems;
}

/** 이 사진(순서)에 맞는 규칙만 고른다 */
export function appliesToPosition(appliesTo: AppliesTo, position: number): boolean {
  return appliesTo === 'all' || (appliesTo === 'first') === (position === 1);
}

/** 사진 경고 (결정 8). 서버가 계산해 화면은 그대로 보인다. */
export type PhotoWarning = 'small' | 'portrait' | 'landscape';

/**
 * 원본 크기(회전 반영)와 규칙으로 경고를 만든다.
 * small: 긴 변·짧은 변 중 하나라도 최소보다 작다. portrait/landscape: 권장 방향과 다른 사진의 방향.
 * 정사각형은 방향 경고가 없다.
 */
export function photoWarnings(rule: SlotSpec, width: number, height: number): PhotoWarning[] {
  const warnings: PhotoWarning[] = [];

  if (Math.max(width, height) < rule.minLong || Math.min(width, height) < rule.minShort) {
    warnings.push('small');
  }

  if (rule.orientation === 'landscape' && height > width) {
    warnings.push('portrait');
  } else if (rule.orientation === 'portrait' && width > height) {
    warnings.push('landscape');
  }

  return warnings;
}

/** 이 순서의 사진에 맞는 규칙. 없으면 첫 규칙 */
export function specForPosition(slot: SlotDefinition, position: number): SlotSpec {
  return slot.specs.find((item) => appliesToPosition(item.appliesTo, position)) ?? slot.specs[0];
}
