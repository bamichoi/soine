'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { AgentSpinner } from '@/components/agent-spinner';
import { Icon } from '@/components/icon';
import type { AdminService } from '@/lib/admin-auth-api';
import { CONVERSATION_GROUPS, conversationGroup, formatListTime } from '@/lib/agent-format';
import type { AgentConversationSummary } from '@/lib/agent-types';
import {
  CARD_CLASS_NAME,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  ICON_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 대화 목록 (docs/design/agent-chat.md 2절, 10절 모바일 시트). 내 대화만 온다(단델리온이 거른다).
// 묶음: 오늘 / 어제 / 지난 7일 / 이전. 진행 중인 대화는 도는 원 + "진행 중".
// 목록 API가 승인 대기 여부를 주지 않아 '승인 대기' 태그는 그리지 않는다.

export type ConversationListState = {
  status: 'loading' | 'error' | 'ready';
  items: AgentConversationSummary[];
  nextCursor: string | null;
  isLoadingMore: boolean;
};

type ListBodyProps = {
  service: AdminService;
  list: ConversationListState;
  currentId: string | null;
  onMore: () => void;
  onRetry: () => void;
  /** 줄을 눌렀을 때(시트 닫기) */
  onSelect?: () => void;
  /** 모바일 시트 줄 세로 여백 */
  isSheet?: boolean;
};

function groupHeadingId(group: string, isSheet: boolean): string {
  const index = (CONVERSATION_GROUPS as readonly string[]).indexOf(group);
  return `agent-group-${index}${isSheet ? '-sheet' : ''}`;
}

function isRunning(item: AgentConversationSummary): boolean {
  return item.lastRunStatus === 'running' || item.lastRunStatus === 'queued';
}

function ConversationRow({
  item,
  service,
  isCurrent,
  isSheet,
  onSelect,
}: {
  item: AgentConversationSummary;
  service: AdminService;
  isCurrent: boolean;
  isSheet: boolean;
  onSelect?: () => void;
}) {
  return (
    <li>
      <Link
        aria-current={isCurrent ? 'page' : undefined}
        className={`flex cursor-pointer flex-col gap-0.5 rounded-xl px-2.5 transition hover:bg-[var(--background)]/60 ${
          isSheet ? 'py-[11px]' : 'py-[9px]'
        } ${isCurrent ? 'bg-[var(--background)]' : ''} ${FOCUS_CLASS_NAME}`}
        href={`/${service}/agent?c=${encodeURIComponent(item.id)}`}
        onClick={onSelect}
      >
        <span className={`truncate text-sm ${isCurrent ? 'font-bold' : 'font-semibold'}`}>
          {item.title || '새 대화'}
        </span>
        <span className={`flex items-center gap-1.5 text-xs tabular-nums ${FAINT_CLASS_NAME}`}>
          {isRunning(item) ? (
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--brand)]">
              <AgentSpinner className="size-2.5" />
              진행 중
            </span>
          ) : null}
          {formatListTime(item.updatedAt ?? item.createdAt)}
        </span>
      </Link>
    </li>
  );
}

/** 목록 몸(데스크톱 카드와 모바일 시트가 같이 쓴다) */
export function AgentConversationListBody({
  service,
  list,
  currentId,
  onMore,
  onRetry,
  onSelect,
  isSheet = false,
}: ListBodyProps) {
  if (list.status === 'loading') {
    return (
      <p className="m-auto px-4 py-10 text-center text-[13px] text-[var(--muted)]">
        불러오고 있습니다.
      </p>
    );
  }

  if (list.status === 'error') {
    return (
      <div className="m-auto flex flex-col items-center gap-3 px-4 py-10" role="alert">
        <p className="text-[13px] text-[var(--error)]">대화 목록을 불러오지 못했어요.</p>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  if (list.items.length === 0) {
    return (
      <p className="m-auto px-4 py-10 text-center text-[13px] text-[var(--muted)]">
        아직 대화가 없어요.
      </p>
    );
  }

  const now = new Date();
  const groups = CONVERSATION_GROUPS.map((group) => ({
    group,
    items: list.items.filter(
      (item) => conversationGroup(item.updatedAt ?? item.createdAt, now) === group,
    ),
  })).filter((entry) => entry.items.length > 0);

  return (
    <div className="pb-3">
      {groups.map((entry) => (
        <section aria-labelledby={groupHeadingId(entry.group, isSheet)} key={entry.group}>
          <h3
            className="mt-3.5 mb-1 px-2.5 text-xs font-semibold text-[var(--muted)]"
            id={groupHeadingId(entry.group, isSheet)}
          >
            {entry.group}
          </h3>
          <ul>
            {entry.items.map((item) => (
              <ConversationRow
                isCurrent={item.id === currentId}
                isSheet={isSheet}
                item={item}
                key={item.id}
                onSelect={onSelect}
                service={service}
              />
            ))}
          </ul>
        </section>
      ))}
      {list.nextCursor ? (
        <div className="mt-2 px-2.5">
          <button
            className={TEXT_BUTTON_CLASS_NAME}
            disabled={list.isLoadingMore}
            onClick={onMore}
            type="button"
          >
            이전 대화 더 보기
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** 데스크톱 왼쪽 목록 카드 */
export function AgentConversationNav(props: ListBodyProps) {
  return (
    <nav
      aria-label="이전 대화"
      className={`hidden w-[272px] shrink-0 flex-col overflow-hidden md:flex ${CARD_CLASS_NAME}`}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2">
        <AgentConversationListBody {...props} />
      </div>
    </nav>
  );
}

/** 모바일 아래 시트(dialog). 뒤 막·Esc·X로 닫고, 닫으면 여는 버튼으로 포커스가 돌아간다. */
export function AgentConversationSheet({
  isOpen,
  onClose,
  onNewConversation,
  ...props
}: ListBodyProps & {
  isOpen: boolean;
  onClose: () => void;
  onNewConversation: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (isOpen && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus({ preventScroll: true });
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    // 뒤 막(dialog 바깥)을 누르면 닫는다. 키보드는 dialog의 Esc로 닫는다.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc 닫기는 네이티브 dialog가 맡는다.
    <dialog
      aria-labelledby={titleId}
      className="fixed inset-x-0 top-auto bottom-0 m-0 h-[78dvh] max-h-none w-full max-w-none animate-[guide-sheet-in_200ms_ease-out] flex-col overflow-hidden rounded-t-[20px] border-0 bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-(--shadow-pop) outline-none backdrop:bg-[var(--backdrop)] open:flex motion-reduce:animate-none md:hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className="flex h-14 shrink-0 items-center justify-between pr-2 pl-5">
        <h2
          className="rounded-md text-[17px] font-extrabold outline-none"
          id={titleId}
          tabIndex={-1}
        >
          대화 목록
        </h2>
        <button
          aria-label="대화 목록 닫기"
          className={`${ICON_BUTTON_CLASS_NAME} size-10`}
          onClick={onClose}
          type="button"
        >
          <Icon className="size-[22px]" name="x" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3">
        <AgentConversationListBody {...props} isSheet onSelect={onClose} />
      </div>
      <div className="shrink-0 border-t border-[var(--line)]/60 px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        <button
          className={`${SECONDARY_BUTTON_CLASS_NAME} w-full`}
          onClick={() => {
            onClose();
            onNewConversation();
          }}
          type="button"
        >
          <Icon className="size-4" name="plus" />새 대화
        </button>
      </div>
    </dialog>
  );
}
