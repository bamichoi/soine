'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { Icon } from '@/components/icon';
import { ErrorNotice, Notice, PageHead } from '@/components/page-parts';
import { listFollowUpCandidates } from '@/lib/agent-api';
import {
  AgentApiError,
  FOLLOW_UP_CANDIDATES_ERROR_TEXT,
  FOLLOW_UP_UNAVAILABLE_TEXT,
  FOLLOW_UP_WRITE_DISABLED_TEXT,
  followUpLoadFailure,
} from '@/lib/agent-errors';
import { followUpActionTitle } from '@/lib/agent-follow-up-start';
import { formatShortDate, formatTime } from '@/lib/agent-format';
import type { FollowUpCandidate } from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import { CANDIDATE_FLASH_TEXTS, takeFollowUpFlash } from '@/lib/follow-up-flash';
import {
  CARD_CLASS_NAME,
  EMPTY_VALUE,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';
import { useFollowUpWriteScope } from '@/lib/use-follow-up-write-scope';

// 평가 대상 후보 (docs/design/follow-up-start.md 3절). 단델리온 순서(최근 실행 먼저) 그대로, 100개 한도라 더 보기 없음.
// 행을 누르면 ?candidate=<actionLogId>로 폼이 열린다(push, 뒤로 가기 = 후보 목록).

type CandidatesState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'unavailable' }
  | { kind: 'disabled' }
  | { kind: 'ready'; items: FollowUpCandidate[]; fetchedAt: string };

const CANDIDATE_LIMIT = 100;

function executedText(value: string | null): string {
  return value ? `${formatShortDate(value)} ${formatTime(value)}` : '';
}

/** 요약이 결정 이름과 같으면 같은 글을 두 번 쓰지 않는다 */
function summaryOf(item: FollowUpCandidate, title: string): string | null {
  const summary = item.summary?.trim();
  return summary && summary !== title ? summary : null;
}

export function FollowUpCandidates() {
  const { service } = useCurrentAdmin();
  const router = useRouter();
  const scope = useFollowUpWriteScope(service);
  const [state, setState] = useState<CandidatesState>({ kind: 'loading' });
  const [flash, setFlash] = useState<string | null>(null);
  const listHref = `/${service}/follow-up`;

  useEffect(() => {
    const kind = takeFollowUpFlash();
    const text = kind ? CANDIDATE_FLASH_TEXTS[kind] : undefined;

    if (text) {
      setFlash(text);
    }
  }, []);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });

    try {
      const result = await listFollowUpCandidates(service);
      setState({ fetchedAt: new Date().toISOString(), items: result.items, kind: 'ready' });
    } catch (error) {
      const apiError = error instanceof AgentApiError ? error : new AgentApiError(0, null);
      const failure = followUpLoadFailure(apiError.status, apiError.code);

      if (failure === 'session') {
        router.replace(`/login?service=${service}`);
        return;
      }

      setState({ kind: failure });
    }
  }, [service, router]);

  useEffect(() => {
    // 범위가 없으면 F1을 부르지 않는다(디자인 3-4).
    if (scope === 'allowed') {
      void load();
    }
  }, [scope, load]);

  const view: CandidatesState = scope === 'denied' ? { kind: 'disabled' } : state;
  const count =
    view.kind === 'ready'
      ? view.items.length >= CANDIDATE_LIMIT
        ? `최근 ${CANDIDATE_LIMIT}건`
        : `${view.items.length}건`
      : null;

  return (
    <>
      <div className="mb-2 md:hidden">
        <BackToListLink href={listHref} keepQuery={false} label="후속 평가" />
      </div>
      <PageHead count={count} title="평가 대상 후보" />
      {flash ? (
        <output className="block mb-3 rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]">
          {flash}
        </output>
      ) : null}
      {view.kind === 'ready' ? (
        <div className="mb-3 flex justify-end">
          <p className={`flex items-center gap-2 text-xs ${FAINT_CLASS_NAME}`}>
            단델리온 기준 · {formatTime(view.fetchedAt)}에 가져옴
            <button className={TEXT_BUTTON_CLASS_NAME} onClick={() => void load()} type="button">
              새로 읽기
            </button>
          </p>
        </div>
      ) : null}
      <CandidatesBody onRetry={() => void load()} service={service} state={view} />
    </>
  );
}

function CandidatesBody({
  state,
  service,
  onRetry,
}: {
  state: CandidatesState;
  service: string;
  onRetry: () => void;
}) {
  if (state.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (state.kind === 'disabled') {
    return <Notice text={FOLLOW_UP_WRITE_DISABLED_TEXT} />;
  }

  if (state.kind === 'unavailable') {
    return <Notice text={FOLLOW_UP_UNAVAILABLE_TEXT} />;
  }

  if (state.kind === 'error') {
    return <ErrorNotice onRetry={onRetry} text={FOLLOW_UP_CANDIDATES_ERROR_TEXT} />;
  }

  if (state.items.length === 0) {
    return <Notice text="평가를 시작할 수 있는 중요 결정이 없어요." />;
  }

  const hrefOf = (item: FollowUpCandidate) =>
    `/${service}/follow-up/new?candidate=${encodeURIComponent(item.actionLogId)}`;

  return (
    <>
      {/* 데스크톱: 표. 행 전체가 폼 링크 */}
      <div className="hidden overflow-x-auto rounded-[18px] bg-[var(--surface)] md:block">
        <table className="w-full min-w-[640px] text-left text-sm">
          <caption className="sr-only">평가 대상 후보 {state.items.length}건</caption>
          <thead className="border-b border-[var(--line)]/60 text-[var(--muted)]">
            <tr>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                실행
              </th>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                결정
              </th>
              <th className="h-12 px-5 text-[13px] font-semibold whitespace-nowrap" scope="col">
                요약
              </th>
              <th className="h-12 w-[52px]" scope="col">
                <span className="sr-only">고르기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {state.items.map((item) => {
              const title = followUpActionTitle(item);
              const summary = summaryOf(item, title.text);

              return (
                <tr
                  className="group relative cursor-pointer border-b border-[var(--line)]/40 last:border-b-0 hover:bg-[var(--background)]/60 has-[a:focus-visible]:bg-[var(--brand-soft)]"
                  key={item.actionLogId}
                >
                  <td className="w-[150px] px-5 py-3.5 text-[13px] whitespace-nowrap text-[var(--muted)] tabular-nums">
                    {executedText(item.executedAt) || EMPTY_VALUE}
                  </td>
                  <td className="px-5 py-3.5">
                    <Link
                      className={`block max-w-[320px] truncate font-semibold outline-none after:absolute after:inset-0 ${
                        title.isCode ? 'font-mono text-[13px]' : ''
                      }`}
                      href={hrefOf(item)}
                      translate={title.isCode ? 'no' : undefined}
                    >
                      {title.text || '이름 없는 결정'}
                    </Link>
                  </td>
                  <td className="max-w-[460px] truncate px-5 py-3.5 text-[var(--muted)]">
                    {summary ?? EMPTY_VALUE}
                  </td>
                  <td aria-hidden="true" className="w-[52px] px-3">
                    <Icon
                      className={`size-4 transition group-hover:translate-x-0.5 group-hover:text-[var(--brand)] ${FAINT_CLASS_NAME}`}
                      name="chevron-right"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 모바일: 카드 줄 */}
      <ul className="md:hidden">
        {state.items.map((item) => {
          const title = followUpActionTitle(item);
          const summary = summaryOf(item, title.text);

          return (
            <li key={item.actionLogId}>
              <Link
                className={`mb-2 block cursor-pointer px-4 py-3.5 transition hover:shadow-(--shadow-lift) ${CARD_CLASS_NAME} ${FOCUS_CLASS_NAME}`}
                href={hrefOf(item)}
              >
                <span className={`block text-xs tabular-nums ${FAINT_CLASS_NAME}`}>
                  {executedText(item.executedAt) || '실행 시각 없음'}
                </span>
                <span
                  className={`mt-1 block truncate text-[15px] font-bold ${title.isCode ? 'font-mono' : ''}`}
                  translate={title.isCode ? 'no' : undefined}
                >
                  {title.text || '이름 없는 결정'}
                </span>
                {summary ? (
                  <span className="mt-0.5 line-clamp-2 text-[13px] text-[var(--muted)]">
                    {summary}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
