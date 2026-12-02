'use client';

import { useRouter } from 'next/navigation';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { FollowUpStartDialog } from '@/components/follow-up-start-dialog';
import {
  ChosenDecisionCard,
  GoalSection,
  MetricSection,
  type ObjectsView,
  ObservationSection,
  StartActions,
  type SuggestView,
} from '@/components/follow-up-start-sections';
import { ErrorNotice, Notice, PageHead } from '@/components/page-parts';
import type { AdminService } from '@/lib/admin-auth-api';
import {
  createFollowUp,
  listFollowUpCandidates,
  listMetricObjects,
  suggestFollowUpMetric,
} from '@/lib/agent-api';
import {
  AgentApiError,
  FOLLOW_UP_CANDIDATES_ERROR_TEXT,
  FOLLOW_UP_UNAVAILABLE_TEXT,
  FOLLOW_UP_WRITE_DISABLED_TEXT,
  type FollowUpFlashKind,
  followUpLoadFailure,
  SUGGESTION_NOT_FOUND_TEXT,
  type SuggestionOutcome,
  suggestionOutcome,
} from '@/lib/agent-errors';
import {
  type AiField,
  applySuggestion,
  buildCreateInput,
  emptyStartDraft,
  followUpActionTitle,
  hasErrors,
  type MetricDraft,
  metricSummaryText,
  missingFields,
  observationEnd,
  parseObservationDays,
  parseTargetValue,
  type StartDraft,
  type TouchedFields,
  validateStartDraft,
} from '@/lib/agent-follow-up-start';
import type { FollowUpCandidate, MetricObjectType, MetricSuggestion } from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import { setFollowUpFlash } from '@/lib/follow-up-flash';
import { HERO_CLASS_NAME } from '@/lib/ui';
import { useFollowUpWriteScope } from '@/lib/use-follow-up-write-scope';

// 평가 시작 폼 (docs/design/follow-up-start.md 4절, ADR-0023 9). 직원은 목표·배경을 적고 [지표 자동 생성]으로
// AI가 고른 지표를 한 줄로 확인한다. 세부 칸은 [바꾸기] 안에 접어 둔다. 폼 값은 주소에 남기지 않는다.
// 사람이 확정해야 함: 시작은 되돌릴 수 없다(확인 창), 멱등 키는 폼 값을 고치면 버린다(ADR-0023 5).

type LoadState =
  | { kind: 'loading' }
  | { kind: 'failed'; failure: 'disabled' | 'unavailable' | 'error' }
  | { kind: 'ready'; candidate: FollowUpCandidate };

const NO_TOUCH: TouchedFields = {
  observationDays: false,
  observationInterval: false,
  targetValue: false,
};

// ---------------------------------------------------------------- 이동

type StartNavigation = {
  listHref: string;
  candidatesHref: string;
  /** 시작했거나 후보 목록으로 보낼 때 떠남 확인을 끈다 */
  submittedRef: RefObject<boolean>;
  toLogin: () => void;
  toCandidates: (flash: FollowUpFlashKind) => void;
  toStarted: (targetId: string | null) => void;
};

function useStartNavigation(service: AdminService): StartNavigation {
  const router = useRouter();
  const submittedRef = useRef(false);
  const listHref = `/${service}/follow-up`;
  const candidatesHref = `${listHref}/new`;

  const toLogin = useCallback(() => router.replace(`/login?service=${service}`), [router, service]);
  const toCandidates = useCallback(
    (flash: FollowUpFlashKind) => {
      submittedRef.current = true;
      setFollowUpFlash(flash);
      router.replace(candidatesHref);
    },
    [router, candidatesHref],
  );
  // 뒤로 가기로 다 적은 폼에 돌아오지 않게 replace
  const toStarted = useCallback(
    (targetId: string | null) => {
      submittedRef.current = true;
      setFollowUpFlash('started');
      router.replace(targetId ? `${listHref}/${encodeURIComponent(targetId)}` : listHref);
    },
    [router, listHref],
  );

  return { candidatesHref, listHref, submittedRef, toCandidates, toLogin, toStarted };
}

// ---------------------------------------------------------------- 불러오기

/** F1(후보 찾기)과 F2(지표 객체)를 함께 부른다(디자인 4-1). F2 실패는 지표 묶음만 막는다. */
function useStartData(service: AdminService, candidateId: string, nav: StartNavigation) {
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [objects, setObjects] = useState<ObjectsView>({ kind: 'loading' });
  const { toLogin, toCandidates } = nav;

  const loadObjects = useCallback(async () => {
    setObjects({ kind: 'loading' });

    try {
      setObjects({ kind: 'ready', list: (await listMetricObjects(service)).objectTypes });
    } catch {
      setObjects({ kind: 'error' });
    }
  }, [service]);

  const loadAll = useCallback(async () => {
    setLoad({ kind: 'loading' });
    const [candidates] = await Promise.allSettled([listFollowUpCandidates(service), loadObjects()]);

    if (candidates.status === 'rejected') {
      const error =
        candidates.reason instanceof AgentApiError ? candidates.reason : new AgentApiError(0, null);
      const failure = followUpLoadFailure(error.status, error.code);

      if (failure === 'session') {
        toLogin();
      } else {
        setLoad({ failure, kind: 'failed' });
      }

      return;
    }

    const candidate = candidates.value.items.find((item) => item.actionLogId === candidateId);

    if (candidate) {
      setLoad({ candidate, kind: 'ready' });
    } else {
      toCandidates('gone');
    }
  }, [service, candidateId, loadObjects, toLogin, toCandidates]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return { load, loadAll, loadObjects, objects };
}

// ---------------------------------------------------------------- 폼 값

function mergeAiFields(current: Set<AiField>, touched: TouchedFields, added: AiField[]) {
  return new Set<AiField>([...[...current].filter((field) => !touched[field]), ...added]);
}

/** 폼 값·고친 칸·AI 칸·멱등 키. 값을 하나라도 고치면 멱등 키를 버린다(ADR-0023 5). */
function useStartDraft() {
  const [draft, setDraft] = useState<StartDraft>(emptyStartDraft);
  const [touched, setTouched] = useState<TouchedFields>(NO_TOUCH);
  const [aiFields, setAiFields] = useState<Set<AiField>>(() => new Set());
  const keyRef = useRef<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const touchedRef = useRef(touched);
  touchedRef.current = touched;

  function change(patch: Partial<StartDraft>) {
    keyRef.current = null;
    setDraft((current) => ({ ...current, ...patch }));
  }

  /** 직원이 고친 칸: AI 태그를 떼고, 다시 생성해도 덮어쓰지 않는다 */
  function touch(field: AiField, patch: Partial<StartDraft>) {
    setTouched((current) => ({ ...current, [field]: true }));
    setAiFields((current) => {
      const next = new Set(current);
      next.delete(field);
      return next;
    });
    change(patch);
  }

  /** AI 결과를 넣는다. F2와 안 맞으면 null(아무것도 바꾸지 않음), 맞으면 새 지표 */
  function applyResult(result: MetricSuggestion, objects: MetricObjectType[]): MetricDraft | null {
    const applied = applySuggestion(draftRef.current, touchedRef.current, result, objects);

    if (!applied) {
      return null;
    }

    keyRef.current = null;
    // 기다리는 동안 고친 다른 칸을 살리려고 지금 값 위에 다시 넣는다.
    setDraft(
      (current) =>
        applySuggestion(current, touchedRef.current, result, objects)?.draft ?? applied.draft,
    );
    setAiFields((current) => mergeAiFields(current, touchedRef.current, applied.aiFields));
    return applied.draft.metric;
  }

  return { aiFields, applyResult, change, draft, draftRef, keyRef, touch };
}

// ---------------------------------------------------------------- 지표 자동 생성

type SuggestState = SuggestView & {
  /** 403: 계속 끔 */
  disabled: boolean;
  /** 429: 이 시각까지 끔 */
  cooldownUntil: number | null;
};

const INITIAL_SUGGEST: SuggestState = {
  cooldownUntil: null,
  disabled: false,
  edited: false,
  error: null,
  loading: false,
  notMatched: false,
  reason: null,
  version: 0,
};

/** 429 초 세기가 끝나면 버튼을 다시 켠다 */
function useCooldownReset(cooldownUntil: number | null, reset: () => void) {
  useEffect(() => {
    if (cooldownUntil === null) {
      return;
    }

    const timer = window.setTimeout(reset, Math.max(0, cooldownUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cooldownUntil, reset]);
}

function useMetricSuggestion({
  service,
  candidate,
  objectList,
  form,
  nav,
  available,
}: {
  service: AdminService;
  candidate: FollowUpCandidate;
  objectList: MetricObjectType[];
  form: ReturnType<typeof useStartDraft>;
  nav: StartNavigation;
  available: boolean;
}) {
  const [suggest, setSuggest] = useState<SuggestState>(INITIAL_SUGGEST);
  const [editorOpen, setEditorOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  const clearCooldown = useCallback(
    () => setSuggest((current) => ({ ...current, cooldownUntil: null })),
    [],
  );
  useCooldownReset(suggest.cooldownUntil, clearCooldown);

  const goalFilled = form.draft.goal.trim() !== '' && form.draft.background.trim() !== '';
  const blocked =
    !goalFilled ||
    !available ||
    suggest.loading ||
    suggest.disabled ||
    suggest.cooldownUntil !== null;

  function showNotMatched() {
    setSuggest((current) => ({ ...current, loading: false, notMatched: true }));
    setEditorOpen(true);
    setAnnounce(SUGGESTION_NOT_FOUND_TEXT);
  }

  function showResult(result: MetricSuggestion) {
    const metric = form.applyResult(result, objectList);

    if (!metric) {
      // AI 값이 F2 목록과 맞지 않음 → 422처럼 안내(앞 결과는 그대로)
      showNotMatched();
      return;
    }

    setSuggest((current) => ({
      ...INITIAL_SUGGEST,
      reason: result.reason,
      version: current.version + 1,
    }));
    setEditorOpen(false);
    setAnnounce(`지표를 골랐어요. ${metric.label}. ${metricSummaryText(metric, objectList) ?? ''}`);
  }

  function showError(outcome: Extract<SuggestionOutcome, { kind: 'error' }>) {
    const { cooldownSeconds } = outcome;
    setAnnounce('');
    setSuggest((current) => ({
      ...current,
      cooldownUntil: cooldownSeconds === null ? null : Date.now() + cooldownSeconds * 1000,
      disabled: outcome.disable,
      error: outcome.message,
      loading: false,
    }));
  }

  function handleFailure(error: unknown) {
    const apiError = error instanceof AgentApiError ? error : new AgentApiError(0, null);
    const outcome = suggestionOutcome(apiError.status, apiError.code, apiError.retryAfter);
    const handlers = {
      candidates: () => outcome.kind === 'candidates' && nav.toCandidates(outcome.flash),
      error: () => outcome.kind === 'error' && showError(outcome),
      'not-matched': showNotMatched,
      session: nav.toLogin,
    };
    handlers[outcome.kind]();
  }

  async function run() {
    if (blocked) {
      return;
    }

    setSuggest((current) => ({ ...current, error: null, loading: true, notMatched: false }));
    setAnnounce('지표를 찾고 있어요.');

    try {
      const { draftRef } = form;
      showResult(
        await suggestFollowUpMetric(service, {
          actionLogId: candidate.actionLogId,
          background: draftRef.current.background.trim(),
          goal: draftRef.current.goal.trim(),
        }),
      );
    } catch (error) {
      handleFailure(error);
    }
  }

  /** 지표 세부를 고쳤다(이유 제목이 "처음 고른 이유"로) */
  function markEdited() {
    setSuggest((current) => (current.reason ? { ...current, edited: true } : current));
  }

  return { announce, blocked, editorOpen, goalFilled, markEdited, run, setEditorOpen, suggest };
}

// ---------------------------------------------------------------- 떠남 확인

/** 적은 글이 있을 때 떠나면 브라우저 기본 확인만(앱 안 이동은 묻지 않음, 디자인 확정) */
function useLeaveWarning(dirty: boolean, submittedRef: RefObject<boolean>) {
  useEffect(() => {
    if (!dirty) {
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!submittedRef.current) {
        event.preventDefault();
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, submittedRef]);
}

// ---------------------------------------------------------------- 화면

function LoadNotice({
  load,
  onRetry,
}: {
  load: Exclude<LoadState, { kind: 'ready' }>;
  onRetry: () => void;
}) {
  if (load.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (load.failure === 'disabled') {
    return <Notice text={FOLLOW_UP_WRITE_DISABLED_TEXT} />;
  }

  return load.failure === 'unavailable' ? (
    <Notice text={FOLLOW_UP_UNAVAILABLE_TEXT} />
  ) : (
    <ErrorNotice onRetry={onRetry} text={FOLLOW_UP_CANDIDATES_ERROR_TEXT} />
  );
}

export function FollowUpStartForm({ candidateId }: { candidateId: string }) {
  const { service } = useCurrentAdmin();
  const scope = useFollowUpWriteScope(service);
  const nav = useStartNavigation(service);
  const data = useStartData(service, candidateId, nav);

  if (scope === 'denied') {
    return <Notice text={FOLLOW_UP_WRITE_DISABLED_TEXT} />;
  }

  if (data.load.kind !== 'ready') {
    return <LoadNotice load={data.load} onRetry={() => void data.loadAll()} />;
  }

  return (
    <StartFormBody
      candidate={data.load.candidate}
      nav={nav}
      objects={data.objects}
      onRetryObjects={() => void data.loadObjects()}
      service={service}
    />
  );
}

function StartFormBody({
  service,
  candidate,
  objects,
  nav,
  onRetryObjects,
}: {
  service: AdminService;
  candidate: FollowUpCandidate;
  objects: ObjectsView;
  nav: StartNavigation;
  onRetryObjects: () => void;
}) {
  const objectList = objects.kind === 'ready' ? objects.list : [];
  const form = useStartDraft();
  const suggestion = useMetricSuggestion({
    available: objectList.length > 0,
    candidate,
    form,
    nav,
    objectList,
    service,
  });
  const [dialogOpen, setDialogOpen] = useState(false);
  const { draft } = form;
  useLeaveWarning(draft.goal.trim() !== '' || draft.background.trim() !== '', nav.submittedRef);

  const errors = validateStartDraft(draft, objectList);
  const missing = missingFields(draft);
  const summary = metricSummaryText(draft.metric, objectList);
  const days = parseObservationDays(draft.observationDays);
  const end = observationEnd(candidate.executedAt, days);
  const createInput = buildCreateInput(draft, candidate.actionLogId, objectList);
  const canStart = createInput !== null && !hasErrors(errors) && !suggestion.suggest.loading;

  return (
    <>
      <div className="mb-2 md:hidden">
        <BackToListLink href={nav.candidatesHref} keepQuery={false} label="후보 목록" />
      </div>
      <PageHead title="평가 시작" />
      <ChosenDecisionCard candidate={candidate} candidatesHref={nav.candidatesHref} />

      <form
        className={`${HERO_CLASS_NAME} flex flex-col gap-8`}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setDialogOpen(canStart);
        }}
      >
        <GoalSection
          draft={draft}
          errors={errors}
          locked={suggestion.suggest.loading}
          onChange={form.change}
        />
        <MetricSection
          announce={suggestion.announce}
          draft={draft}
          editorOpen={suggestion.editorOpen}
          errors={errors}
          goalFilled={suggestion.goalFilled}
          objects={objects}
          onEditorOpen={suggestion.setEditorOpen}
          onMetricChange={(metric) => {
            form.change({ metric });
            suggestion.markEdited();
          }}
          onRetryObjects={onRetryObjects}
          onSuggest={() => void suggestion.run()}
          suggest={suggestion.suggest}
          suggestBlocked={suggestion.blocked}
          summary={summary}
        />
        <ObservationSection
          aiFields={form.aiFields}
          draft={draft}
          end={end}
          errors={errors}
          executedAt={candidate.executedAt}
          onTouch={form.touch}
        />
        <StartActions canStart={canStart} listHref={nav.listHref} missing={missing} />
      </form>

      <FollowUpStartDialog
        decisionTitle={followUpActionTitle(candidate).text || '이름 없는 결정'}
        isOpen={dialogOpen}
        keyRef={form.keyRef}
        metricLabel={draft.metric.label.trim()}
        metricSummary={summary}
        observationDays={days}
        observationEndsAt={end}
        observationInterval={draft.observationInterval}
        onClose={() => setDialogOpen(false)}
        onOutcome={(outcome) => {
          setDialogOpen(false);

          if (outcome.kind === 'session') {
            nav.toLogin();
          } else if (outcome.kind === 'candidates') {
            nav.toCandidates(outcome.flash);
          }
        }}
        onSuccess={(response) => {
          setDialogOpen(false);
          nav.toStarted(response.target.id);
        }}
        op="create"
        send={(key) =>
          createInput
            ? createFollowUp(service, createInput, key)
            : Promise.reject(new AgentApiError(400, 'agent_invalid_request'))
        }
        targetValue={parseTargetValue(draft.targetValue) ?? null}
      />
    </>
  );
}
