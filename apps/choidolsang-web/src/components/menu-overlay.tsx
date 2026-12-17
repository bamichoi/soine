'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { EXTERNAL_LINKS } from '@/content/site';
import { useModalFocus } from '@/lib/use-modal-focus';
import { ExternalTextLink } from './external-links';
import {
  isCurrentPath,
  isNavGroup,
  MENU_SECTIONS,
  type NavEntry,
  type NavGroup,
  type NavLink,
} from './navigation';

type MenuOverlayProps = {
  id: string;
  open: boolean;
  pathname: string;
  onClose: () => void;
};

/** 메뉴 끝 작은 묶음(외부 링크). 주소가 빈 링크는 뺀다. */
const EXTERNAL_ITEMS = [
  { href: EXTERNAL_LINKS.instagram, label: 'Instagram', srLabel: '인스타그램' },
  { href: EXTERNAL_LINKS.kakaoChannel, label: 'KakaoTalk', srLabel: '카카오톡 채널로 문의' },
].filter((item) => item.href !== '');

/** 메뉴 항목 한 줄: 15px, 위아래 3px (줄 높이 약 24px) */
const ITEM = 'py-[3px] text-[15px] leading-[normal]';

type MenuLinkProps = {
  link: NavLink;
  pathname: string;
  onClose: () => void;
};

function MenuLink({ link, pathname, onClose }: MenuLinkProps) {
  const current = isCurrentPath(pathname, link.href);
  return (
    <Link
      href={link.href}
      onClick={onClose}
      aria-current={current ? 'page' : undefined}
      className={`block ${ITEM}`}
    >
      <span className="link-underline">{link.label}</span>
    </Link>
  );
}

type MenuGroupProps = {
  group: NavGroup;
  pathname: string;
  onClose: () => void;
};

/** 묶음 이름(Community)은 글자로만 두고, 아래 링크를 8px 들여 항상 보인다. */
function MenuGroup({ group, pathname, onClose }: MenuGroupProps) {
  return (
    <>
      <p className={ITEM}>{group.label}</p>
      <ul aria-label={group.label} className="pl-2">
        {group.children.map((child) => (
          <li key={child.href}>
            <MenuLink link={child} pathname={pathname} onClose={onClose} />
          </li>
        ))}
      </ul>
    </>
  );
}

type MenuEntryProps = {
  entry: NavEntry;
  pathname: string;
  onClose: () => void;
};

function MenuEntry({ entry, pathname, onClose }: MenuEntryProps) {
  if (isNavGroup(entry)) {
    return <MenuGroup group={entry} pathname={pathname} onClose={onClose} />;
  }
  return <MenuLink link={entry} pathname={pathname} onClose={onClose} />;
}

/**
 * 왼쪽에서 나오는 메뉴 서랍 (명세 2-2 → 10-2).
 * 서랍은 0.8s로 미끄러져 나오고, 바깥은 흐림 + 어두운 반투명 덮개(1s)이며 누르면 닫힌다.
 */
export function MenuOverlay({ id, open, pathname, onClose }: MenuOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus({ open, containerRef, initialFocusRef: closeRef, onClose });

  return (
    <div
      ref={containerRef}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-label="메뉴"
      inert={!open}
      className={`fixed inset-0 z-40 transition-[visibility] duration-1000 ${open ? 'visible' : 'invisible'}`}
    >
      {/* 키보드는 Close 버튼과 Esc로 닫는다. 덮개 누르기는 마우스·터치용 보조 동작이다. */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 backdrop-blur-[7.5px] transition-opacity duration-1000 ease-[ease] ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      {/* 닫혀 있을 땐 서랍 폭 + 1px 만큼 왼쪽 밖(참고: left -321px → 0) */}
      <div
        className={`absolute inset-y-0 left-0 h-dvh w-[min(320px,80vw)] overflow-y-auto bg-paper px-10 pt-20 pb-15 text-ink transition-transform duration-800 ease-[ease] ${open ? 'translate-x-0' : '-translate-x-[calc(100%+1px)]'}`}
      >
        {/* 헤더 MENU와 같은 자리에 CLOSE */}
        <button
          ref={closeRef}
          type="button"
          className="caps-label absolute top-0 left-(--gutter) inline-flex h-(--header-h) items-center"
          onClick={onClose}
        >
          Close
        </button>
        <nav aria-label="사이트 메뉴">
          {MENU_SECTIONS.map((section, index) => (
            <ul
              key={section.map((entry) => entry.label).join('-')}
              className={index > 0 ? 'mt-[25px]' : ''}
            >
              {section.map((entry) => (
                <li key={entry.label}>
                  <MenuEntry entry={entry} pathname={pathname} onClose={onClose} />
                </li>
              ))}
            </ul>
          ))}
        </nav>
        {EXTERNAL_ITEMS.length > 0 ? (
          <ul className="mt-10 text-[12px] uppercase">
            {EXTERNAL_ITEMS.map((item) => (
              <li key={item.label}>
                <ExternalTextLink href={item.href} label={item.srLabel} className="block py-[3px]">
                  <span className="link-underline">{item.label}</span>
                </ExternalTextLink>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
