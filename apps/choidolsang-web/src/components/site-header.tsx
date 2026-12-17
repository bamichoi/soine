'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { WORDMARK } from '@/content/site';
import { MenuOverlay } from './menu-overlay';
import { HEADER_PHOTO_ATTR, isCurrentPath } from './navigation';

type HeaderMode = 'photo' | 'top' | 'solid';

const HEADER_LINKS = [
  { href: '/archive', label: 'Archive', mobile: false },
  { href: '/concepts', label: 'Concepts', mobile: false },
  { href: '/contact', label: 'Contact', mobile: true },
];

/** 헤더 색 상태 (명세 2-1): 사진 위 / 바탕 위 맨 위 / 스크롤 후 */
function readHeaderMode(header: HTMLElement | null): HeaderMode {
  const headerHeight = header?.offsetHeight ?? 56;
  const photo = document.querySelector(`[${HEADER_PHOTO_ATTR}]`);
  if (photo && photo.getBoundingClientRect().bottom > headerHeight) {
    return 'photo';
  }
  return window.scrollY > 10 ? 'solid' : 'top';
}

const MODE_CLASS: Record<HeaderMode, string> = {
  photo: 'text-on-photo',
  top: 'text-ink',
  solid: 'bg-paper/92 text-ink backdrop-blur-[6px]',
};

export function SiteHeader() {
  const pathname = usePathname();
  const [mode, setMode] = useState<HeaderMode>('top');
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuId = useId();
  const isHome = pathname === '/';

  // biome-ignore lint/correctness/useExhaustiveDependencies: 페이지가 바뀌면 사진 영역을 다시 찾는다
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setMode(readHeaderMode(headerRef.current)));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [pathname]);

  // 링크로 페이지가 바뀌면 메뉴를 닫는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname 변화가 신호다
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <>
      <header
        ref={headerRef}
        className={`fixed inset-x-0 top-0 z-30 flex h-(--header-h) items-center justify-between px-(--gutter) transition-[background-color,color] duration-200 ${MODE_CLASS[mode]}`}
      >
        {mode === 'photo' ? (
          // 사진 위 글자 대비를 위한 얇은 그늘 (위→아래 rgba(20,18,15,.25)→0, 120px)
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[120px] bg-linear-to-b from-[rgba(20,18,15,0.25)] to-transparent"
          />
        ) : null}
        <div className="flex min-w-0 items-center gap-6">
          <button
            type="button"
            className="caps-label inline-flex min-h-11 items-center"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen(true)}
          >
            Menu
          </button>
          {isHome ? null : (
            <Link
              href="/"
              className="hidden min-h-11 items-center font-serif text-lg tracking-[0.02em] md:inline-flex"
            >
              {WORDMARK}
            </Link>
          )}
        </div>
        <nav aria-label="주요 메뉴" className="caps-label flex gap-6">
          {HEADER_LINKS.map((link) => {
            const current = isCurrentPath(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`min-h-11 items-center ${link.mobile ? 'inline-flex' : 'hidden md:inline-flex'} ${current ? 'underline underline-offset-4' : ''}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <MenuOverlay
        id={menuId}
        open={menuOpen}
        pathname={pathname}
        onClose={() => setMenuOpen(false)}
      />
    </>
  );
}
