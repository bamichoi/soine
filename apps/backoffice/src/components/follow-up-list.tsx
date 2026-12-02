'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Chip, ErrorNotice, Notice, PageHead } from '@/components/page-parts';
import { StatusBadge } from '@/components/status-badge';
import { listFollowUps } from '@/lib/agent-api';
import { AgentApiError, describeAgentError } from '@/lib/agent-errors';
import {
  FOLLOW_UP_STATUS_LABELS,
  FOLLOW_UP_STATUS_TONES,
  FOLLOW_UP_STATUSES,
  type FollowUpFilter,
  filterFollowUps,
  parseFollowUpFilter,
} from '@/lib/agent-follow-up';
import { followUpActionTitle } from '@/lib/agent-follow-up-start';
import { formatShortDate, formatTime } from '@/lib/agent-format';
import type { FollowUpSummary } from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import {
  CARD_CLASS_NAME,
  EMPTY_VALUE,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';
import { useFollowUpWriteScope } from '@/lib/use-follow-up-write-scope';

// 후속 평가 목록 (docs/design/agent-chat.md 11-1·11-3·11-4). 단델리온에서 그때그때 가져오고 soine에 저장하지 않는다.
// 커서 방식이라 페이지 번호 대신 "더 보기". 상태 거르기(?status=)는 받은 목록에서 한다.
// 명세에 점수·건수가 없어 점수 열과 건수는 숨긴다(디자인 명세: 없으면 숨김).

type ListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'unavailable' }
  | {
      kind: 'ready';
      items: FollowUpSummary[];
      nextCursor: string | null;
      fetchedAt: string;
      isLoadingMore: boolean;
    };

function StatusCell({ item }: { item: FollowUpSummary }) {
  return item.status ? (
    <StatusBadge
      label={FOLLOW_UP_STATUS_LABELS[item.status]}
      tone={FOLLOW_UP_STATUS_TONES[item.status]}
    />
  ) : (
    EMPTY_VALUE
  );
}

/** 대상 이름: 한글 표시 이름 → 요약 → 액션 이름(ADR-0023 4-3), 없으면 목표 */
function targetName(item: FollowUpSummary): string {
  const action = item.action;
  const title = followUpActionTitle(
    action
      ? { actionLabel: action.actionLabel, actionType: action.type, summary: action.summary }
      : null,
  );
  return title.text || item.goal || '후속 평가';
}

function summaryText(item: FollowUpSummary): string {
  return item.metricSummary || item.goal;
}

export function FollowUpList() {
  const { service } = useCurrentAdmin();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = parseFollowUpFilter(searchParams.get('status'));
  const [state, setState] = useState<ListState>({ kind: 'loading' });
  const writeScope = useFollowUpWriteScope(service);
  const loginPath = `/login?service=${service}`;

  const handleError = useCallback(
    (error: unknown) => {
      const apiError = error instanceof AgentApiError ? error : new AgentApiError(0, null);
      const { place } = describeAgentError(apiError.status, apiError.code);

      if (place === 'session') {
        router.replace(loginPath);
        return null;
      }

      return place === 'unavailable' ? ({ kind: 'unavailable' } as const) : null;
    },
    [router, loginPath],
  );

  const load = useCallback(async () => {
    setState({ kind: 'loading' });

    try {
      const result = await listFollowUps(service, null);
      setState({
        fetchedAt: new Date().toISOString(),
        isLoadingMore: false,
        items: result.items,
        kind: 'ready',
        nextCursor: result.nextCursor,
      });
    } catch (error) {
      setState(handleError(error) ?? { kind: 'error' });
    }
  }, [service, handleError]);

  async function loadMore() {
    if (state.kind !== 'ready' || !state.nextCursor || state.isLoadingMore) {
      return;
    }

    setState({ ...state, isLoadingMore: true });

    try {
      const result = await listFollowUps(service, state.nextCursor);
      setState((current) =>
        current.kind === 'ready'
          ? {
              ...current,
              isLoadingMore: false,
              items: [
                ...current.items,
                ...result.items.filter((item) => !current.items.some((old) => old.id === item.id)),
              ],
              nextCursor: result.nextCursor,
            }
          : current,
      );
    } catch (error) {
      const next = handleError(error);
      setState(
        (current) =>
          next ?? (current.kind === 'ready' ? { ...current, isLoadingMore: false } : current),
      );
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  function setFilter(next: FollowUpFilter) {
    router.replace(next === 'all' ? pathname : `${pathname}?status=${next}`, { scroll: false });
  }

  const listQuery = filter === 'all' ? '' : `?status=${filter}`;

  return (
    <>
      <PageHead controlsClassName="flex items-center" title="후속 평가">
        {/* 범위가 없으면 그리지 않는다(꺼진 링크 금지). /me를 못 읽으면 보인다. */}
        {writeScope === 'allowed' ? (
          <Link className={PRIMARY_BUTTON_CLASS_NAME} href={`/${service}/follow-up/new`}>
            평가 대상 후보
          </Link>
        ) : null}
      </PageHead>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Chip onClick={() => setFilter('all')} pressed={filter === 'all'}>
            전체
          </Chip>
          {FOLLOW_UP_STATUSES.map((status) => (
            <Chip key={status} onClick={() => setFilter(status)} pressed={filter === status}>
              {FOLLOW_UP_STATUS_LABELS[status]}
            </Chip>
          ))}
        </div>
        {state.kind === 'ready' ? (
          <p className={`flex items-center gap-2 text-xs ${FAINT_CLASS_NAME}`}>
            단델리온 기준 · {formatTime(state.fetchedAt)}에 가져옴
            <button className={TEXT_BUTTON_CLASS_NAME} onClick={() => void load()} type="button">
              새로 읽기
            </button>
          </p>
        ) : null}
      </div>
      <ListBody
        filter={filter}
        listQuery={listQuery}
        onMore={() => void loadMore()}
        onRetry={() => void load()}
        service={service}
        state={state}
      />
    </>
  );
}

function ListBody({
  state,
  filter,
  service,
  listQuery,
  onRetry,
  onMore,
}: {
  state: ListState;
  filter: FollowUpFilter;
  service: string;
  listQuery: string;
  onRetry: () => void;
  onMore: () => void;
}) {
  if (state.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (state.kind === 'unavailable') {
    return <Notice text="지금은 후속 평가를 볼 수 없어요." />;
  }

  if (state.kind === 'error') {
    return <ErrorNotice onRetry={onRetry} text="후속 평가를 가져오지 못했어요." />;
  }

  const items = filterFollowUps(state.items, filter);
  const more = state.nextCursor ? (
    <div className="mt-3 flex justify-center">
      <button
        className={SMALL_BUTTON_CLASS_NAME}
        disabled={state.isLoadingMore}
        onClick={onMore}
        type="button"
      >
        더 보기
      </button>
    </div>
  ) : null;

  if (items.length === 0) {
    return (
      <>
        <Notice
          text={
            filter === 'all'
              ? '아직 후속 평가가 없어요.'
              : `${FOLLOW_UP_STATUS_LABELS[filter]} 평가가 없어요.`
          }
        />
        {more}
      </>
    );
  }

  const hrefOf = (item: FollowUpSummary) =>
    `/${service}/follow-up/${encodeURIComponent(item.id)}${listQuery}`;

  return (
    <>
      {/* 데스크톱: 표. 행 전체가 상세 링크 */}
      <div className="hidden overflow-x-auto rounded-[18px] bg-[var(--surface)] md:block">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-[var(--line)]/60 text-[var(--muted)]">
            <tr>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                평가일
              </th>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                대상
              </th>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                상태
              </th>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                요약
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                className="relative cursor-pointer border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60 has-[a:focus-visible]:bg-[var(--brand-soft)]"
                key={item.id}
              >
                <td className="px-5 py-3.5 text-[13px] whitespace-nowrap text-[var(--muted)] tabular-nums">
                  {formatShortDate(item.evaluatedAt) || EMPTY_VALUE}
                </td>
                <td className="px-5 py-3.5">
                  <Link
                    className="block max-w-[280px] truncate font-semibold outline-none after:absolute after:inset-0"
                    href={hrefOf(item)}
                  >
                    {targetName(item)}
                  </Link>
                </td>
                <td className="px-5 py-3.5">
                  <StatusCell item={item} />
                </td>
                <td className="max-w-[420px] truncate px-5 py-3.5 text-[var(--muted)]">
                  {summaryText(item) || EMPTY_VALUE}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 모바일: 카드 줄 */}
      <ul className="md:hidden">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              className={`mb-2 block cursor-pointer px-4 py-3.5 transition hover:shadow-(--shadow-lift) ${CARD_CLASS_NAME} ${FOCUS_CLASS_NAME}`}
              href={hrefOf(item)}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={`text-xs tabular-nums ${FAINT_CLASS_NAME}`}>
                  {formatShortDate(item.evaluatedAt) || '평가 전'}
                </span>
                <StatusCell item={item} />
              </span>
              <span className="mt-1 block truncate text-[15px] font-bold">{targetName(item)}</span>
              {summaryText(item) ? (
                <span className="mt-0.5 line-clamp-2 text-[13px] text-[var(--muted)]">
                  {summaryText(item)}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {more}
    </>
  );
}
