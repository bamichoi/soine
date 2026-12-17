'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { EXTERNAL_LINKS } from '@/content/site';
import { useModalFocus } from '@/lib/use-modal-focus';
import { ExternalTextLink } from './external-links';
import { isCurrentPath, NAV_ITEMS } from './navigation';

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

/**
 * 왼쪽에서 나오는 메뉴 서랍 (2026-12-17 변경, 명세 2-2).
 * 서랍 밖은 흐림 + 어두운 반투명 덮개이고, 누르면 닫힌다.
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
      className={`fixed inset-0 z-40 transition-[visibility] duration-300 ${open ? 'visible' : 'invisible'}`}
    >
      {/* 키보드는 Close 버튼과 Esc로 닫는다. 덮개 누르기는 마우스·터치용 보조 동작이다. */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`absolute inset-0 bg-black/40 backdrop-blur-[6px] transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        className={`absolute inset-y-0 left-0 h-dvh w-[min(320px,80vw)] overflow-y-auto bg-paper px-10 pt-20 pb-15 text-ink transition-transform duration-300 ${open ? 'translate-x-0' : '-translate-x-full'}`}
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
          <ul>
            {NAV_ITEMS.map((item) => {
              const current = isCurrentPath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    aria-current={current ? 'page' : undefined}
                    className="inline-block text-base leading-6"
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {EXTERNAL_ITEMS.length > 0 ? (
          <ul className="caps-label mt-6 leading-6">
            {EXTERNAL_ITEMS.map((item) => (
              <li key={item.label}>
                <ExternalTextLink href={item.href} label={item.srLabel} className="inline-block">
                  {item.label}
                </ExternalTextLink>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
