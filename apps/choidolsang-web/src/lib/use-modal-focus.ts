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
  /** 그 밖의 키 처리 (크게 보기의 ←/→ 등) */
  onKeyDown?: (event: KeyboardEvent) => void;
};

/**
 * 덮개(메뉴·크게 보기) 공통 접근성 동작.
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

    function handleKeyDown(event: KeyboardEvent) {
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
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [open, containerRef, initialFocusRef]);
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
