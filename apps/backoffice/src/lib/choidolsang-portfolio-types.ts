// 초이돌상 포트폴리오 API 응답 모양 (packages/api-contract/openapi.yaml ChoidolsangPortfolio*).

export type PortfolioRatio = { w: number; h: number };

export type PortfolioWarning = 'small' | 'portrait' | 'landscape';

export type PortfolioSlotGroup = 'common' | 'concept' | 'archive';

export type PortfolioSlotKind = 'single' | 'group';

export type PortfolioThumb = { url: string; focalX: number; focalY: number };

export type PortfolioImage = {
  id: string;
  width: number;
  height: number;
  /** 가장 큰 변환본 */
  src: string;
  /** 가장 작은 변환본 */
  thumb: string;
  srcSet: { w: number; url: string }[];
  createdAt: string;
  createdByName: string | null;
};

export type PortfolioPhoto = {
  id: string;
  slotKey: string;
  position: number;
  alt: string | null;
  focalX: number;
  focalY: number;
  image: PortfolioImage;
  mobileImage: PortfolioImage | null;
  warnings: PortfolioWarning[];
  mobileWarnings: PortfolioWarning[];
  recommended: string | null;
  mobileRecommended: string | null;
  createdAt: string;
  createdByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
};

export type PortfolioUnlistedName = {
  label: '컨셉' | '아카이브' | null;
  id: string;
  part: '표지' | '사진' | null;
};

export type PortfolioSlotSummary = {
  key: string;
  group: PortfolioSlotGroup;
  name: string;
  kind: PortfolioSlotKind;
  maxCount: number;
  count: number;
  listSubtitle: string;
  fallbackNote: string | null;
  previewRatio: PortfolioRatio;
  cover: PortfolioThumb | null;
};

export type PortfolioUnlistedSlotSummary = {
  key: string;
  name: PortfolioUnlistedName;
  kind: PortfolioSlotKind;
  count: number;
  cover: PortfolioThumb | null;
};

export type PortfolioSlotList = {
  slots: PortfolioSlotSummary[];
  unlistedSlots: PortfolioUnlistedSlotSummary[];
  storageEnabled: boolean;
};

export type PortfolioAppliesTo = 'all' | 'first' | 'rest';

export type PortfolioFrame = {
  appliesTo: PortfolioAppliesTo;
  label: string;
  ratio: PortfolioRatio;
  usesMobileImage?: true;
};

export type PortfolioGuide = {
  whereShown: string;
  ratioText: string;
  recommendedText: string[];
  minimumText: string[];
  focalHint: string | null;
};

export type PortfolioSlot = {
  key: string;
  listed: boolean;
  group: PortfolioSlotGroup | null;
  name: string;
  unlistedName: PortfolioUnlistedName | null;
  kind: PortfolioSlotKind;
  maxCount: number;
  guide: PortfolioGuide | null;
  frames: PortfolioFrame[];
  previewRatio: PortfolioRatio;
  hasAlt: boolean;
  defaultAlt: string | null;
  mobile: { recommendedText: string; minimumText: string } | null;
  upload: { formatsText: string; maxBytes: number; maxText: string };
  storageEnabled: boolean;
  photos: PortfolioPhoto[];
};
