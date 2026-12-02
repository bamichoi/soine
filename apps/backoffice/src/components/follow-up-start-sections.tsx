'use client';

import Link from 'next/link';
import { type ReactNode, useId, useState } from 'react';
import { AgentSpinner } from '@/components/agent-spinner';
import { FollowUpMetricEditor } from '@/components/follow-up-metric-editor';
import { FormField } from '@/components/form-field';
import { Icon } from '@/components/icon';
import { Chip } from '@/components/page-parts';
import { SUGGESTION_NOT_FOUND_TEXT } from '@/lib/agent-errors';
import {
  type AiField,
  BACKGROUND_MAX,
  characterCount,
  followUpActionTitle,
  formatEndDate,
  GOAL_MAX,
  INTERVAL_LABELS,
  type MetricDraft,
  missingFieldsText,
  type StartDraft,
  type StartErrors,
} from '@/lib/agent-follow-up-start';
import { formatShortDate, formatTime } from '@/lib/agent-format';
import type {
  FollowUpCandidate,
  FollowUpObservationInterval,
  MetricObjectType,
} from '@/lib/agent-types';
import {
  CARD_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  FORM_SECTION_TITLE_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  INPUT_UNIT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 평가 시작 폼의 묶음들 (docs/design/follow-up-start.md 4-2 ~ 4-6). 상태는 follow-up-start-form.tsx가 가진다.

const FIELD_ERROR_CLASS_NAME = 'text-xs text-[var(--error)]';
const GRAY_BOX_CLASS_NAME =
  'rounded-[14px] bg-[var(--background)] px-4 py-3.5 text-sm text-[var(--muted)]';
const WARNING_BOX_CLASS_NAME =
  'block rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]';
const DISABLED_LOOK =
  'aria-disabled:cursor-default aria-disabled:opacity-45 aria-disabled:shadow-none';
const INTERVALS: FollowUpObservationInterval[] = ['none', 'daily', 'weekly'];

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p className={FIELD_ERROR_CLASS_NAME} id={id}>
      {text}
    </p>
  ) : null;
}

/** aria-invalid·aria-describedby 한 쌍 */
function invalidProps(error: string | undefined, errorId: string) {
  return {
    'aria-describedby': error ? errorId : undefined,
    'aria-invalid': error ? true : undefined,
  };
}

// ---------------------------------------------------------------- 고른 결정

export function ChosenDecisionCard({
  candidate,
  candidatesHref,
}: {
  candidate: FollowUpCandidate;
  candidatesHref: string;
}) {
  const title = followUpActionTitle(candidate);
  const summary = candidate.summary?.trim();
  const executed = candidate.executedAt
    ? ` · ${formatShortDate(candidate.executedAt)} ${formatTime(candidate.executedAt)} 실행`
    : '';

  return (
    <section
      aria-label="고른 결정"
      className={`mb-3 flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-6 sm:py-4 ${CARD_CLASS_NAME}`}
    >
      <div className="min-w-0">
        <p className={`text-xs tabular-nums ${FAINT_CLASS_NAME}`}>고른 결정{executed}</p>
        <p
          className={`mt-0.5 text-base font-bold break-words ${title.isCode ? 'font-mono' : ''}`}
          translate={title.isCode ? 'no' : undefined}
        >
          {title.text || '이름 없는 결정'}
        </p>
        {summary && summary !== title.text ? (
          <p className="mt-0.5 line-clamp-2 text-sm text-[var(--muted)]">{summary}</p>
        ) : null}
      </div>
      <Link className={`self-start ${TEXT_BUTTON_CLASS_NAME}`} href={candidatesHref}>
        다른 결정 고르기
      </Link>
    </section>
  );
}

// ---------------------------------------------------------------- 묶음 1: 목표와 배경

function CountLine({ value, max, errorId }: { value: string; max: number; errorId: string }) {
  const count = characterCount(value, max);

  if (!count.show) {
    return null;
  }

  return (
    <div className="flex items-start justify-between gap-3">
      {count.over ? (
        <p className={FIELD_ERROR_CLASS_NAME} id={errorId}>
          {max.toLocaleString('ko-KR')}자까지 적을 수 있어요.
        </p>
      ) : (
        <span />
      )}
      <span
        className={`text-xs tabular-nums ${count.over ? 'text-[var(--error)]' : FAINT_CLASS_NAME}`}
      >
        {count.text}
      </span>
    </div>
  );
}

function LongTextField({
  label,
  value,
  max,
  rows,
  placeholder,
  error,
  locked,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  rows: number;
  placeholder: string;
  error?: string;
  /** 자동 생성 중: 읽기 전용 + 흐리게(글은 보이고 고르기·복사는 됨) */
  locked: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <FormField htmlFor={id} label={label} required>
      <textarea
        {...invalidProps(error, errorId)}
        className={`${INPUT_TEXTAREA_CLASS_NAME} ${locked ? 'opacity-60' : ''}`}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={locked}
        required
        rows={rows}
        value={value}
      />
      <CountLine errorId={errorId} max={max} value={value} />
    </FormField>
  );
}

export function GoalSection({
  draft,
  errors,
  locked,
  onChange,
}: {
  draft: StartDraft;
  errors: StartErrors;
  locked: boolean;
  onChange: (patch: Partial<StartDraft>) => void;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="sr-only">목표와 배경</h3>
      <LongTextField
        error={errors.goal}
        label="목표"
        locked={locked}
        max={GOAL_MAX}
        onChange={(goal) => onChange({ goal })}
        placeholder="예: 주말 예약을 다시 늘린다"
        rows={2}
        value={draft.goal}
      />
      <LongTextField
        error={errors.background}
        label="실행 배경"
        locked={locked}
        max={BACKGROUND_MAX}
        onChange={(background) => onChange({ background })}
        placeholder="예: 11월 주말 예약이 지난해보다 20% 줄어 주말 가격을 내렸다"
        rows={3}
        value={draft.background}
      />
    </section>
  );
}

// ---------------------------------------------------------------- 묶음 2: 지표

export type SuggestView = {
  loading: boolean;
  reason: string | null;
  edited: boolean;
  notMatched: boolean;
  error: string | null;
  /** 이유 칸 접기를 새 결과마다 처음으로 돌린다 */
  version: number;
};

export type ObjectsView =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: MetricObjectType[] };

function SuggestButton({
  loading,
  hasResult,
  blocked,
  describedBy,
  onClick,
}: {
  loading: boolean;
  hasResult: boolean;
  blocked: boolean;
  describedBy?: string;
  onClick: () => void;
}) {
  const iconClass = 'size-3.5 text-[var(--brand)] md:size-4';
  const label = loading ? '찾는 중' : hasResult ? '다시 생성' : '지표 자동 생성';

  // 꺼짐은 disabled가 아니라 aria-disabled(생성 중에도 포커스가 버튼에 남게, 디자인 4-4)
  return (
    <button
      aria-describedby={describedBy}
      aria-disabled={blocked ? true : undefined}
      className={`${SMALL_BUTTON_CLASS_NAME} md:h-10 md:rounded-xl md:px-4 md:text-sm md:font-bold ${DISABLED_LOOK}`}
      onClick={onClick}
      type="button"
    >
      {loading ? (
        <AgentSpinner className={iconClass} />
      ) : (
        <Icon className={iconClass} name="sparkles" />
      )}
      {label}
    </button>
  );
}

function MetricHintBox({
  goalFilled,
  hintId,
  canPick,
  onPick,
}: {
  goalFilled: boolean;
  hintId: string;
  canPick: boolean;
  onPick: () => void;
}) {
  return (
    <div className={GRAY_BOX_CLASS_NAME}>
      <p id={hintId}>
        {goalFilled
          ? '[지표 자동 생성]을 누르면 AI가 지표를 골라요.'
          : '목표와 배경을 먼저 적어 주세요. 적고 나서 [지표 자동 생성]을 누르면 AI가 지표를 골라요.'}
      </p>
      <button
        className={`${TEXT_BUTTON_CLASS_NAME} mt-1 text-[var(--brand)] hover:text-[var(--brand)]`}
        disabled={!canPick}
        onClick={onPick}
        type="button"
      >
        직접 고르기
      </button>
    </div>
  );
}

function ReasonBlock({ reason, edited }: { reason: string; edited: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-3 border-t border-[var(--line)]/60 pt-3">
      <h4 className="text-xs font-semibold text-[var(--muted)]">
        {edited ? 'AI가 처음 고른 이유 (지표를 바꿨어요)' : 'AI가 고른 이유'}
      </h4>
      <p
        className={`mt-0.5 text-sm leading-relaxed break-words ${open ? '' : 'line-clamp-3'}`}
        id={id}
      >
        {reason}
      </p>
      {reason.length > 120 ? (
        <button
          aria-controls={id}
          aria-expanded={open}
          className={`${TEXT_BUTTON_CLASS_NAME} mt-1`}
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {open ? '접기' : '더 보기'}
        </button>
      ) : null}
    </div>
  );
}

function MetricSummaryCard({
  label,
  summary,
  editorId,
  editorOpen,
  onToggle,
  suggest,
}: {
  label: string;
  summary: string;
  editorId: string;
  editorOpen: boolean;
  onToggle: () => void;
  suggest: SuggestView;
}) {
  return (
    <div className="rounded-[14px] bg-[var(--background)] px-4 py-3.5 md:px-[18px] md:py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-bold break-words">{label || '이름 없는 지표'}</p>
          <p className="mt-0.5 text-[13px] text-[var(--muted)]">{summary}</p>
        </div>
        <button
          aria-controls={editorId}
          aria-expanded={editorOpen}
          className={TEXT_BUTTON_CLASS_NAME}
          onClick={onToggle}
          type="button"
        >
          {editorOpen ? '접기' : '바꾸기'}
        </button>
      </div>
      {suggest.reason ? (
        <ReasonBlock edited={suggest.edited} key={suggest.version} reason={suggest.reason} />
      ) : null}
    </div>
  );
}

/** F2를 못 가져왔거나 비었을 때 지표 묶음만 막는다(디자인 4-1, 4-4 상태 7) */
function ObjectsProblem({ objects, onRetry }: { objects: ObjectsView; onRetry: () => void }) {
  if (objects.kind === 'error') {
    return (
      <div
        className={`${ERROR_BOX_CLASS_NAME} flex items-center justify-between gap-3`}
        role="alert"
      >
        지표로 쓸 데이터 목록을 가져오지 못했어요.
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <p className={ERROR_BOX_CLASS_NAME} role="alert">
      지표로 쓸 데이터가 없어요. 운영 담당자에게 알려 주세요.
    </p>
  );
}

function SuggestStatus({ suggest }: { suggest: SuggestView }) {
  return (
    <>
      {suggest.error ? (
        <p className={ERROR_BOX_CLASS_NAME} role="alert">
          {suggest.error}
        </p>
      ) : null}
      {suggest.notMatched ? (
        <output className={WARNING_BOX_CLASS_NAME}>{SUGGESTION_NOT_FOUND_TEXT}</output>
      ) : null}
      {suggest.loading ? (
        <output className={`${GRAY_BOX_CLASS_NAME} flex items-center gap-2`}>
          <AgentSpinner />
          지표를 찾고 있어요. 몇 초 걸려요.
        </output>
      ) : null}
    </>
  );
}

export type MetricSectionProps = {
  draft: StartDraft;
  errors: StartErrors;
  objects: ObjectsView;
  summary: string | null;
  goalFilled: boolean;
  suggest: SuggestView;
  suggestBlocked: boolean;
  announce: string;
  editorOpen: boolean;
  onSuggest: () => void;
  onEditorOpen: (open: boolean) => void;
  onMetricChange: (metric: MetricDraft) => void;
  onRetryObjects: () => void;
};

export function MetricSection(props: MetricSectionProps) {
  const hintId = useId();
  const { objects, suggest } = props;
  const blockedObjects =
    objects.kind === 'error' || (objects.kind === 'ready' && objects.list.length === 0);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>지표</h3>
        <SuggestButton
          blocked={props.suggestBlocked}
          describedBy={props.goalFilled ? undefined : hintId}
          hasResult={suggest.reason !== null}
          loading={suggest.loading}
          onClick={props.onSuggest}
        />
      </div>
      <div aria-live="polite" className="sr-only">
        {props.announce}
      </div>
      {blockedObjects ? (
        <ObjectsProblem objects={objects} onRetry={props.onRetryObjects} />
      ) : (
        <MetricBody {...props} hintId={hintId} />
      )}
    </section>
  );
}

function MetricBody({
  draft,
  errors,
  objects,
  summary,
  goalFilled,
  suggest,
  editorOpen,
  onEditorOpen,
  onMetricChange,
  hintId,
}: MetricSectionProps & { hintId: string }) {
  const editorId = 'metric-editor';
  const showSummary = summary !== null && !suggest.loading;
  const showHint = !suggest.loading && !showSummary && !editorOpen;

  return (
    <>
      <SuggestStatus suggest={suggest} />
      {showHint ? (
        <MetricHintBox
          canPick={objects.kind === 'ready'}
          goalFilled={goalFilled}
          hintId={hintId}
          onPick={() => onEditorOpen(true)}
        />
      ) : null}
      {showSummary ? (
        <MetricSummaryCard
          editorId={editorId}
          editorOpen={editorOpen}
          label={draft.metric.label}
          onToggle={() => onEditorOpen(!editorOpen)}
          suggest={suggest}
          summary={summary}
        />
      ) : null}
      {editorOpen && objects.kind === 'ready' ? (
        <FollowUpMetricEditor
          filterErrors={errors.filters}
          id={editorId}
          labelError={errors.label}
          metric={draft.metric}
          objects={objects.list}
          onChange={onMetricChange}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- 묶음 3: 목표값과 관찰

/** AI가 채웠고 직원이 아직 안 고친 칸 표시(디자인 4-5) */
function AiTag({ show }: { show: boolean }) {
  if (!show) {
    return null;
  }

  return (
    <span className="ml-1.5 inline-flex h-5 cursor-default items-center gap-0.5 rounded-md bg-[var(--brand-soft)] px-1.5 align-middle text-[11px] font-semibold text-[var(--brand)]">
      <Icon className="size-[11px]" name="sparkles" />
      <span aria-hidden="true">AI</span>
      <span className="sr-only">AI가 채움</span>
    </span>
  );
}

/** FormField와 같은 줄 모양이되 라벨 뒤에 AI 태그를 둘 수 있다 */
function FieldRow({
  label,
  htmlFor,
  required = false,
  aiFilled,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  aiFilled: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <label className="pt-3 text-sm font-semibold" htmlFor={htmlFor}>
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-[var(--error)]">
            *
          </span>
        ) : null}
        <AiTag show={aiFilled} />
      </label>
      <div className="flex min-w-0 flex-col gap-1.5">
        {children}
        {hint ? <p className="text-xs text-[var(--muted)]">{hint}</p> : null}
      </div>
    </div>
  );
}

function ObservationEndLine({ executedAt, end }: { executedAt: string | null; end: Date }) {
  const passed = end.getTime() < Date.now();

  return (
    <p
      aria-live="polite"
      className={`rounded-[14px] px-4 py-3 text-sm ${
        passed ? 'bg-[var(--warning-soft)] text-[var(--warning)]' : 'bg-[var(--background)]'
      }`}
    >
      {passed ? (
        '관찰 기간이 이미 지났어요. 시작하면 곧 평가해요.'
      ) : (
        <>
          관찰은 결정을 실행한 {formatShortDate(executedAt)} {formatTime(executedAt)}부터 세요.{' '}
          <strong className="font-bold tabular-nums">{formatEndDate(end)}</strong>에 끝나요.
        </>
      )}
    </p>
  );
}

export function ObservationSection({
  draft,
  errors,
  aiFields,
  executedAt,
  end,
  onTouch,
}: {
  draft: StartDraft;
  errors: StartErrors;
  aiFields: Set<AiField>;
  executedAt: string | null;
  end: Date | null;
  onTouch: (field: AiField, patch: Partial<StartDraft>) => void;
}) {
  const baseId = useId();
  const targetId = `${baseId}-target`;
  const daysId = `${baseId}-days`;
  const intervalId = `${baseId}-interval`;

  return (
    <section className="flex flex-col gap-4">
      <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>목표값과 관찰</h3>
      <FieldRow
        aiFilled={aiFields.has('targetValue')}
        hint="적으면 이 값에 닿았는지도 함께 봐요."
        htmlFor={targetId}
        label="목표값"
      >
        <input
          {...invalidProps(errors.targetValue, `${targetId}-error`)}
          className={`${INPUT_CLASS_NAME} w-40 tabular-nums`}
          id={targetId}
          inputMode="decimal"
          onChange={(event) => onTouch('targetValue', { targetValue: event.target.value })}
          placeholder="선택"
          value={draft.targetValue}
        />
        <FieldError id={`${targetId}-error`} text={errors.targetValue} />
      </FieldRow>
      <FieldRow
        aiFilled={aiFields.has('observationDays')}
        htmlFor={daysId}
        label="관찰 기간"
        required
      >
        <div className="relative w-32">
          <input
            {...invalidProps(errors.observationDays, `${daysId}-error`)}
            className={`${INPUT_CLASS_NAME} pr-9 tabular-nums`}
            id={daysId}
            inputMode="numeric"
            onChange={(event) =>
              onTouch('observationDays', { observationDays: event.target.value })
            }
            required
            value={draft.observationDays}
          />
          <span className={INPUT_UNIT_CLASS_NAME}>일</span>
        </div>
        <FieldError id={`${daysId}-error`} text={errors.observationDays} />
      </FieldRow>
      <fieldset
        aria-labelledby={intervalId}
        className="grid gap-2 sm:grid-cols-[9rem_1fr] sm:gap-4"
      >
        <span className="pt-2 text-sm font-semibold" id={intervalId}>
          관찰 주기
          <AiTag show={aiFields.has('observationInterval')} />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap gap-2">
            {INTERVALS.map((interval) => (
              <Chip
                key={interval}
                onClick={() => onTouch('observationInterval', { observationInterval: interval })}
                place="card"
                pressed={draft.observationInterval === interval}
              >
                {INTERVAL_LABELS[interval]}
              </Chip>
            ))}
          </div>
          <p className="text-xs text-[var(--muted)]">한 번 = 기간이 끝날 때만 봐요.</p>
        </div>
      </fieldset>
      {end && !errors.observationDays ? (
        <ObservationEndLine end={end} executedAt={executedAt} />
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- 버튼 줄

export function StartActions({
  missing,
  canStart,
  listHref,
}: {
  missing: string[];
  canStart: boolean;
  listHref: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 md:flex-nowrap">
      <p aria-live="polite" className="w-full text-[13px] text-[var(--muted)] md:mr-auto md:w-auto">
        {missingFieldsText(missing)}
      </p>
      <Link className={`flex-1 md:flex-none ${SECONDARY_BUTTON_CLASS_NAME}`} href={listHref}>
        취소
      </Link>
      <button
        className={`flex-1 md:flex-none ${PRIMARY_BUTTON_CLASS_NAME}`}
        disabled={!canStart}
        type="submit"
      >
        평가 시작
      </button>
    </div>
  );
}
