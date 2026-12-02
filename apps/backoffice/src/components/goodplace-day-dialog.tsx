'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { GoodplaceStatusBadge } from '@/components/goodplace-status-badge';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { AdminApiError } from '@/lib/admin-auth-api';
import { formatDayHeadingFrom } from '@/lib/calendar';
import { formatSeoulDateTime, toSeoulDateAndTime } from '@/lib/choidolsang-inquiries-api';
import {
  addMeetingSchedule,
  getMeeting,
  getMeetingScheduleConflict,
  listMeetings,
  type MeetingSummary,
} from '@/lib/goodplace-cases-api';
import { formatManwon, formatMeetingSequence } from '@/lib/goodplace-format';
import {
  CONTRACTABLE_MEETING_STATUSES,
  findMeetingByCodeOrCustomer,
  MEETING_SEARCH_LIMIT,
  type MeetingSearchField,
  SCHEDULE_LOCKED_MEETING_STATUS,
} from '@/lib/goodplace-meeting-search';
import type { GoodplaceScheduleItem } from '@/lib/goodplace-schedule-api';
import { CONTRACT_STATUS_LABELS, MEETING_STATUS_LABELS } from '@/lib/goodplace-status';
import { EMPTY_LIST_QUERY } from '@/lib/list-query';
import { formatPhone } from '@/lib/phone';
import {
  EMPTY_VALUE,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  INPUT_CLASS_NAME,
  INPUT_TEXTAREA_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TAG_CLASS_NAME,
} from '@/lib/ui';

// 굿플레이스 일정의 날짜 모달 (docs/design/goodplace-schedule-modal.md 2절).
// day: 그날 일정 목록 → choose: 무엇을 더할지 → schedule: 미팅을 찾아 일정 추가(모달 안에서 저장)
// / contract: 미팅을 찾아 계약 폼으로 이동. 새 미팅은 choose에서 바로 미팅 폼으로 간다.
// 단계는 같은 모달 안에서 내용만 바꾸고 주소에 남기지 않는다.

/** 달력이 받은 그날 일정. 모달은 따로 불러오지 않는다. */
export type DayScheduleState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; items: GoodplaceScheduleItem[] };

type GoodplaceDayDialogProps = {
  /** YYYY-MM-DD */
  date: string;
  /** 한국 기준 오늘 (YYYY-MM-DD) */
  today: string;
  state: DayScheduleState;
  onRetry: () => void;
  /** 미팅 일정을 더한 뒤 달력을 다시 불러온다. */
  onSaved: () => void;
  onClose: () => void;
};

type Step = 'day' | 'choose' | 'schedule' | 'contract';

type MeetingChoices = { items: MeetingSummary[]; total: number };

type SearchState =
  | { kind: 'idle' }
  | { kind: 'searching'; query: string }
  | { kind: 'choices'; query: string; choices: MeetingChoices }
  /** choices가 있으면 목록에서 고른 미팅이라 [다른 미팅 고르기]로 돌아갈 수 있다. */
  | { kind: 'found'; meeting: MeetingSummary; choices?: { query: string } & MeetingChoices }
  | { kind: 'not-found'; query: string }
  | { kind: 'error'; query: string };

const LINK_CLASS_NAME = `cursor-pointer rounded-sm font-semibold text-[var(--brand)] underline underline-offset-2 hover:text-[var(--brand-hover)] ${FOCUS_CLASS_NAME}`;

/** 모달 버튼은 모바일 시트에서 꽉 차게 둔다. */
const SHEET_BUTTON_CLASS_NAME = 'max-md:flex-1';

/** 미팅 일정 줄과 목록 결과 줄 */
const ROW_LINK_CLASS_NAME = `group flex cursor-pointer items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-[var(--background)] max-md:px-2 ${FOCUS_CLASS_NAME}`;

/** 무엇을 더할지 고르는 줄 */
const CHOICE_CLASS_NAME = `group flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[var(--background)] px-4 py-3.5 text-left transition hover:bg-[var(--line)]/60 ${FOCUS_CLASS_NAME}`;

const FIELD_LABEL_CLASS_NAME = 'mb-1.5 block text-[13px] font-semibold text-[var(--muted)]';

function getDayDescription(date: string, today: string, state: DayScheduleState) {
  if (state.kind !== 'loaded') {
    return undefined;
  }

  const count = state.items.length > 0 ? `일정 ${state.items.length}건` : '일정 없음';

  return date === today ? `오늘 · ${count}` : count;
}

function CaseCode({ code }: { code: string }) {
  return (
    <span className={`font-mono text-xs ${FAINT_CLASS_NAME}`} translate="no">
      {code}
    </span>
  );
}

function RowArrow() {
  return (
    <Icon
      className="mt-1 size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5 max-md:hidden"
      name="chevron-right"
    />
  );
}

/** 그날 일정 한 줄. 미팅은 미팅 상세, 계약·잔금은 계약 상세로 간다. */
function DayItemRow({ item }: { item: GoodplaceScheduleItem }) {
  if (item.kind === 'meeting') {
    return (
      <Link className={ROW_LINK_CLASS_NAME} href={`/goodplace/meetings/${item.caseCode}`}>
        <span className="w-12 shrink-0 pt-px text-[15px] font-extrabold tabular-nums">
          {toSeoulDateAndTime(item.meetAt).time}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[15px] font-bold">{item.customerName}</span>
            <span className={TAG_CLASS_NAME}>{formatMeetingSequence(item.sequence)}</span>
          </span>
          <span className="block truncate text-[13px] text-[var(--muted)]">
            케이스 <CaseCode code={item.caseCode} /> · {item.title}
          </span>
          {item.memo ? (
            <span className={`mt-0.5 line-clamp-2 text-[13px] break-words ${FAINT_CLASS_NAME}`}>
              {item.memo}
            </span>
          ) : null}
        </span>
        <RowArrow />
      </Link>
    );
  }

  const isBalance = item.kind === 'balance';

  return (
    <Link className={ROW_LINK_CLASS_NAME} href={`/goodplace/contracts/${item.id}`}>
      <span
        className={`w-12 shrink-0 pt-px text-[13px] font-bold ${
          isBalance ? 'text-[var(--warning)]' : 'text-[var(--success)]'
        }`}
      >
        {isBalance ? '잔금' : '계약'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold">{item.listingName}</span>
        <span className="block truncate text-[13px] text-[var(--muted)]">
          {item.customerName} · 케이스 <CaseCode code={item.caseCode} />
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {isBalance ? (
          <span className="text-[13px] font-bold whitespace-nowrap tabular-nums">
            잔금 {formatManwon(item.balance)}
          </span>
        ) : null}
        <GoodplaceStatusBadge label={CONTRACT_STATUS_LABELS[item.status]} status={item.status} />
      </span>
      <RowArrow />
    </Link>
  );
}

function DayItemList({
  label,
  state,
  onRetry,
}: {
  label: string;
  state: DayScheduleState;
  onRetry: () => void;
}) {
  if (state.kind === 'loading') {
    return <p className="py-10 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>;
  }

  if (state.kind === 'error') {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
        <p className="text-sm text-[var(--error)]">일정을 불러오지 못했습니다.</p>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  if (state.items.length === 0) {
    return <p className="py-10 text-center text-sm text-[var(--muted)]">이날은 일정이 없습니다.</p>;
  }

  return (
    <ul aria-label={`${label} 일정`} className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">
      {state.items.map((item) => (
        <li key={`${item.kind}-${item.id}`}>
          <DayItemRow item={item} />
        </li>
      ))}
    </ul>
  );
}

/** 무엇을 더할지 고르는 세 줄 */
function ChooseStep({
  date,
  firstRef,
  scheduleRef,
  contractRef,
  onPick,
}: {
  date: string;
  firstRef: RefObject<HTMLAnchorElement | null>;
  scheduleRef: RefObject<HTMLButtonElement | null>;
  contractRef: RefObject<HTMLButtonElement | null>;
  onPick: (step: 'schedule' | 'contract') => void;
}) {
  const content = (title: string, description: string) => (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="block text-[13px] text-[var(--muted)]">{description}</span>
      </span>
      <Icon
        className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5"
        name="chevron-right"
      />
    </>
  );

  return (
    <ul className="flex flex-col gap-2">
      <li>
        <Link
          className={CHOICE_CLASS_NAME}
          href={`/goodplace/meetings/new?${new URLSearchParams({ date }).toString()}`}
          ref={firstRef}
        >
          {content('새 미팅', '처음 만나는 손님의 미팅을 만들어요.')}
        </Link>
      </li>
      <li>
        <button
          className={CHOICE_CLASS_NAME}
          onClick={() => onPick('schedule')}
          ref={scheduleRef}
          type="button"
        >
          {content('미팅 일정 추가', '진행 중인 미팅에 다음 만남을 잡아요.')}
        </button>
      </li>
      <li>
        <button
          className={CHOICE_CLASS_NAME}
          onClick={() => onPick('contract')}
          ref={contractRef}
          type="button"
        >
          {content('새 계약', '미팅에서 계약을 시작해요.')}
        </button>
      </li>
    </ul>
  );
}

function MeetingStatusBadge({ meeting }: { meeting: MeetingSummary }) {
  return (
    <GoodplaceStatusBadge label={MEETING_STATUS_LABELS[meeting.status]} status={meeting.status} />
  );
}

function nextMeetingText(meeting: MeetingSummary): string | null {
  if (!meeting.nextMeetAt) {
    return null;
  }

  const { date, time } = toSeoulDateAndTime(meeting.nextMeetAt);
  const [, month, day] = date.split('-').map(Number);

  return `다음 미팅 ${month}월 ${day}일 ${time}`;
}

/** 여러 건이 맞았을 때 고르는 목록 (첫 미팅 최근 순). 고를 수 없는 미팅도 눌러서 이유를 본다. */
function MeetingChoiceList({
  choices,
  onSelect,
}: {
  choices: MeetingChoices;
  onSelect: (meeting: MeetingSummary) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-[13px] text-[var(--muted)]">
        {choices.total > choices.items.length
          ? `${choices.total.toLocaleString()}건 중 최근 ${choices.items.length}건이에요. 케이스 번호로 찾으면 바로 나와요.`
          : `${choices.items.length}건을 찾았어요. 미팅을 골라 주세요.`}
      </p>
      <ul aria-label="찾은 미팅 목록" className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">
        {choices.items.map((meeting) => {
          const next = nextMeetingText(meeting);

          return (
            <li key={meeting.code}>
              <button
                className={`group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[var(--background)] max-md:px-2 ${FOCUS_CLASS_NAME}`}
                onClick={() => onSelect(meeting)}
                type="button"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-[15px] font-bold">{meeting.customer.name}</span>
                    <span
                      className={`shrink-0 font-mono text-[12px] ${FAINT_CLASS_NAME}`}
                      translate="no"
                    >
                      {meeting.code}
                    </span>
                  </span>
                  <span className="block truncate text-[13px] text-[var(--muted)]">
                    {meeting.title} ·{' '}
                    <span className="tabular-nums">{formatPhone(meeting.customer.phone)}</span>
                  </span>
                  {next ? (
                    <span className={`block text-[13px] tabular-nums ${FAINT_CLASS_NAME}`}>
                      {next}
                    </span>
                  ) : null}
                </span>
                <MeetingStatusBadge meeting={meeting} />
                <Icon
                  className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5 max-md:hidden"
                  name="chevron-right"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MeetingLink({ code }: { code: string }) {
  return (
    <>
      {' '}
      <Link className={LINK_CLASS_NAME} href={`/goodplace/meetings/${code}`}>
        미팅 보기
      </Link>
    </>
  );
}

/** 계약을 시작할 수 없는 미팅의 이유. 계약할 수 있으면 null */
function contractBlockedText(meeting: MeetingSummary): string | null {
  if ((CONTRACTABLE_MEETING_STATUSES as readonly string[]).includes(meeting.status)) {
    return null;
  }

  switch (meeting.status) {
    case 'contracting':
      return '이미 계약중인 미팅이에요.';
    case 'contracted':
      return '계약이 끝난 미팅이에요.';
    default:
      return '진행중단된 미팅이에요.';
  }
}

const STOPPED_TEXT = '진행중단된 미팅이에요. 미팅을 재개한 뒤 일정을 더해 주세요.';

/** 고른 미팅 카드와 그 아래 안내 */
function FoundMeeting({
  meeting,
  mode,
  onBackToChoices,
}: {
  meeting: MeetingSummary;
  mode: 'schedule' | 'contract';
  onBackToChoices?: () => void;
}) {
  const blocked =
    mode === 'schedule'
      ? meeting.status === SCHEDULE_LOCKED_MEETING_STATUS
        ? STOPPED_TEXT
        : null
      : contractBlockedText(meeting);

  return (
    <>
      {onBackToChoices ? (
        <button
          className={`mb-3 inline-flex cursor-pointer items-center gap-1 rounded-sm text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)] ${FOCUS_CLASS_NAME}`}
          onClick={onBackToChoices}
          type="button"
        >
          <Icon className="size-3.5" name="chevron-left" />
          다른 미팅 고르기
        </button>
      ) : null}
      <article aria-label="고른 미팅" className="rounded-xl bg-[var(--background)] p-4">
        <div className="flex items-center justify-between gap-3">
          <span className={`font-mono text-[13px] ${FAINT_CLASS_NAME}`} translate="no">
            {meeting.code}
          </span>
          <MeetingStatusBadge meeting={meeting} />
        </div>
        <p className="mt-2 line-clamp-2 text-[15px] font-bold break-words">{meeting.title}</p>
        <dl className="mt-3 grid grid-cols-[72px_minmax(0,1fr)] gap-y-1 text-[13px]">
          <dt className="text-[var(--muted)]">고객</dt>
          <dd className="font-semibold break-words">{meeting.customer.name}</dd>
          <dt className="text-[var(--muted)]">연락처</dt>
          <dd className="font-semibold tabular-nums">{formatPhone(meeting.customer.phone)}</dd>
          <dt className="text-[var(--muted)]">첫 미팅</dt>
          <dd className="font-semibold tabular-nums">{formatSeoulDateTime(meeting.meetAt)}</dd>
          <dt className="text-[var(--muted)]">다음 미팅</dt>
          <dd className="font-semibold tabular-nums">
            {meeting.nextMeetAt ? formatSeoulDateTime(meeting.nextMeetAt) : EMPTY_VALUE}
          </dd>
        </dl>
      </article>
      {blocked ? (
        <p className="mt-3 text-[13px] text-[var(--muted)]">
          {blocked}
          <MeetingLink code={meeting.code} />
        </p>
      ) : null}
    </>
  );
}

function ResultMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center text-sm text-[var(--muted)]">
      {children}
    </div>
  );
}

function SearchResult({
  state,
  mode,
  onRetry,
  onSelectChoice,
  onBackToChoices,
}: {
  state: SearchState;
  mode: 'schedule' | 'contract';
  onRetry: () => void;
  onSelectChoice: (meeting: MeetingSummary) => void;
  onBackToChoices: () => void;
}) {
  switch (state.kind) {
    case 'idle':
      return null;
    case 'searching':
      return <ResultMessage>찾고 있습니다.</ResultMessage>;
    case 'choices':
      return <MeetingChoiceList choices={state.choices} onSelect={onSelectChoice} />;
    case 'not-found':
      return (
        <ResultMessage>
          <span>
            <strong className="break-all text-[var(--foreground)]">‘{state.query}’</strong>에 맞는
            미팅을 찾지 못했습니다.
            <br />
            케이스 번호나 고객 이름을 다시 확인해 주세요.
          </span>
        </ResultMessage>
      );
    case 'error':
      return (
        <ResultMessage>
          <span className="text-[var(--error)]">
            미팅을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
          </span>
          <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
            다시 시도
          </button>
        </ResultMessage>
      );
    case 'found':
      return (
        <FoundMeeting
          meeting={state.meeting}
          mode={mode}
          onBackToChoices={state.choices ? onBackToChoices : undefined}
        />
      );
  }
}

function MeetingSearch({
  query,
  inputRef,
  isSearching,
  onQueryChange,
  onSearch,
  children,
  after,
}: {
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  isSearching: boolean;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  /** 찾은 결과 (aria-live로 읽힌다) */
  children: ReactNode;
  /** 결과 아래 입력칸 (읽힘 영역 밖) */
  after?: ReactNode;
}) {
  const messageId = useId();

  return (
    <div>
      <div className="flex gap-2">
        <input
          aria-describedby={messageId}
          aria-label="케이스 번호, 고객 이름 또는 연락처"
          autoComplete="off"
          className={INPUT_CLASS_NAME}
          data-autofocus
          maxLength={50}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSearch();
            }
          }}
          placeholder="예: 7K3FQ9AM, 홍길동, 0101234"
          ref={inputRef}
          spellCheck={false}
          type="text"
          value={query}
        />
        <button
          className={`${SECONDARY_BUTTON_CLASS_NAME} h-11`}
          disabled={!query.trim() || isSearching}
          onClick={onSearch}
          type="button"
        >
          찾기
        </button>
      </div>
      <p className={`mt-1.5 text-xs ${FAINT_CLASS_NAME}`} id={messageId}>
        케이스 번호, 고객 이름, 연락처로 찾아요.
      </p>
      <div aria-live="polite" className="mt-5 min-h-40">
        {children}
      </div>
      {after}
    </div>
  );
}

/** 고른 미팅에 더할 일정 입력(날짜는 고른 날, 시간 필수, 메모 선택) */
function ScheduleFields({
  heading,
  time,
  memo,
  errorMessage,
  timeRef,
  onTimeChange,
  onMemoChange,
}: {
  heading: string;
  time: string;
  memo: string;
  errorMessage: string;
  timeRef: RefObject<HTMLInputElement | null>;
  onTimeChange: (value: string) => void;
  onMemoChange: (value: string) => void;
}) {
  const timeId = useId();
  const memoId = useId();
  const dateHintId = useId();

  return (
    <div className="mt-5 grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <span className={FIELD_LABEL_CLASS_NAME}>날짜</span>
          <p
            aria-describedby={dateHintId}
            className="flex h-11 items-center rounded-xl bg-[var(--background)] px-3.5 text-[15px] font-semibold"
          >
            {heading}
          </p>
          <p className={`mt-1 text-xs ${FAINT_CLASS_NAME}`} id={dateHintId}>
            다른 날은 달력에서 골라 주세요.
          </p>
        </div>
        <div className="min-w-0">
          <label className={FIELD_LABEL_CLASS_NAME} htmlFor={timeId}>
            시간 <span className="text-[var(--error)]">*</span>
          </label>
          <input
            className={INPUT_CLASS_NAME}
            id={timeId}
            onChange={(event) => onTimeChange(event.target.value)}
            ref={timeRef}
            required
            step={600}
            type="time"
            value={time}
          />
        </div>
      </div>
      <div>
        <label className={FIELD_LABEL_CLASS_NAME} htmlFor={memoId}>
          메모
        </label>
        <textarea
          className={INPUT_TEXTAREA_CLASS_NAME}
          id={memoId}
          maxLength={1000}
          onChange={(event) => onMemoChange(event.target.value)}
          placeholder="예: 연남동 매물 2곳 같이 보기"
          rows={3}
          value={memo}
        />
      </div>
      {errorMessage ? (
        <p className={ERROR_BOX_CLASS_NAME} role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof AdminApiError && error.status === 404;
}

/** 케이스 번호로 미팅을 읽는다. 없으면 null */
async function getMeetingOrNull(code: string): Promise<MeetingSummary | null> {
  try {
    return await getMeeting(code);
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }

    throw error;
  }
}

/** 연락처·고객 이름으로 미팅 목록 검색. 첫 미팅 최근 순 최대 MEETING_SEARCH_LIMIT건 */
async function searchMeetings(field: MeetingSearchField, q: string) {
  const { items, pagination } = await listMeetings({
    ...EMPTY_LIST_QUERY,
    field,
    order: 'desc',
    q,
    size: MEETING_SEARCH_LIMIT,
    sort: 'meetAt',
  });

  return { items, total: pagination.total };
}

function scheduleSaveErrorText(error: unknown): string {
  switch (getMeetingScheduleConflict(error)) {
    case 'taken':
      return '이 미팅에 같은 시각 일정이 이미 있어요.';
    case 'stopped':
      return '진행중단된 미팅이라 일정을 더할 수 없어요.';
    default:
      return '일정을 더하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
}

const STEP_TITLES: Record<Exclude<Step, 'day'>, string> = {
  choose: '일정 추가',
  contract: '새 계약',
  schedule: '미팅 일정 추가',
};

export function GoodplaceDayDialog({
  date,
  today,
  state,
  onRetry,
  onSaved,
  onClose,
}: GoodplaceDayDialogProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('day');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  const [time, setTime] = useState('');
  const [memo, setMemo] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const newMeetingRef = useRef<HTMLAnchorElement>(null);
  const scheduleChoiceRef = useRef<HTMLButtonElement>(null);
  const contractChoiceRef = useRef<HTMLButtonElement>(null);
  // 단계를 바꾸거나 미팅을 고를 때만 포커스를 옮긴다(처음 열 때는 Modal이 제목에 준다).
  const pendingFocusRef = useRef<RefObject<HTMLElement | null> | null>(null);
  // 입력을 고치면 이전 요청 결과를 버리려고 요청마다 번호를 붙인다.
  const requestIdRef = useRef(0);
  const heading = formatDayHeadingFrom(date, today);
  const isSearchStep = step === 'schedule' || step === 'contract';

  useEffect(() => {
    const target = pendingFocusRef.current;

    if (!target) {
      return;
    }

    pendingFocusRef.current = null;
    target.current?.focus();
  });

  function focusLater(target: RefObject<HTMLElement | null>) {
    pendingFocusRef.current = target;
  }

  /** 찾기 입력·결과·시간·메모를 비운다. */
  function resetSearch() {
    requestIdRef.current += 1;
    setQuery('');
    setSearch({ kind: 'idle' });
    setTime('');
    setMemo('');
    setSaveError('');
  }

  function changeStep(next: Step) {
    if (next === 'choose') {
      // [이전]으로 돌아오면 직전 단계에서 누른 줄로, 처음 오면 첫 줄로
      focusLater(
        step === 'schedule'
          ? scheduleChoiceRef
          : step === 'contract'
            ? contractChoiceRef
            : newMeetingRef,
      );
    } else if (next === 'day') {
      focusLater(addButtonRef);
    } else {
      focusLater(inputRef);
    }

    if (step === 'schedule' || step === 'contract') {
      resetSearch();
    }

    setStep(next);
  }

  /** 요청 번호를 새로 받는다. 돌아왔을 때 번호가 같아야 결과를 쓴다. */
  function nextRequestId() {
    requestIdRef.current += 1;
    return requestIdRef.current;
  }

  /** 미팅을 고른 상태로. 일정 추가는 시간 칸, 새 계약은 주 버튼으로 포커스 */
  function select(meeting: MeetingSummary, choices?: { query: string } & MeetingChoices) {
    setSaveError('');
    setSearch({ choices, kind: 'found', meeting });
    focusLater(step === 'schedule' ? timeRef : primaryRef);
  }

  async function runSearch(text: string) {
    const requestId = nextRequestId();
    setSearch({ kind: 'searching', query: text });

    try {
      const outcome = await findMeetingByCodeOrCustomer<MeetingSummary>(text, {
        getByCode: getMeetingOrNull,
        search: searchMeetings,
      });

      if (requestIdRef.current !== requestId) {
        return;
      }

      if (outcome.kind === 'found') {
        select(outcome.meeting);
      } else if (outcome.kind === 'choices') {
        setSearch({
          choices: { items: outcome.items, total: outcome.total },
          kind: 'choices',
          query: text,
        });
      } else {
        setSearch({ kind: 'not-found', query: text });
      }
    } catch {
      if (requestIdRef.current === requestId) {
        setSearch({ kind: 'error', query: text });
      }
    }
  }

  function selectChoice(meeting: MeetingSummary) {
    if (search.kind === 'choices') {
      nextRequestId();
      select(meeting, { ...search.choices, query: search.query });
    }
  }

  function backToChoices() {
    if (search.kind === 'found' && search.choices) {
      const { query: searchedQuery, ...choices } = search.choices;
      nextRequestId();
      setTime('');
      setMemo('');
      setSaveError('');
      setSearch({ choices, kind: 'choices', query: searchedQuery });
    }
  }

  function handleSearch() {
    if (!query.trim() || search.kind === 'searching') {
      return;
    }

    void runSearch(query.trim());
  }

  async function saveSchedule() {
    if (search.kind !== 'found' || !time) {
      return;
    }

    setIsSaving(true);
    setSaveError('');

    try {
      await addMeetingSchedule(search.meeting.code, {
        meetAt: `${date}T${time}:00+09:00`,
        memo: memo.trim() || null,
      });
      // 새 줄이 그날 목록에 보이는 것이 저장 확인이다(따로 알림 없음).
      onSaved();
      changeStep('day');
    } catch (error) {
      setSaveError(scheduleSaveErrorText(error));
    } finally {
      setIsSaving(false);
    }
  }

  const found = search.kind === 'found' ? search.meeting : null;
  const canSaveSchedule =
    step === 'schedule' &&
    found !== null &&
    found.status !== SCHEDULE_LOCKED_MEETING_STATUS &&
    Boolean(time) &&
    !isSaving;
  const canStartContract =
    step === 'contract' && found !== null && contractBlockedText(found) === null;

  function description(): string | undefined {
    switch (step) {
      case 'day':
        return getDayDescription(date, today, state);
      case 'choose':
        return `${heading}에 더할 일정을 골라 주세요.`;
      case 'schedule':
        return `${heading}에 다시 만날 미팅을 찾아 주세요.`;
      case 'contract':
        return `${heading}에 계약할 미팅을 찾아 주세요.`;
    }
  }

  function footer() {
    if (step === 'day') {
      return (
        <button
          className={`${PRIMARY_BUTTON_CLASS_NAME} ${SHEET_BUTTON_CLASS_NAME}`}
          onClick={() => changeStep('choose')}
          ref={addButtonRef}
          type="button"
        >
          <Icon className="size-4" name="plus" />
          일정 추가
        </button>
      );
    }

    const back = (
      <button
        className={`${SECONDARY_BUTTON_CLASS_NAME} ${step === 'choose' ? SHEET_BUTTON_CLASS_NAME : 'max-md:w-full'}`}
        onClick={() => changeStep(step === 'choose' ? 'day' : 'choose')}
        type="button"
      >
        이전
      </button>
    );

    if (step === 'choose') {
      return back;
    }

    return (
      <div className="flex gap-2 max-md:w-full max-md:flex-col-reverse">
        {back}
        {step === 'schedule' ? (
          <button
            className={`${PRIMARY_BUTTON_CLASS_NAME} max-md:w-full`}
            disabled={!canSaveSchedule}
            onClick={() => void saveSchedule()}
            ref={primaryRef}
            type="button"
          >
            {isSaving ? '추가하는 중...' : '미팅 일정 추가'}
          </button>
        ) : (
          <button
            className={`${PRIMARY_BUTTON_CLASS_NAME} max-md:w-full`}
            disabled={!canStartContract}
            onClick={() => {
              if (found) {
                const params = new URLSearchParams({ date, meeting: found.code });
                router.push(`/goodplace/contracts/new?${params.toString()}`);
              }
            }}
            ref={primaryRef}
            type="button"
          >
            이 미팅으로 계약 진행
          </button>
        )}
      </div>
    );
  }

  return (
    <Modal
      closeOnBackdropClick
      description={description()}
      focusTitleOnOpen
      footer={footer()}
      isOpen
      onClose={onClose}
      sheetOnMobile
      title={step === 'day' ? heading : STEP_TITLES[step]}
      widthClassName="w-[min(34rem,calc(100vw-2rem))]"
    >
      {step === 'day' ? (
        // 일정이 적어도 목록이 버튼 바로 위에 붙지 않게 최소 높이와 아래 여백을 둔다.
        <div className="min-h-48 pb-6 max-md:min-h-40">
          <DayItemList label={heading} onRetry={onRetry} state={state} />
        </div>
      ) : null}

      {step === 'choose' ? (
        <ChooseStep
          contractRef={contractChoiceRef}
          date={date}
          firstRef={newMeetingRef}
          onPick={changeStep}
          scheduleRef={scheduleChoiceRef}
        />
      ) : null}

      {isSearchStep ? (
        <MeetingSearch
          after={
            step === 'schedule' && found && found.status !== SCHEDULE_LOCKED_MEETING_STATUS ? (
              <ScheduleFields
                errorMessage={saveError}
                heading={heading}
                memo={memo}
                onMemoChange={setMemo}
                onTimeChange={setTime}
                time={time}
                timeRef={timeRef}
              />
            ) : null
          }
          inputRef={inputRef}
          isSearching={search.kind === 'searching'}
          onQueryChange={(value) => {
            setQuery(value);
            requestIdRef.current += 1;
            setSearch({ kind: 'idle' });
            setTime('');
            setMemo('');
            setSaveError('');
          }}
          onSearch={handleSearch}
          query={query}
        >
          <SearchResult
            mode={step === 'contract' ? 'contract' : 'schedule'}
            onBackToChoices={backToChoices}
            onRetry={() => {
              if (search.kind === 'error') {
                void runSearch(search.query);
              }
            }}
            onSelectChoice={selectChoice}
            state={search}
          />
        </MeetingSearch>
      ) : null}
    </Modal>
  );
}
