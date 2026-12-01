'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AgentMarkdown } from '@/components/agent-markdown';
import { DetailHead, InfoGroup, InfoItem, InfoSheet } from '@/components/detail-parts';
import { ErrorNotice, GroupHead, Notice } from '@/components/page-parts';
import { StatusBadge } from '@/components/status-badge';
import { getFollowUp } from '@/lib/agent-api';
import { formatAgentValue } from '@/lib/agent-approval';
import { AgentApiError, describeAgentError } from '@/lib/agent-errors';
import { FOLLOW_UP_STATUS_LABELS, FOLLOW_UP_STATUS_TONES } from '@/lib/agent-follow-up';
import { formatDateTime } from '@/lib/agent-format';
import type { AgentJson, FollowUpDetail, FollowUpStatus } from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import { CARD_CLASS_NAME, EMPTY_VALUE, TAG_CLASS_NAME } from '@/lib/ui';

// 후속 평가 상세 (docs/design/agent-chat.md 11-2·11-3). 제목 줄 → 정보 시트(평가 / 대상) → 요약 → 근거.
// 명세에 대화 id·대상 상세 주소가 없어 "대화 보기"·"예약 보기" 버튼은 두지 않는다.

type DetailState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'not-found' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: FollowUpDetail };

const INTERVAL_LABELS = { daily: '매일', none: '한 번', weekly: '매주' } as const;

function isFollowUpStatus(value: string | null): value is FollowUpStatus {
  return value !== null && value in FOLLOW_UP_STATUS_LABELS;
}

function valueOrEmpty(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') {
    return EMPTY_VALUE;
  }

  return typeof value === 'number' ? value.toLocaleString('ko-KR') : value;
}

type Factor = { tag: string | null; text: string };

/** 근거(factors)는 표시용 자유 객체다. 글자면 그대로, 객체면 흔한 이름의 값을 골라 보인다. */
function toFactor(value: AgentJson): Factor {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { tag: null, text: formatAgentValue(value) };
  }

  const pick = (...keys: string[]) => {
    const key = keys.find((name) => typeof value[name] === 'string' && value[name] !== '');
    return key ? String(value[key]) : null;
  };

  const text = pick('description', 'text', 'summary', 'detail', 'reason', 'label', 'name');
  return { tag: pick('kind', 'type', 'category'), text: text ?? formatAgentValue(value) };
}

export function FollowUpDetailView({ id }: { id: string }) {
  const { service } = useCurrentAdmin();
  const router = useRouter();
  const [state, setState] = useState<DetailState>({ kind: 'loading' });
  const loginPath = `/login?service=${service}`;

  const load = useCallback(async () => {
    setState({ kind: 'loading' });

    try {
      setState({ data: await getFollowUp(service, id), kind: 'ready' });
    } catch (error) {
      const apiError = error instanceof AgentApiError ? error : new AgentApiError(0, null);
      const { place } = describeAgentError(apiError.status, apiError.code);

      if (place === 'session') {
        router.replace(loginPath);
        return;
      }

      setState({
        kind:
          place === 'unavailable' ? 'unavailable' : place === 'not-found' ? 'not-found' : 'error',
      });
    }
  }, [service, id, router, loginPath]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (state.kind === 'not-found') {
    return <Notice text="찾는 평가가 없어요." />;
  }

  if (state.kind === 'unavailable') {
    return <Notice text="지금은 후속 평가를 볼 수 없어요." />;
  }

  if (state.kind === 'error') {
    return <ErrorNotice onRetry={() => void load()} text="후속 평가를 가져오지 못했어요." />;
  }

  return <FollowUpDetailBody data={state.data} id={id} />;
}

function FollowUpDetailBody({ data, id }: { data: FollowUpDetail; id: string }) {
  const { target, actionLog, result } = data;
  const status = isFollowUpStatus(target.status) ? target.status : null;
  const factors = Array.isArray(result?.factors) ? result.factors.map(toFactor) : [];
  const title = actionLog?.actionType || target.goal || '후속 평가';

  return (
    <>
      <DetailHead
        badge={
          status ? (
            <StatusBadge
              label={FOLLOW_UP_STATUS_LABELS[status]}
              tone={FOLLOW_UP_STATUS_TONES[status]}
            />
          ) : null
        }
        code={id.slice(0, 8).toUpperCase()}
        codeLabel="평가"
        copyLabel="평가 번호"
        title={title}
      />

      <InfoSheet label="평가 정보">
        <InfoGroup title="평가">
          <InfoItem label="평가일">{valueOrEmpty(formatDateTime(result?.evaluatedAt))}</InfoItem>
          <InfoItem label="판정">{valueOrEmpty(result?.verdict)}</InfoItem>
          <InfoItem label="목표">{valueOrEmpty(target.goal)}</InfoItem>
          <InfoItem
            label="관찰"
            sub={target.observeUntil ? `${formatDateTime(target.observeUntil)}까지` : undefined}
          >
            {target.observationDays !== null
              ? `${target.observationDays}일 · ${
                  target.observationInterval ? INTERVAL_LABELS[target.observationInterval] : ''
                }`
              : EMPTY_VALUE}
          </InfoItem>
          <InfoItem isMoney label="기준값">
            {valueOrEmpty(target.baseline)}
          </InfoItem>
          <InfoItem isMoney label="목표값">
            {valueOrEmpty(target.targetValue)}
          </InfoItem>
        </InfoGroup>
        <InfoGroup title="대상">
          <InfoItem label="종류">{valueOrEmpty(actionLog?.actionType)}</InfoItem>
          <InfoItem label="처리일">{valueOrEmpty(formatDateTime(actionLog?.executedAt))}</InfoItem>
          <InfoItem label="처리한 사람">{valueOrEmpty(actionLog?.actorName)}</InfoItem>
          <InfoItem label="처리 내용" className="col-span-2 md:col-span-1">
            {valueOrEmpty(actionLog?.summary)}
          </InfoItem>
        </InfoGroup>
      </InfoSheet>

      {target.error ? (
        <p className="mt-3 rounded-xl bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]">
          {target.error}
        </p>
      ) : null}

      {result?.briefing ? (
        <>
          <GroupHead title="요약" />
          <div className={`px-5 py-5 md:px-7 ${CARD_CLASS_NAME}`}>
            <AgentMarkdown markdown={result.briefing} />
          </div>
        </>
      ) : null}

      {factors.length > 0 ? (
        <>
          <GroupHead count={`${factors.length}건`} title="근거" />
          <ul className={`px-2 ${CARD_CLASS_NAME}`}>
            {factors.map((factor, index) => (
              <li
                className="flex flex-wrap items-baseline gap-2 border-b border-[var(--line)]/40 px-3.5 py-3.5 last:border-b-0"
                // biome-ignore lint/suspicious/noArrayIndexKey: 근거는 id가 없고 순서가 고정이다.
                key={index}
              >
                {factor.tag ? <span className={TAG_CLASS_NAME}>{factor.tag}</span> : null}
                <span className="min-w-0 flex-1 text-[15px] break-words">{factor.text}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
