'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { MenuOverlay } from './menu-overlay';
import { HEADER_LINKS, HEADER_PHOTO_ATTR, isCurrentPath } from './navigation';

type HeaderMode = 'photo' | 'top' | 'solid';

/**
 * 브랜드 로고: 선만 불투명한 투명 PNG(둘레 여백을 잘라냄)를 마스크로 써서 헤더 글자색을 따라간다.
 * 사진 위에서는 흰색, 흰 바탕에서는 검정이고 헤더 글자와 함께 0.3s로 바뀐다.
 */
const LOGO_STYLE: CSSProperties = {
  maskImage: 'url(/images/brand/logo.png)',
  maskSize: 'contain',
  maskRepeat: 'no-repeat',
  maskPosition: 'center',
};

/** 헤더 색 상태 (명세 2-1): 사진 위(흰 글자) / 바탕 위 맨 위(투명) / 스크롤 후(흰 바탕) */
function readHeaderMode(header: HTMLElement | null): HeaderMode {
  const headerHeight = header?.offsetHeight ?? 60;
  const photo = document.querySelector(`[${HEADER_PHOTO_ATTR}]`);
  if (photo && photo.getBoundingClientRect().bottom > headerHeight) {
    return 'photo';
  }
  return window.scrollY > 10 ? 'solid' : 'top';
}

const MODE_CLASS: Record<HeaderMode, string> = {
  photo: 'text-on-photo',
  top: 'text-ink',
  solid: 'bg-paper text-ink',
};

export function SiteHeader() {
  const pathname = usePathname();
  const [mode, setMode] = useState<HeaderMode>('top');
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuId = useId();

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
        className={`fixed inset-x-0 top-0 z-30 flex h-(--header-h) items-center justify-between px-(--gutter) py-[17px] transition-[background-color,color] duration-300 ${MODE_CLASS[mode]}`}
      >
        {mode === 'photo' ? (
          // 사진 위 글자 대비를 위한 얇은 그늘 (위→아래 rgba(0,0,0,.25)→0, 120px)
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[120px] bg-linear-to-b from-[rgba(0,0,0,0.25)] to-transparent"
          />
        ) : null}
        <button
          type="button"
          className="caps-label inline-flex min-h-11 items-center"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen(true)}
        >
          Menu
        </button>
        {/* 가운데 로고 = 홈 링크 (원본 513×376). 홈은 아래 큰 워드마크가 있어 숨긴다 */}
        {pathname === '/' ? null : (
          <Link
            href="/"
            aria-label="초이돌상 홈"
            className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center"
          >
            <span
              aria-hidden="true"
              className="block aspect-[513/376] h-[38px] bg-current"
              style={LOGO_STYLE}
            />
          </Link>
        )}
        <nav aria-label="주요 메뉴" className="caps-label -mr-[10px] flex">
          {HEADER_LINKS.map((link) => {
            const current = isCurrentPath(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`min-h-11 items-center px-[10px] ${link.mobile ? 'inline-flex' : 'hidden md:inline-flex'}`}
              >
                <span className="link-underline">{link.label}</span>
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
