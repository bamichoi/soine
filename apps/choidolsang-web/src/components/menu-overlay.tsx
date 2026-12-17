'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { EXTERNAL_LINKS, WORDMARK } from '@/content/site';
import { useModalFocus } from '@/lib/use-modal-focus';
import { ExternalTextLink } from './external-links';
import { isCurrentPath, NAV_ITEMS } from './navigation';

type MenuOverlayProps = {
  id: string;
  open: boolean;
  pathname: string;
  onClose: () => void;
};

/** 화면 전체 메뉴 덮개 (명세 2-2) */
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
      className={`fixed inset-0 z-40 grid grid-rows-[var(--header-h)_1fr_auto] bg-paper px-(--gutter) text-ink transition-[opacity,visibility] duration-250 ${open ? 'visible opacity-100' : 'invisible opacity-0'}`}
    >
      <div className="flex items-center justify-between">
        <button
          ref={closeRef}
          type="button"
          className="caps-label inline-flex min-h-11 items-center"
          onClick={onClose}
        >
          Close
        </button>
        <Link
          href="/"
          onClick={onClose}
          className="inline-flex min-h-11 items-center font-serif text-lg"
        >
          {WORDMARK}
        </Link>
      </div>
      <ul className="self-center">
        {NAV_ITEMS.map((item) => {
          const current = isCurrentPath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onClose}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex items-baseline gap-3.5 py-1.5 font-serif text-[clamp(40px,9vw,88px)] leading-[1.05] hover:italic ${current ? 'italic' : ''}`}
              >
                {item.label}
                <small className="font-sans text-[13px] not-italic text-muted">
                  {item.koreanLabel}
                </small>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="caps-label flex flex-wrap justify-between gap-4 py-6">
        <ExternalTextLink
          href={EXTERNAL_LINKS.instagram}
          label="인스타그램"
          className="inline-flex min-h-11 items-center"
        >
          Instagram ↗
        </ExternalTextLink>
        <ExternalTextLink
          href={EXTERNAL_LINKS.kakaoChannel}
          label="카카오톡 채널로 문의"
          className="inline-flex min-h-11 items-center"
        >
          KakaoTalk ↗
        </ExternalTextLink>
      </div>
    </div>
  );
}
