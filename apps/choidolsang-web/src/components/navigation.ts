// 사이트 메뉴. 메뉴 이름은 영어(브랜드 톤). 2026-12-17부터 한국어 병기는 하지 않는다.
export type NavItem = {
  href: string;
  label: string;
};

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About' },
  { href: '/archive', label: 'Archive' },
  { href: '/concepts', label: 'Concepts' },
  { href: '/contact', label: 'Contact' },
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
