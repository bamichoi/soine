// 사이트 메뉴. 메뉴 이름은 영어(브랜드 톤). 2026-12-17부터 한국어 병기는 하지 않는다.
export type NavLink = {
  href: string;
  label: string;
};

/** 링크 묶음 (명세 10-2: Community 아래 Notice·Contact, 접고 펴기 없음) */
export type NavGroup = {
  label: string;
  children: NavLink[];
};

export type NavEntry = NavLink | NavGroup;

export function isNavGroup(entry: NavEntry): entry is NavGroup {
  return 'children' in entry;
}

/** 왼쪽 서랍 메뉴. 바깥 배열 하나가 한 묶음이고, 묶음 사이는 25px 띄운다. */
export const MENU_SECTIONS: NavEntry[][] = [
  [{ href: '/concepts', label: 'Concepts' }],
  [
    { href: '/about', label: 'About' },
    { href: '/archive', label: 'Archive' },
    {
      label: 'Community',
      children: [
        { href: '/notice', label: 'Notice' },
        { href: '/contact', label: 'Contact' },
      ],
    },
  ],
];

/** 헤더 오른쪽 링크. mobile이 false면 데스크톱에서만 보인다. */
export const HEADER_LINKS: (NavLink & { mobile: boolean })[] = [
  { href: '/archive', label: 'Archive', mobile: false },
  { href: '/contact', label: 'Contact', mobile: true },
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
