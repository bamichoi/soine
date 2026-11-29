'use client';

import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { FOCUS_CLASS_NAME } from '@/lib/ui';

// 헤더·로그인 화면의 작은 아이콘 버튼 + 펼침 메뉴(role="menu") 공통 모양과 키보드 동작.
// 화면 모드 메뉴(ThemeMenu)와 서비스 전환 메뉴(ServiceSwitchMenu)가 함께 쓴다.
// 시안: docs/design/backoffice-theme.md 3절, docs/design/backoffice-dark.html (d).

/** 회색 바탕(헤더·로그인) 위 버튼이라 호버·열림 바탕은 surface. 크기(size-*)는 쓰는 쪽에서 붙인다. */
export const POPUP_MENU_BUTTON_CLASS_NAME = `grid shrink-0 cursor-pointer place-items-center rounded-[10px] text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70 aria-expanded:bg-[var(--surface)] aria-expanded:text-[var(--foreground)] ${FOCUS_CLASS_NAME}`;

/** 펼침 메뉴 판. 위치(left-0/right-0)와 너비는 쓰는 쪽에서 붙인다. */
export const POPUP_MENU_PANEL_CLASS_NAME =
  'absolute top-full z-30 mt-1.5 rounded-xl bg-[var(--surface)] p-1 shadow-(--shadow-pop)';

export const POPUP_MENU_ITEM_CLASS_NAME =
  'flex h-9 w-full cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-sm font-semibold outline-none hover:bg-[var(--background)] hover:text-[var(--foreground)] focus-visible:bg-[var(--background)] focus-visible:text-[var(--foreground)]';

/**
 * 버튼으로 여는 메뉴의 상태와 키보드 동작.
 * - 버튼: 누르면 열고 닫기, ↓로 열기
 * - 메뉴: ↑↓ 이동(끝에서 돌아감), Home·End, Esc는 닫고 버튼으로 포커스, Tab은 닫기
 * - 바깥을 누르면 닫기
 */
export function usePopupMenu(itemCount: number) {
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function focusItem(index: number) {
    if (itemCount === 0) {
      return;
    }

    itemRefs.current[(index + itemCount) % itemCount]?.focus();
  }

  /** 열고 focusIndex 항목에 포커스를 둔다(없으면 첫 항목). */
  function open(focusIndex = 0) {
    setIsOpen(true);
    requestAnimationFrame(() => focusItem(Math.max(focusIndex, 0)));
  }

  function close(returnFocus: boolean) {
    setIsOpen(false);

    if (returnFocus) {
      buttonRef.current?.focus();
    }
  }

  // 열려 있는 동안 바깥을 누르면 닫는다.
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  function handleButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>, focusIndex = 0) {
    if (event.key === 'ArrowDown' && !isOpen) {
      event.preventDefault();
      open(focusIndex);
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(index + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(itemCount - 1);
        break;
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'Tab':
        close(false);
        break;
    }
  }

  function setItemRef(index: number) {
    return (element: HTMLButtonElement | null) => {
      itemRefs.current[index] = element;
    };
  }

  return {
    buttonRef,
    close,
    containerRef,
    handleButtonKeyDown,
    handleMenuKeyDown,
    isOpen,
    menuId,
    open,
    setItemRef,
  };
}
