'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import type { AdminService } from '@/lib/admin-auth-api';
import {
  type AdminNotification,
  type AdminNotificationList,
  formatRelativeTime,
  isInternalPath,
  listNotifications,
  NOTIFICATION_REF_LABELS,
  NOTIFICATIONS_REFRESH_EVENT,
  readAllNotifications,
  readNotification,
} from '@/lib/admin-notifications';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME, TEXT_BUTTON_CLASS_NAME } from '@/lib/ui';

// 헤더 알림 종과 알림 창 (ADR-0013).
// 오른쪽 위 둥근 카드: 머리줄 '알림' · '모두 읽음', 아래 항목마다 제목 / 설명 / 상대 시간.
// 모바일은 서랍 대신 헤더에 그대로 두고 창을 화면 폭에 맞춘다.

/** 주기적으로 다시 불러오는 간격 */
const REFRESH_INTERVAL_MS = 60 * 1000;

// 회색 바탕(헤더) 위 아이콘 버튼. 모바일은 햄버거와 같은 40px, 데스크톱은 화면 모드와 같은 32px.
const BUTTON_CLASS_NAME = `relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-[10px] text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)] active:bg-[var(--line)]/70 aria-expanded:bg-[var(--surface)] aria-expanded:text-[var(--foreground)] md:size-8 ${FOCUS_CLASS_NAME}`;

const PANEL_CLASS_NAME =
  'fixed inset-x-2 top-[60px] z-30 flex max-h-[calc(100dvh-72px)] flex-col rounded-[20px] bg-[var(--surface)] shadow-(--shadow-pop) md:absolute md:inset-x-auto md:top-full md:right-0 md:mt-2 md:max-h-[min(560px,calc(100dvh-88px))] md:w-[380px]';

// 창 맨 아래 '내 푸시 알림 설정' 줄 → 내 계정 상세의 받을 서비스(#push, ADR-0027 6-3). 목록과 따로 늘 보인다.
// 이 기기 켜기·끄기는 헤더 내 이름 메뉴(모바일은 서랍 아래 내 이름 칸)에 있다.
const PUSH_ENTRY_CLASS_NAME = `flex h-11 w-full cursor-pointer items-center gap-2 rounded-[14px] px-3.5 text-[13px] font-semibold text-[var(--muted)] transition hover:bg-[var(--background)] hover:text-[var(--foreground)] active:bg-[var(--line)]/50 ${FOCUS_CLASS_NAME}`;

const ITEM_CLASS_NAME = `block cursor-pointer rounded-[14px] px-3 py-3 transition hover:bg-[var(--background)] active:bg-[var(--line)]/50 ${FOCUS_CLASS_NAME}`;

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; data: AdminNotificationList };

/** 알림 한 줄: 제목 / (번호 ·) 설명 / 상대 시간. 읽지 않으면 제목 굵게 + 옅은 brand 점 */
function NotificationItemLink({
  item,
  now,
  fallbackPath,
  onSelect,
}: {
  item: AdminNotification;
  now: number;
  fallbackPath: string;
  onSelect: () => void;
}) {
  const isUnread = item.readAt === null;
  const refLabel = NOTIFICATION_REF_LABELS[item.kind];

  return (
    <Link
      className={ITEM_CLASS_NAME}
      href={isInternalPath(item.linkPath) ? item.linkPath : fallbackPath}
      onClick={onSelect}
    >
      <span className="flex items-start gap-2">
        <span
          className={`min-w-0 flex-1 text-[15px] leading-snug ${
            isUnread ? 'font-bold text-[var(--foreground)]' : 'font-semibold text-[var(--muted)]'
          }`}
        >
          {item.title}
        </span>
        {isUnread ? (
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[var(--brand)]/70">
            <span className="sr-only">읽지 않음</span>
          </span>
        ) : null}
      </span>
      <span
        className={`mt-1 block text-sm leading-snug ${
          isUnread ? 'text-[var(--foreground)]/85' : 'text-[var(--muted)]'
        }`}
      >
        {item.refCode ? (
          <>
            {refLabel ? `${refLabel} ` : null}
            <span className="font-mono text-[13px]" translate="no">
              {item.refCode}
            </span>
            {' · '}
          </>
        ) : null}
        {item.body}
      </span>
      <span className={`mt-1.5 block text-xs ${FAINT_CLASS_NAME}`}>
        <time dateTime={item.createdAt}>{formatRelativeTime(item.createdAt, now)}</time>
      </span>
    </Link>
  );
}

function formatUnreadCount(count: number): string {
  return count > 9 ? '9+' : String(count);
}

export function NotificationBell({ service, adminId }: { service: AdminService; adminId: string }) {
  const pathname = usePathname();
  const panelId = useId();
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [now, setNow] = useState(() => Date.now());

  // 실패해도 이전 목록은 그대로 둔다(처음 불러올 때만 오류를 보인다).
  const load = useCallback(async () => {
    try {
      const data = await listNotifications(service);
      setState({ data, kind: 'loaded' });
    } catch {
      setState((current) => (current.kind === 'loaded' ? current : { kind: 'error' }));
    } finally {
      setNow(Date.now());
    }
  }, [service]);

  // 처음, 화면을 옮길 때, 60초마다(창이 보일 때만), 창에 다시 돌아올 때, 처리 이벤트가 오면 다시 불러온다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname change triggers a reload.
  useEffect(() => {
    void load();
  }, [load, pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }, REFRESH_INTERVAL_MS);
    const handleRefresh = () => void load();

    window.addEventListener('focus', handleRefresh);
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleRefresh);
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, handleRefresh);
    };
  }, [load]);

  // 열려 있는 동안: 바깥을 누르거나 Tab으로 포커스가 밖에 나가면 닫고, 종 버튼에서 Esc를 눌러도 닫는다.
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function isOutside(target: EventTarget | null) {
      return !containerRef.current?.contains(target as Node);
    }

    function handlePointerDown(event: PointerEvent) {
      if (isOutside(event.target)) {
        setIsOpen(false);
      }
    }

    function handleFocusIn(event: globalThis.FocusEvent) {
      if (isOutside(event.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && document.activeElement === buttonRef.current) {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function open() {
    setIsOpen(true);
    void load();
    // 창으로 포커스를 옮긴다. 화면 읽기 프로그램은 창 이름('알림')부터 읽는다.
    requestAnimationFrame(() => panelRef.current?.focus());
  }

  function close(returnFocus: boolean) {
    setIsOpen(false);

    if (returnFocus) {
      buttonRef.current?.focus();
    }
  }

  function getItemLinks(): HTMLAnchorElement[] {
    return Array.from(listRef.current?.querySelectorAll('a') ?? []);
  }

  function focusItem(index: number) {
    const links = getItemLinks();

    if (links.length > 0) {
      links[(index + links.length) % links.length]?.focus();
    }
  }

  // Esc로 닫기, ↑↓·Home·End로 항목 사이 이동.
  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = getItemLinks().indexOf(document.activeElement as HTMLAnchorElement);

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'ArrowDown':
        event.preventDefault();
        focusItem(index + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(index < 0 ? -1 : index - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(-1);
        break;
    }
  }

  function markRead(id: string) {
    setState((current) => {
      if (current.kind !== 'loaded') {
        return current;
      }

      const target = current.data.items.find((item) => item.id === id);

      if (!target || target.readAt) {
        return current;
      }

      return {
        data: {
          items: current.data.items.map((item) =>
            item.id === id ? { ...item, readAt: new Date().toISOString() } : item,
          ),
          unreadCount: Math.max(0, current.data.unreadCount - 1),
        },
        kind: 'loaded',
      };
    });
    void readNotification(service, id).catch(() => load());
  }

  async function markAllRead() {
    const readAt = new Date().toISOString();
    setState((current) =>
      current.kind === 'loaded'
        ? {
            data: {
              items: current.data.items.map((item) => ({ ...item, readAt: item.readAt ?? readAt })),
              unreadCount: 0,
            },
            kind: 'loaded',
          }
        : current,
    );

    try {
      await readAllNotifications(service);
    } finally {
      void load();
    }
  }

  const unreadCount = state.kind === 'loaded' ? state.data.unreadCount : 0;

  return (
    <div className="md:relative" ref={containerRef}>
      <button
        aria-controls={isOpen ? panelId : undefined}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={unreadCount > 0 ? `알림, 읽지 않은 알림 ${unreadCount}개` : '알림'}
        className={BUTTON_CLASS_NAME}
        onClick={() => (isOpen ? close(false) : open())}
        ref={buttonRef}
        type="button"
      >
        <Icon className="size-[22px] md:size-[18px]" name="bell" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--error)] px-1 text-[10px] leading-none font-bold text-[var(--on-accent)] tabular-nums md:-top-0.5 md:-right-0.5"
          >
            {formatUnreadCount(unreadCount)}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <div
          aria-labelledby={titleId}
          className={`${PANEL_CLASS_NAME} outline-none`}
          id={panelId}
          onKeyDown={handlePanelKeyDown}
          ref={panelRef}
          role="dialog"
          tabIndex={-1}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--line)]/60 px-5">
            <h2 className="text-base font-bold" id={titleId}>
              알림
            </h2>
            <button
              className={TEXT_BUTTON_CLASS_NAME}
              disabled={unreadCount === 0}
              onClick={() => void markAllRead()}
              type="button"
            >
              모두 읽음
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {state.kind === 'loading' ? (
              <p className="px-3 py-10 text-center text-sm text-[var(--muted)]">불러오고 있어요.</p>
            ) : state.kind === 'error' ? (
              <div className="flex flex-col items-center gap-2 px-3 py-10" role="alert">
                <p className="text-sm text-[var(--error)]">알림을 불러오지 못했어요.</p>
                <button
                  className={TEXT_BUTTON_CLASS_NAME}
                  onClick={() => void load()}
                  type="button"
                >
                  다시 시도
                </button>
              </div>
            ) : state.data.items.length === 0 ? (
              <p className="px-3 py-10 text-center text-sm text-[var(--muted)]">새 알림이 없어요</p>
            ) : (
              <ul aria-label="알림 목록" className="flex flex-col gap-1" ref={listRef}>
                {state.data.items.map((item) => (
                  <li key={item.id}>
                    <NotificationItemLink
                      fallbackPath={`/${service}`}
                      item={item}
                      now={now}
                      onSelect={() => {
                        markRead(item.id);
                        close(false);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="shrink-0 border-t border-[var(--line)]/60 p-1.5">
            <Link
              className={PUSH_ENTRY_CLASS_NAME}
              href={`/${service}/accounts/${adminId}#push`}
              onClick={() => close(false)}
            >
              <Icon className="size-4 shrink-0" name="bell" />내 푸시 알림 설정
              <Icon
                className="ml-auto size-4 shrink-0 text-[var(--muted)]/70"
                name="chevron-right"
              />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
