'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AgentMarkdown } from '@/components/agent-markdown';
import { DetailHead, InfoGroup, InfoItem, InfoSheet } from '@/components/detail-parts';
import { FollowUpStartDialog } from '@/components/follow-up-start-dialog';
import { Icon } from '@/components/icon';
import { ErrorNotice, GroupHead, Notice } from '@/components/page-parts';
import { StatusBadge } from '@/components/status-badge';
import { getFollowUp, listMetricObjects, startFollowUp } from '@/lib/agent-api';
import { formatAgentValue } from '@/lib/agent-approval';
import {
  AgentApiError,
  describeAgentError,
  FOLLOW_UP_NOT_STARTABLE_TEXT,
} from '@/lib/agent-errors';
import { FOLLOW_UP_STATUS_LABELS, FOLLOW_UP_STATUS_TONES } from '@/lib/agent-follow-up';
import {
  detailMetricView,
  followUpActionTitle,
  INTERVAL_LABELS,
  observationEnd,
} from '@/lib/agent-follow-up-start';
import { formatDateTime } from '@/lib/agent-format';
import type {
  AgentJson,
  FollowUpDetail,
  FollowUpStatus,
  MetricObjectType,
} from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import { takeFollowUpFlash } from '@/lib/follow-up-flash';
import {
  CARD_CLASS_NAME,
  EMPTY_VALUE,
  ICON_BUTTON_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  TAG_CLASS_NAME,
} from '@/lib/ui';
import { useFollowUpWriteScope } from '@/lib/use-follow-up-write-scope';

// 후속 평가 상세 (docs/design/agent-chat.md 11-2·11-3). 제목 줄 → 정보 시트(평가 / 대상) → 요약 → 근거.
// 명세에 대화 id·대상 상세 주소가 없어 "대화 보기"·"예약 보기" 버튼은 두지 않는다.
// '등록됨'이면 제목 줄에 [평가 시작](F4, docs/design/follow-up-start.md 6절). 지표 이름을 풀려고 F2를 함께 부른다.

type DetailState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'not-found' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: FollowUpDetail };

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

type DetailNotice = 'started' | 'not-startable' | null;

export function FollowUpDetailView({ id }: { id: string }) {
  const { service } = useCurrentAdmin();
  const router = useRouter();
  const [state, setState] = useState<DetailState>({ kind: 'loading' });
  const [objects, setObjects] = useState<MetricObjectType[] | null>(null);
  const [notice, setNotice] = useState<DetailNotice>(null);
  const loginPath = `/login?service=${service}`;

  useEffect(() => {
    if (takeFollowUpFlash() === 'started') {
      setNotice('started');
    }
  }, []);

  // 지표 표시 이름(F2). 실패하면 지표 이름만 보인다.
  useEffect(() => {
    let alive = true;

    listMetricObjects(service)
      .then((result) => {
        if (alive) {
          setObjects(result.objectTypes);
        }
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [service]);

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

  let body: ReactNode;

  if (state.kind === 'loading') {
    body = <Notice text="불러오고 있습니다." />;
  } else if (state.kind === 'not-found') {
    body = <Notice text="찾는 평가가 없어요." />;
  } else if (state.kind === 'unavailable') {
    body = <Notice text="지금은 후속 평가를 볼 수 없어요." />;
  } else if (state.kind === 'error') {
    body = <ErrorNotice onRetry={() => void load()} text="후속 평가를 가져오지 못했어요." />;
  } else {
    body = (
      <FollowUpDetailBody
        data={state.data}
        id={id}
        objects={objects}
        onNotFound={() => {
          setNotice(null);
          setState({ kind: 'not-found' });
        }}
        onNotStartable={() => {
          setNotice('not-startable');
          void load();
        }}
        onSession={() => router.replace(loginPath)}
        onStarted={() => {
          setNotice('started');
          void load();
        }}
      />
    );
  }

  return (
    <>
      {notice ? <DetailNoticeLine notice={notice} onClose={() => setNotice(null)} /> : null}
      {body}
    </>
  );
}

/** 상세 위 한 줄: 시작 성공(초록) / 409(노랑). 새로 고침하면 없다. */
function DetailNoticeLine({
  notice,
  onClose,
}: {
  notice: Exclude<DetailNotice, null>;
  onClose: () => void;
}) {
  const started = notice === 'started';

  return (
    <output
      className={`mb-4 flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ${
        started
          ? 'bg-[var(--success-soft)] text-[var(--success)]'
          : 'bg-[var(--warning-soft)] text-[var(--warning)]'
      }`}
    >
      <span>
        {started
          ? '평가를 시작했어요. 관찰이 끝나면 단델리온이 평가해요.'
          : FOLLOW_UP_NOT_STARTABLE_TEXT}
      </span>
      <button
        aria-label="안내 닫기"
        className={`${ICON_BUTTON_CLASS_NAME} size-7 ${
          started ? 'text-[var(--success)]' : 'text-[var(--warning)]'
        }`}
        onClick={onClose}
        type="button"
      >
        <Icon className="size-4" name="x" />
      </button>
    </output>
  );
}

type StartCallbacks = {
  onStarted: () => void;
  onNotStartable: () => void;
  onNotFound: () => void;
  onSession: () => void;
};

function FollowUpDetailBody({
  data,
  id,
  objects,
  ...callbacks
}: {
  data: FollowUpDetail;
  id: string;
  objects: MetricObjectType[] | null;
} & StartCallbacks) {
  const { service } = useCurrentAdmin();
  const writeScope = useFollowUpWriteScope(service);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { target, actionLog } = data;
  const status = isFollowUpStatus(target.status) ? target.status : null;
  const actionTitle = followUpActionTitle(actionLog);
  const title = actionTitle.text || target.goal || '후속 평가';
  const metric = detailMetricView(target.metric, objects);
  const canStart = status === 'registered' && writeScope === 'allowed';

  return (
    <>
      <DetailHead
        actions={
          canStart ? (
            <button
              className={PRIMARY_BUTTON_CLASS_NAME}
              onClick={() => setDialogOpen(true)}
              type="button"
            >
              평가 시작
            </button>
          ) : null
        }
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
      <DetailInfoSheet actionTitle={actionTitle.text} data={data} metric={metric} />
      <DetailResultSections data={data} />
      {canStart ? (
        <RegisteredStartDialog
          {...callbacks}
          data={data}
          id={id}
          isOpen={dialogOpen}
          metric={metric}
          onClose={() => setDialogOpen(false)}
          title={title}
        />
      ) : null}
    </>
  );
}

function observationText(target: FollowUpDetail['target']) {
  if (target.observationDays === null) {
    return EMPTY_VALUE;
  }

  const interval = target.observationInterval ? INTERVAL_LABELS[target.observationInterval] : '';
  return `${target.observationDays}일 · ${interval}`;
}

function DetailInfoSheet({
  data,
  metric,
  actionTitle,
}: {
  data: FollowUpDetail;
  metric: ReturnType<typeof detailMetricView>;
  actionTitle: string;
}) {
  const { target, actionLog, result } = data;

  return (
    <InfoSheet label="평가 정보">
      <InfoGroup title="평가">
        <InfoItem label="평가일">{valueOrEmpty(formatDateTime(result?.evaluatedAt))}</InfoItem>
        <InfoItem label="판정">{valueOrEmpty(result?.verdict)}</InfoItem>
        <InfoItem label="목표">{valueOrEmpty(target.goal)}</InfoItem>
        <InfoItem className="col-span-2" label="지표" sub={metric?.summary ?? undefined}>
          {valueOrEmpty(metric?.label)}
        </InfoItem>
        <InfoItem
          label="관찰"
          sub={target.observeUntil ? `${formatDateTime(target.observeUntil)}까지` : undefined}
        >
          {observationText(target)}
        </InfoItem>
        <InfoItem isMoney label="기준값">
          {valueOrEmpty(target.baseline)}
        </InfoItem>
        <InfoItem isMoney label="목표값">
          {valueOrEmpty(target.targetValue)}
        </InfoItem>
      </InfoGroup>
      <InfoGroup title="대상">
        <InfoItem label="종류">{valueOrEmpty(actionTitle)}</InfoItem>
        <InfoItem label="처리일">{valueOrEmpty(formatDateTime(actionLog?.executedAt))}</InfoItem>
        <InfoItem label="처리한 사람">{valueOrEmpty(actionLog?.actorName)}</InfoItem>
        <InfoItem label="처리 내용" className="col-span-2 md:col-span-1">
          {valueOrEmpty(actionLog?.summary)}
        </InfoItem>
      </InfoGroup>
    </InfoSheet>
  );
}

/** 오류 줄, 요약(브리핑), 근거 */
function DetailResultSections({ data }: { data: FollowUpDetail }) {
  const { target, result } = data;
  const factors = Array.isArray(result?.factors) ? result.factors.map(toFactor) : [];

  return (
    <>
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

/** '등록됨' 평가 시작 확인 창(F4). 사람이 확정해야 함: 되돌릴 수 없는 시작 */
function RegisteredStartDialog({
  data,
  id,
  isOpen,
  onClose,
  metric,
  title,
  onStarted,
  onNotStartable,
  onNotFound,
  onSession,
}: {
  data: FollowUpDetail;
  id: string;
  isOpen: boolean;
  onClose: () => void;
  metric: ReturnType<typeof detailMetricView>;
  title: string;
} & StartCallbacks) {
  const { service } = useCurrentAdmin();
  const keyRef = useRef<string | null>(null);
  const { target, actionLog } = data;
  const outcomeHandlers = {
    'not-found': onNotFound,
    'not-startable': onNotStartable,
    session: onSession,
  } as const;

  return (
    <FollowUpStartDialog
      decisionTitle={title}
      isOpen={isOpen}
      keyRef={keyRef}
      metricLabel={metric?.label ?? ''}
      metricSummary={metric?.summary ?? null}
      observationDays={target.observationDays}
      observationEndsAt={observationEnd(actionLog?.executedAt, target.observationDays)}
      observationInterval={target.observationInterval}
      onClose={onClose}
      onOutcome={(outcome) => {
        onClose();

        if (outcome.kind !== 'candidates') {
          outcomeHandlers[outcome.kind]();
        }
      }}
      onSuccess={() => {
        onClose();
        onStarted();
      }}
      op="start"
      send={(key) => startFollowUp(service, id, key)}
      targetValue={target.targetValue}
    />
  );
}
