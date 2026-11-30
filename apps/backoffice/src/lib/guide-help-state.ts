'use client';

import { createContext, useCallback, useId, useMemo, useRef, useState } from 'react';
import { findGuideForPath, type GuideMatch } from '@/content/guide/registry';
import type { AdminService } from '@/lib/admin-auth-api';

// 화면 도움말 열림 상태 (docs/design/backoffice-guide.md 3-3·3-4절). 버튼·패널은 components/guide-help.tsx.
// 열림 상태는 셸의 상태로만 두고 주소에 남기지 않는다. 새로 고침하면 닫힌 채로 시작한다.

export type GuideHelpValue = {
  service: AdminService;
  /** 지금 화면에 맞는 글과 절. 없으면 버튼을 숨긴다. */
  match: GuideMatch | null;
  isOpen: boolean;
  panelId: string;
  toggle: (trigger: HTMLElement) => void;
  close: (options?: { restoreFocus?: boolean }) => void;
};

/** AdminShell이 본문을 감싸 도움말 상태를 내려 준다. 제목 옆 버튼이 읽는다. */
export const GuideHelpContext = createContext<GuideHelpValue | null>(null);

/** AdminShell이 쓰는 도움말 상태. 셸은 서비스 레이아웃이라 같은 서비스 안에서 화면을 옮겨도 유지된다. */
export function useGuideHelpState(service: AdminService, pathname: string): GuideHelpValue {
  const panelId = useId();
  const match = useMemo(() => findGuideForPath(service, pathname), [service, pathname]);
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);

  // 설명이 없는 화면으로 오면 닫는다(다시 설명 있는 화면으로 가도 저절로 열리지 않게).
  if (isOpen && !match) {
    setIsOpen(false);
  }

  const close = useCallback((options?: { restoreFocus?: boolean }) => {
    setIsOpen(false);

    if (options?.restoreFocus !== false) {
      // 닫은 뒤 포커스는 제목 옆 도움말 버튼으로. 화면이 바뀌어 버튼이 새로 그려졌으면 새 버튼을 찾는다.
      // 시트(모달)가 화면에서 빠진 다음에 옮겨야 하므로 한 박자 늦춘다.
      window.setTimeout(() => {
        const trigger = triggerRef.current?.isConnected
          ? triggerRef.current
          : document.querySelector<HTMLElement>('[data-guide-help-button]');
        trigger?.focus();
      }, 0);
    }
  }, []);

  const toggle = useCallback(
    (trigger: HTMLElement) => {
      triggerRef.current = trigger;

      if (isOpen) {
        close();
      } else {
        setIsOpen(true);
      }
    },
    [close, isOpen],
  );

  return useMemo(
    () => ({ close, isOpen: isOpen && match !== null, match, panelId, service, toggle }),
    [close, isOpen, match, panelId, service, toggle],
  );
}
