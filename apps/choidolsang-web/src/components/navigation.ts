// 사이트 메뉴. 메뉴 이름은 영어(브랜드 톤), 메뉴 덮개에서만 한국어 이름을 곁들인다 (명세 1절).
export type NavItem = {
  href: string;
  label: string;
  koreanLabel: string;
};

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Home', koreanLabel: '홈' },
  { href: '/about', label: 'About', koreanLabel: '소개' },
  { href: '/archive', label: 'Archive', koreanLabel: '작업' },
  { href: '/concepts', label: 'Concepts', koreanLabel: '돌상 컨셉' },
  { href: '/contact', label: 'Contact', koreanLabel: '문의' },
];

/** 지금 페이지 링크인지. 홈은 정확히 같을 때만, 나머지는 하위 경로까지 (`/concepts/백자` → Concepts). */
export function isCurrentPath(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** 사진 위에서 시작하는 영역에 다는 표시. 헤더가 이 영역 위에 있는 동안 흰 글자가 된다. */
export const HEADER_PHOTO_ATTR = 'data-header-photo';
