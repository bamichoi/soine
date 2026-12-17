'use client';

import { type RefObject, useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

type ModalFocusOptions = {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  /** 열릴 때 포커스를 줄 요소 */
  initialFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** 그 밖의 키 처리 */
  onKeyDown?: (event: KeyboardEvent) => void;
};

/**
 * 덮개(메뉴 서랍) 접근성 동작.
 * 열리면 지정 요소에 포커스, Tab은 덮개 안에서만 돌고, Esc로 닫고, 닫히면 연 요소로 포커스를 돌려준다.
 * 열린 동안 본문 스크롤을 잠근다.
 */
export function useModalFocus({
  open,
  containerRef,
  initialFocusRef,
  onClose,
  onKeyDown,
}: ModalFocusOptions) {
  const handlersRef = useRef({ onClose, onKeyDown });
  handlersRef.current = { onClose, onKeyDown };

  useEffect(() => {
    if (!open) {
      return;
    }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    initialFocusRef.current?.focus();
    // 마지막 조작이 마우스·터치였는지. 닫힌 뒤 포커스를 돌려줄 때 테두리를 그릴지 정한다.
    let byPointer = true;
    const markPointer = () => {
      byPointer = true;
    };

    function handleKeyDown(event: KeyboardEvent) {
      byPointer = false;
      if (event.key === 'Escape') {
        event.preventDefault();
        handlersRef.current.onClose();
        return;
      }
      if (event.key === 'Tab') {
        trapTab(event, containerRef.current);
        return;
      }
      handlersRef.current.onKeyDown?.(event);
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', markPointer, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', markPointer, true);
      document.body.style.overflow = previousOverflow;
      if (opener) {
        restoreFocus(opener, byPointer);
      }
    };
  }, [open, containerRef, initialFocusRef]);
}

/** 데이터 표시: 마우스로 닫은 뒤 돌려받은 포커스. 이 동안은 :focus-visible 테두리를 그리지 않는다. */
const POINTER_FOCUS_ATTR = 'data-pointer-focus';

/**
 * 연 요소로 포커스를 돌려준다. 키보드로 닫았으면 테두리를 보이고,
 * 마우스·터치로 닫았으면 브라우저가 스크립트 포커스에 테두리를 그려도 감춘다(다음 키 입력이나 포커스 이동 때 풀린다).
 */
function restoreFocus(opener: HTMLElement, byPointer: boolean) {
  if (byPointer) {
    opener.setAttribute(POINTER_FOCUS_ATTR, '');
    const clear = () => {
      opener.removeAttribute(POINTER_FOCUS_ATTR);
      opener.removeEventListener('blur', clear);
      document.removeEventListener('keydown', clear);
    };
    opener.addEventListener('blur', clear);
    document.addEventListener('keydown', clear);
  }
  // focusVisible은 아직 TS DOM 타입에 없어 넓혀 넘긴다(지원하지 않는 브라우저는 무시한다).
  opener.focus({ preventScroll: true, focusVisible: !byPointer } as FocusOptions);
}

function trapTab(event: KeyboardEvent, container: HTMLElement | null) {
  if (!container) {
    return;
  }
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const outside = !(active instanceof Node && container.contains(active));
  if (event.shiftKey && (active === first || outside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault();
    first.focus();
  }
}
