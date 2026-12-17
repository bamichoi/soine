import { choidolsangConceptsGuide } from '@/content/guide/choidolsang/concepts';
import { choidolsangDashboardGuide } from '@/content/guide/choidolsang/dashboard';
import { choidolsangFaqGuide } from '@/content/guide/choidolsang/faq';
import { choidolsangFlowGuide } from '@/content/guide/choidolsang/flow';
import { choidolsangGlossaryGuide } from '@/content/guide/choidolsang/glossary';
import { choidolsangInquiriesGuide } from '@/content/guide/choidolsang/inquiries';
import { choidolsangNotificationsGuide } from '@/content/guide/choidolsang/notifications';
import { choidolsangPortfolioGuide } from '@/content/guide/choidolsang/portfolio';
import { choidolsangReservationsGuide } from '@/content/guide/choidolsang/reservations';
import { choidolsangSalesGuide } from '@/content/guide/choidolsang/sales';
import { choidolsangScheduleGuide } from '@/content/guide/choidolsang/schedule';
import { commonAccountsGuide } from '@/content/guide/common/accounts';
import { commonAgentGuide } from '@/content/guide/common/agent';
import { commonFaqGuide } from '@/content/guide/common/faq';
import { commonFollowUpGuide } from '@/content/guide/common/follow-up';
import { commonGlossaryGuide } from '@/content/guide/common/glossary';
import { commonNotificationsGuide } from '@/content/guide/common/notifications';
import { commonStartGuide } from '@/content/guide/common/start';
import { goodplaceContractsGuide } from '@/content/guide/goodplace/contracts';
import { goodplaceCustomersGuide } from '@/content/guide/goodplace/customers';
import { goodplaceDashboardGuide } from '@/content/guide/goodplace/dashboard';
import { goodplaceFaqGuide } from '@/content/guide/goodplace/faq';
import { goodplaceFlowGuide } from '@/content/guide/goodplace/flow';
import { goodplaceGlossaryGuide } from '@/content/guide/goodplace/glossary';
import { goodplaceIncomeGuide } from '@/content/guide/goodplace/income';
import { goodplaceListingsGuide } from '@/content/guide/goodplace/listings';
import { goodplaceMeetingsGuide } from '@/content/guide/goodplace/meetings';
import { goodplaceNotificationsGuide } from '@/content/guide/goodplace/notifications';
import { goodplaceScheduleGuide } from '@/content/guide/goodplace/schedule';
import type { GuideArticlePart, GuideScreen, GuideSection, GuideSlug } from '@/content/guide/types';
import type { AdminService } from '@/lib/admin-auth-api';
import { ADMIN_MENUS, type AdminMenuItem } from '@/lib/admin-menu';

// 사용 설명서 연결 표 (ADR-0018 결정 2). 이 파일 한 곳이 정한다:
// 1) 서비스별 목차(글 순서·글 주소), 2) 글 주소 → 글(공통 + 서비스 부분을 이어 붙임),
// 3) 화면 경로 → (글, 절). 표에 없는 화면은 제목 옆 도움말 버튼이 보이지 않는다.
// 새 화면을 채우는 PR은 글과 이 표의 연결을 함께 더한다(기획 문서 7절).

// ---------------------------------------------------------------- 글

/** 서비스마다 글 주소 → 글 부분들. 여러 부분이면 공통 부분 먼저 한 글로 이어 붙인다. */
const ARTICLE_PARTS: Record<AdminService, Partial<Record<GuideSlug, GuideArticlePart[]>>> = {
  choidolsang: {
    accounts: [commonAccountsGuide],
    agent: [commonAgentGuide],
    concepts: [choidolsangConceptsGuide],
    dashboard: [choidolsangDashboardGuide],
    faq: [commonFaqGuide, choidolsangFaqGuide],
    flow: [choidolsangFlowGuide],
    'follow-up': [commonFollowUpGuide],
    glossary: [commonGlossaryGuide, choidolsangGlossaryGuide],
    inquiries: [choidolsangInquiriesGuide],
    notifications: [commonNotificationsGuide, choidolsangNotificationsGuide],
    portfolio: [choidolsangPortfolioGuide],
    reservations: [choidolsangReservationsGuide],
    sales: [choidolsangSalesGuide],
    schedule: [choidolsangScheduleGuide],
    start: [commonStartGuide],
  },
  goodplace: {
    accounts: [commonAccountsGuide],
    agent: [commonAgentGuide],
    contracts: [goodplaceContractsGuide],
    customers: [goodplaceCustomersGuide],
    dashboard: [goodplaceDashboardGuide],
    faq: [commonFaqGuide, goodplaceFaqGuide],
    flow: [goodplaceFlowGuide],
    'follow-up': [commonFollowUpGuide],
    glossary: [commonGlossaryGuide, goodplaceGlossaryGuide],
    income: [goodplaceIncomeGuide],
    listings: [goodplaceListingsGuide],
    meetings: [goodplaceMeetingsGuide],
    notifications: [commonNotificationsGuide, goodplaceNotificationsGuide],
    schedule: [goodplaceScheduleGuide],
    start: [commonStartGuide],
  },
};

// ---------------------------------------------------------------- 목차

export type GuideTocGroup = {
  /** 묶음 머리. null이면 머리 없이 항목만 */
  title: string | null;
  slugs: GuideSlug[];
};

/** 서비스별 목차 순서 (기획 문서 3절). 화면별 설명은 ADMIN_MENUS 순서를 따른다. */
export const GUIDE_TOC: Record<AdminService, GuideTocGroup[]> = {
  choidolsang: [
    { slugs: ['start', 'flow'], title: null },
    {
      slugs: [
        'dashboard',
        'schedule',
        'inquiries',
        'reservations',
        'agent',
        'portfolio',
        'concepts',
        'sales',
        'follow-up',
      ],
      title: '화면별 설명',
    },
    { slugs: ['notifications', 'accounts', 'glossary', 'faq'], title: '도움' },
  ],
  goodplace: [
    { slugs: ['start', 'flow'], title: null },
    {
      slugs: [
        'dashboard',
        'schedule',
        'listings',
        'meetings',
        'contracts',
        'customers',
        'income',
        'agent',
        'follow-up',
      ],
      title: '화면별 설명',
    },
    { slugs: ['notifications', 'accounts', 'glossary', 'faq'], title: '도움' },
  ],
};

/**
 * 목차에는 없지만 주소로 열리는 글. 메뉴에서 숨긴 화면(ADR-0028)의 도움말 버튼이 이 글을 연다.
 * 앞뒤 글 이동에는 나오지 않는다.
 */
const GUIDE_UNLISTED_SLUGS: Record<AdminService, GuideSlug[]> = {
  choidolsang: [],
  goodplace: [],
};

/** 설명서 첫 글 */
export const GUIDE_FIRST_SLUG: GuideSlug = 'start';

/** 빈 화면·준비 중 화면 메뉴 (ADR-0018 결정 5). 도움말이 없고 '메뉴 한눈에 보기'에 한 줄만 둔다. */
const PREPARING_MENU_HREFS: Record<AdminService, string[]> = {
  choidolsang: ['/choidolsang/marketing'],
  goodplace: ['/goodplace/ads'],
};

// ---------------------------------------------------------------- 화면 경로 → (글, 절)

type GuideRoute = {
  /** Next 폴더 모양 경로. [code]·[id]는 한 칸 아무 값과 맞는다. 쿼리는 보지 않는다. */
  path: string;
  slug: GuideSlug;
  screen: GuideScreen;
};

const GUIDE_ROUTES: Record<AdminService, GuideRoute[]> = {
  choidolsang: [
    { path: '/choidolsang/dashboard', screen: 'main', slug: 'dashboard' },
    { path: '/choidolsang/schedule', screen: 'main', slug: 'schedule' },
    { path: '/choidolsang/schedule/new', screen: 'form', slug: 'schedule' },
    { path: '/choidolsang/inquiries', screen: 'list', slug: 'inquiries' },
    { path: '/choidolsang/inquiries/new', screen: 'form', slug: 'inquiries' },
    { path: '/choidolsang/inquiries/[code]', screen: 'detail', slug: 'inquiries' },
    { path: '/choidolsang/inquiries/[code]/edit', screen: 'form', slug: 'inquiries' },
    { path: '/choidolsang/reservations', screen: 'list', slug: 'reservations' },
    { path: '/choidolsang/reservations/new', screen: 'form', slug: 'reservations' },
    { path: '/choidolsang/reservations/[code]', screen: 'detail', slug: 'reservations' },
    { path: '/choidolsang/reservations/[code]/edit', screen: 'form', slug: 'reservations' },
    { path: '/choidolsang/concepts', screen: 'list', slug: 'concepts' },
    { path: '/choidolsang/concepts/new', screen: 'form', slug: 'concepts' },
    { path: '/choidolsang/concepts/[id]', screen: 'detail', slug: 'concepts' },
    { path: '/choidolsang/concepts/[id]/edit', screen: 'form', slug: 'concepts' },
    { path: '/choidolsang/agent', screen: 'main', slug: 'agent' },
    { path: '/choidolsang/portfolio', screen: 'list', slug: 'portfolio' },
    { path: '/choidolsang/portfolio/[slotKey]', screen: 'detail', slug: 'portfolio' },
    { path: '/choidolsang/sales', screen: 'main', slug: 'sales' },
    { path: '/choidolsang/follow-up', screen: 'list', slug: 'follow-up' },
    { path: '/choidolsang/follow-up/new', screen: 'form', slug: 'follow-up' },
    { path: '/choidolsang/follow-up/[id]', screen: 'detail', slug: 'follow-up' },
    { path: '/choidolsang/accounts', screen: 'list', slug: 'accounts' },
    { path: '/choidolsang/accounts/new', screen: 'form', slug: 'accounts' },
    { path: '/choidolsang/accounts/[id]', screen: 'detail', slug: 'accounts' },
  ],
  goodplace: [
    { path: '/goodplace/dashboard', screen: 'main', slug: 'dashboard' },
    { path: '/goodplace/schedule', screen: 'main', slug: 'schedule' },
    { path: '/goodplace/listings', screen: 'list', slug: 'listings' },
    { path: '/goodplace/listings/new', screen: 'form', slug: 'listings' },
    { path: '/goodplace/listings/[code]', screen: 'detail', slug: 'listings' },
    { path: '/goodplace/listings/[code]/edit', screen: 'form', slug: 'listings' },
    { path: '/goodplace/meetings', screen: 'list', slug: 'meetings' },
    { path: '/goodplace/meetings/new', screen: 'form', slug: 'meetings' },
    { path: '/goodplace/meetings/[code]', screen: 'detail', slug: 'meetings' },
    { path: '/goodplace/meetings/[code]/edit', screen: 'form', slug: 'meetings' },
    { path: '/goodplace/contracts', screen: 'list', slug: 'contracts' },
    { path: '/goodplace/contracts/new', screen: 'form', slug: 'contracts' },
    { path: '/goodplace/contracts/[id]', screen: 'detail', slug: 'contracts' },
    { path: '/goodplace/contracts/[id]/edit', screen: 'form', slug: 'contracts' },
    { path: '/goodplace/customers', screen: 'list', slug: 'customers' },
    { path: '/goodplace/customers/new', screen: 'form', slug: 'customers' },
    { path: '/goodplace/customers/[code]', screen: 'detail', slug: 'customers' },
    { path: '/goodplace/customers/[code]/edit', screen: 'form', slug: 'customers' },
    { path: '/goodplace/income', screen: 'main', slug: 'income' },
    { path: '/goodplace/agent', screen: 'main', slug: 'agent' },
    { path: '/goodplace/follow-up', screen: 'list', slug: 'follow-up' },
    { path: '/goodplace/follow-up/new', screen: 'form', slug: 'follow-up' },
    { path: '/goodplace/follow-up/[id]', screen: 'detail', slug: 'follow-up' },
    { path: '/goodplace/accounts', screen: 'list', slug: 'accounts' },
    { path: '/goodplace/accounts/new', screen: 'form', slug: 'accounts' },
    { path: '/goodplace/accounts/[id]', screen: 'detail', slug: 'accounts' },
  ],
};

// ---------------------------------------------------------------- 꺼내 쓰기

export type GuideArticleSection = GuideSection & {
  /** 소제목 앵커 (#소제목). 한 글 안에서 겹치지 않는다. */
  anchor: string;
};

export type GuideArticle = {
  slug: GuideSlug;
  title: string;
  intro: string;
  sections: GuideArticleSection[];
  checkedOn: string;
  /** 메뉴 글이면 그 메뉴 (ADMIN_MENUS). '{메뉴} 화면 열기'와 도움말 버튼 이름에 쓴다. */
  menu: AdminMenuItem | null;
};

/** 소제목 → 앵커. 한글은 그대로 두고 띄어쓰기·문장부호를 '-' 하나로 바꾼다. */
export function guideAnchor(title: string): string {
  return title
    .trim()
    .replace(/[\s·,.()/:?!「」`]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function findMenu(service: AdminService, slug: GuideSlug): AdminMenuItem | null {
  return ADMIN_MENUS[service].find((item) => item.href === `/${service}/${slug}`) ?? null;
}

function buildArticle(service: AdminService, slug: GuideSlug): GuideArticle | null {
  const parts = ARTICLE_PARTS[service][slug];

  if (!parts || parts.length === 0) {
    return null;
  }

  const used = new Set<string>();
  const sections = parts
    .flatMap((part) => part.sections)
    .map((section) => {
      const base = guideAnchor(section.title);
      let anchor = base;
      let suffix = 2;

      while (used.has(anchor)) {
        anchor = `${base}-${suffix}`;
        suffix += 1;
      }

      used.add(anchor);
      return { ...section, anchor };
    });

  return {
    checkedOn: parts
      .map((part) => part.checkedOn)
      .sort()
      .at(-1) as string,
    intro: parts[0].intro,
    menu: findMenu(service, slug),
    sections,
    slug,
    title: parts[0].title,
  };
}

const articleCache = new Map<string, GuideArticle | null>();

/** 서비스 설명서의 글 하나. 목차에도, 목차 밖 글(GUIDE_UNLISTED_SLUGS)에도 없는 주소면 null */
export function getGuideArticle(service: AdminService, slug: string): GuideArticle | null {
  const key = `${service}/${slug}`;

  if (!articleCache.has(key)) {
    const known =
      getGuideSlugs(service).includes(slug as GuideSlug) ||
      GUIDE_UNLISTED_SLUGS[service].includes(slug as GuideSlug);
    articleCache.set(key, known ? buildArticle(service, slug as GuideSlug) : null);
  }

  return articleCache.get(key) ?? null;
}

/** 목차 순서대로 펼친 글 주소 */
export function getGuideSlugs(service: AdminService): GuideSlug[] {
  return GUIDE_TOC[service].flatMap((group) => group.slugs);
}

/** 설명서 글 주소. anchor가 있으면 #소제목을 붙인다. */
export function guideHref(service: AdminService, slug: GuideSlug, anchor?: string): string {
  return `/${service}/guide/${slug}${anchor ? `#${anchor}` : ''}`;
}

/** 설명서 페이지 주소인지 (사이드 메뉴 '사용 설명서' 알약) */
export function isGuidePath(service: AdminService, pathname: string): boolean {
  const base = `/${service}/guide`;
  return pathname === base || pathname.startsWith(`${base}/`);
}

export type GuideMatch = {
  article: GuideArticle;
  section: GuideArticleSection;
  menu: AdminMenuItem;
};

function matchScore(pattern: string, pathname: string): number | null {
  const patternParts = pattern.split('/');
  const pathParts = pathname.replace(/\/+$/, '').split('/');

  if (patternParts.length !== pathParts.length) {
    return null;
  }

  let score = 0;

  for (const [index, part] of patternParts.entries()) {
    if (part.startsWith('[') && part.endsWith(']')) {
      if (!pathParts[index]) {
        return null;
      }
    } else if (part === pathParts[index]) {
      score += 1;
    } else {
      return null;
    }
  }

  return score;
}

/**
 * 지금 주소(쿼리 없이)에 맞는 글과 절. 고정 글자(new)가 [code]·[id]보다 먼저 맞는다.
 * 없으면 null (도움말 버튼을 숨긴다).
 */
export function findGuideForPath(service: AdminService, pathname: string): GuideMatch | null {
  let best: { route: GuideRoute; score: number } | null = null;

  for (const route of GUIDE_ROUTES[service]) {
    const score = matchScore(route.path, pathname);

    if (score !== null && (best === null || score > best.score)) {
      best = { route, score };
    }
  }

  if (!best) {
    return null;
  }

  const article = getGuideArticle(service, best.route.slug);
  const section = article?.sections.find((item) => item.screen === best.route.screen);

  if (!article?.menu || !section) {
    return null;
  }

  return { article, menu: article.menu, section };
}

export type GuideMenuOverview = {
  /** 설명 글이 있는 메뉴: 이름, 설명서 주소, 한 줄 소개 */
  items: { label: string; href: string; intro: string }[];
  /** 준비 중인 메뉴 이름 */
  preparing: string[];
  /** 메뉴는 있지만 설명 글을 아직 쓰지 않은 메뉴 이름 */
  pending: string[];
};

/** '시작하기 > 메뉴 한눈에 보기' 목록. ADMIN_MENUS 순서, 숨긴 메뉴(hidden)는 뺀다 */
export function getGuideMenuOverview(service: AdminService): GuideMenuOverview {
  const overview: GuideMenuOverview = { items: [], pending: [], preparing: [] };
  const slugs = getGuideSlugs(service);

  for (const menu of ADMIN_MENUS[service]) {
    if (menu.hidden) {
      continue;
    }

    if (PREPARING_MENU_HREFS[service].includes(menu.href)) {
      overview.preparing.push(menu.label);
      continue;
    }

    const slug = slugs.find((item) => `/${service}/${item}` === menu.href);
    const article = slug ? getGuideArticle(service, slug) : null;

    if (slug && article) {
      overview.items.push({
        href: guideHref(service, slug),
        intro: article.intro,
        label: menu.label,
      });
    } else {
      overview.pending.push(menu.label);
    }
  }

  return overview;
}

/** 목차에서 앞뒤 글 */
export function getGuideNeighbors(
  service: AdminService,
  slug: GuideSlug,
): { previous: GuideArticle | null; next: GuideArticle | null } {
  const slugs = getGuideSlugs(service);
  const index = slugs.indexOf(slug);
  const previous = index > 0 ? getGuideArticle(service, slugs[index - 1]) : null;
  const next =
    index >= 0 && index < slugs.length - 1 ? getGuideArticle(service, slugs[index + 1]) : null;

  return { next, previous };
}
