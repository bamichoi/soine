'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { InquiryStatusBadge } from '@/components/inquiry-status-badge';
import { Modal } from '@/components/modal';
import { ReservationStatusBadge } from '@/components/reservation-status-badge';
import { AdminApiError } from '@/lib/admin-auth-api';
import { formatDayHeadingFrom, formatMonthDay } from '@/lib/calendar';
import {
  DEFAULT_INQUIRY_LIST_QUERY,
  formatInquiryDate,
  formatSeoulDateTime,
  getFirstLine,
  getInquiry,
  type Inquiry,
  type InquiryDetail,
  KAKAO_NICKNAME_MAX_LENGTH,
  listInquiries,
  toSeoulDateAndTime,
} from '@/lib/choidolsang-inquiries-api';
import type { ReservationCalendarItem } from '@/lib/choidolsang-reservations-api';
import { findInquiryByCodeOrNickname, NICKNAME_SEARCH_LIMIT } from '@/lib/inquiry-search';
import { formatPhone } from '@/lib/phone';
import {
  EMPTY_VALUE,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  INPUT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 초이돌상 일정의 '일정 상세' 모달 (docs/design/choidolsang-schedule-modal.md).
// 1단계: 그날 예약 목록. 2단계: 문의 번호나 카카오톡 닉네임으로 문의를 찾아 예약 폼으로 넘긴다
// (같은 모달 안에서 내용만 바뀜).

/** 달력이 받은 그날 예약. 모달은 따로 불러오지 않는다. */
export type DayReservationsState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; items: ReservationCalendarItem[] };

type ChoidolsangDayDialogProps = {
  /** YYYY-MM-DD */
  date: string;
  /** 한국 기준 오늘 (YYYY-MM-DD) */
  today: string;
  state: DayReservationsState;
  onRetry: () => void;
  onClose: () => void;
};

/** 닉네임으로 여러 건이 맞았을 때 고를 목록 */
type InquiryChoices = { items: Inquiry[]; total: number };

type SearchState =
  | { kind: 'idle' }
  | { kind: 'searching'; query: string }
  | { kind: 'choices'; query: string; choices: InquiryChoices }
  /** 목록에서 고른 문의의 상세를 읽는 중 */
  | { kind: 'loading-choice'; query: string; choices: InquiryChoices }
  /** choices가 있으면 목록에서 고른 문의라 [다른 문의 고르기]로 돌아갈 수 있다. */
  | { kind: 'found'; inquiry: InquiryDetail; choices?: { query: string } & InquiryChoices }
  | { kind: 'not-found'; query: string }
  | { kind: 'error'; query: string };

const LINK_CLASS_NAME = `cursor-pointer rounded-sm font-semibold text-[var(--brand)] underline underline-offset-2 hover:text-[var(--brand-hover)] ${FOCUS_CLASS_NAME}`;

/** 모달 버튼은 모바일 시트에서 꽉 차게 둔다. */
const SHEET_BUTTON_CLASS_NAME = 'max-md:flex-1';

function getDayDescription(date: string, today: string, state: DayReservationsState) {
  if (state.kind !== 'loaded') {
    return undefined;
  }

  const count = state.items.length > 0 ? `예약 ${state.items.length}건` : '예약 없음';

  return date === today ? `오늘 · ${count}` : count;
}

function DayReservationList({
  label,
  state,
  onRetry,
}: {
  label: string;
  state: DayReservationsState;
  onRetry: () => void;
}) {
  if (state.kind === 'loading') {
    return <p className="py-10 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>;
  }

  if (state.kind === 'error') {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
        <p className="text-sm text-[var(--error)]">예약 일정을 불러오지 못했습니다.</p>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  if (state.items.length === 0) {
    return <p className="py-10 text-center text-sm text-[var(--muted)]">이날은 예약이 없습니다.</p>;
  }

  return (
    <ul aria-label={`${label} 예약`} className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">
      {state.items.map((item) => (
        <li key={item.code}>
          <Link
            className={`group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-3 transition hover:bg-[var(--background)] max-md:px-2 ${FOCUS_CLASS_NAME}`}
            href={`/choidolsang/reservations/${item.code}`}
          >
            <span className="w-12 shrink-0 text-[15px] font-extrabold tabular-nums">
              {toSeoulDateAndTime(item.eventAt).time}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{item.customerName}</span>
              <span className="block truncate text-[13px] text-[var(--muted)]">
                {item.conceptName} · {item.eventLocation}
              </span>
              <span className="block text-[13px] text-[var(--muted)] tabular-nums">
                {formatPhone(item.customerPhone)}
              </span>
            </span>
            <ReservationStatusBadge status={item.status} />
            <Icon
              className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5 max-md:hidden"
              name="chevron-right"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 예약 폼으로 넘길 수 있는 문의. 백엔드 RESERVABLE_INQUIRY_STATUSES와 같은 조건이다. */
function isReservable(inquiry: InquiryDetail): boolean {
  return (
    (inquiry.status === 'pending' || inquiry.status === 'rejected') && !inquiry.reservationCode
  );
}

function ReservationLink({ code }: { code: string | null }) {
  return code ? (
    <>
      {' '}
      <Link className={LINK_CLASS_NAME} href={`/choidolsang/reservations/${code}`}>
        예약 보기
      </Link>
    </>
  ) : null;
}

/** 찾은 문의 카드 아래 안내 */
function InquiryNotes({ inquiry, date }: { inquiry: InquiryDetail; date: string }) {
  if (inquiry.status === 'cancelled') {
    return (
      <p className="mt-3 text-[13px] text-[var(--muted)]">
        예약이 취소된 문의라 다시 예약할 수 없습니다.
        <ReservationLink code={inquiry.reservationCode} />
      </p>
    );
  }

  if (!isReservable(inquiry)) {
    return (
      <p className="mt-3 text-[13px] text-[var(--muted)]">
        이미 예약확정된 문의입니다.
        <ReservationLink code={inquiry.reservationCode} />
      </p>
    );
  }

  const desiredDate = inquiry.desiredReservationAt
    ? toSeoulDateAndTime(inquiry.desiredReservationAt).date
    : null;
  const notes: ReactNode[] = [];

  if (inquiry.status === 'rejected') {
    notes.push(
      <p className="mt-3 text-[13px] text-[var(--warning)]" key="rejected">
        거절한 문의입니다. 예약하면 예약확정으로 바뀝니다.
      </p>,
    );
  }

  if (desiredDate && desiredDate !== date) {
    notes.push(
      <p
        className={`text-[13px] text-[var(--muted)] ${notes.length > 0 ? 'mt-1' : 'mt-3'}`}
        key="date"
      >
        희망 예약일({formatMonthDay(desiredDate)})과 다른 날입니다. 예약 폼의 행사 날짜는{' '}
        {formatMonthDay(date)}로 채웁니다.
      </p>,
    );
  }

  return <>{notes}</>;
}

function FoundInquiry({
  inquiry,
  date,
  onBackToChoices,
}: {
  inquiry: InquiryDetail;
  date: string;
  /** 닉네임 목록에서 고른 문의면 목록으로 돌아간다. */
  onBackToChoices?: () => void;
}) {
  return (
    <>
      {onBackToChoices ? (
        <button
          className={`mb-3 inline-flex cursor-pointer items-center gap-1 rounded-sm text-[13px] font-semibold text-[var(--muted)] hover:text-[var(--foreground)] ${FOCUS_CLASS_NAME}`}
          onClick={onBackToChoices}
          type="button"
        >
          <Icon className="size-3.5" name="chevron-left" />
          다른 문의 고르기
        </button>
      ) : null}
      <article aria-label="찾은 문의" className="rounded-xl bg-[var(--background)] p-4">
        <div className="flex items-center justify-between gap-3">
          <span className={`font-mono text-[13px] ${FAINT_CLASS_NAME}`} translate="no">
            {inquiry.code}
          </span>
          <InquiryStatusBadge status={inquiry.status} />
        </div>
        <p className="mt-2 line-clamp-2 text-[15px] font-bold break-words">
          {getFirstLine(inquiry.content)}
        </p>
        <dl className="mt-3 grid grid-cols-[100px_minmax(0,1fr)] gap-y-1 text-[13px]">
          <dt className="text-[var(--muted)]">카카오톡 닉네임</dt>
          <dd className="font-semibold break-words">{inquiry.kakaoNickname}</dd>
          <dt className="text-[var(--muted)]">문의일</dt>
          <dd className="font-semibold tabular-nums">{formatInquiryDate(inquiry.inquiredOn)}</dd>
          <dt className="text-[var(--muted)]">희망 예약일시</dt>
          <dd className="font-semibold tabular-nums">
            {inquiry.desiredReservationAt
              ? formatSeoulDateTime(inquiry.desiredReservationAt)
              : EMPTY_VALUE}
          </dd>
          <dt className="text-[var(--muted)]">장소</dt>
          <dd className="font-semibold break-words">{inquiry.location ?? EMPTY_VALUE}</dd>
        </dl>
      </article>
      <InquiryNotes date={date} inquiry={inquiry} />
    </>
  );
}

/** 닉네임이 맞는 문의가 여러 건일 때 고르는 목록 (최근 문의일 순) */
function InquiryChoiceList({
  choices,
  isLoading,
  onSelect,
}: {
  choices: InquiryChoices;
  isLoading: boolean;
  onSelect: (inquiry: Inquiry) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-[13px] text-[var(--muted)]">
        {choices.total > choices.items.length
          ? `${choices.total.toLocaleString()}건 중 최근 ${choices.items.length}건입니다. 닉네임을 더 자세히 입력하면 좁혀집니다.`
          : `${choices.items.length}건을 찾았습니다. 예약할 문의를 골라 주세요.`}
      </p>
      <ul aria-label="찾은 문의 목록" className="-mx-3 flex flex-col gap-0.5 max-md:-mx-2">
        {choices.items.map((inquiry) => (
          <li key={inquiry.code}>
            <button
              className={`group flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[var(--background)] disabled:cursor-wait max-md:px-2 ${FOCUS_CLASS_NAME}`}
              disabled={isLoading}
              onClick={() => onSelect(inquiry)}
              type="button"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-[15px] font-bold">{inquiry.kakaoNickname}</span>
                  <span
                    className={`shrink-0 font-mono text-[12px] ${FAINT_CLASS_NAME}`}
                    translate="no"
                  >
                    {inquiry.code}
                  </span>
                </span>
                <span className="block truncate text-[13px] text-[var(--muted)]">
                  <span className="tabular-nums">
                    문의일 {formatInquiryDate(inquiry.inquiredOn)}
                  </span>
                  {' · '}
                  {getFirstLine(inquiry.content)}
                </span>
              </span>
              <InquiryStatusBadge status={inquiry.status} />
              <Icon
                className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5 max-md:hidden"
                name="chevron-right"
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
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
  date,
  onRetry,
  onSelectChoice,
  onBackToChoices,
}: {
  state: SearchState;
  date: string;
  onRetry: () => void;
  onSelectChoice: (inquiry: Inquiry) => void;
  onBackToChoices: () => void;
}) {
  switch (state.kind) {
    case 'idle':
      return null;
    case 'searching':
      return <ResultMessage>찾고 있습니다.</ResultMessage>;
    case 'choices':
    case 'loading-choice':
      return (
        <InquiryChoiceList
          choices={state.choices}
          isLoading={state.kind === 'loading-choice'}
          onSelect={onSelectChoice}
        />
      );
    case 'not-found':
      return (
        <ResultMessage>
          <span>
            <strong className="break-all text-[var(--foreground)]">‘{state.query}’</strong> 문의를
            찾지 못했습니다.
            <br />
            문의 번호나 카카오톡 닉네임을 다시 확인해 주세요.
          </span>
        </ResultMessage>
      );
    case 'error':
      return (
        <ResultMessage>
          <span className="text-[var(--error)]">
            문의를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
          </span>
          <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
            다시 시도
          </button>
        </ResultMessage>
      );
    case 'found':
      return (
        <FoundInquiry
          date={date}
          inquiry={state.inquiry}
          onBackToChoices={state.choices ? onBackToChoices : undefined}
        />
      );
  }
}

function InquirySearch({
  query,
  inputRef,
  isSearching,
  onQueryChange,
  onSearch,
  children,
}: {
  query: string;
  inputRef: RefObject<HTMLInputElement | null>;
  isSearching: boolean;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  /** 찾은 결과 */
  children: ReactNode;
}) {
  const messageId = useId();

  return (
    <div>
      <div className="flex gap-2">
        <input
          aria-describedby={messageId}
          aria-label="문의 번호 또는 카카오톡 닉네임"
          autoComplete="off"
          className={INPUT_CLASS_NAME}
          data-autofocus
          maxLength={KAKAO_NICKNAME_MAX_LENGTH}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSearch();
            }
          }}
          placeholder="예: 7K3FQ9AM 또는 하늘맘"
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
        8자리 문의 번호나 카카오톡 닉네임 일부를 입력해 주세요.
      </p>
      <div aria-live="polite" className="mt-5 min-h-40">
        {children}
      </div>
    </div>
  );
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof AdminApiError && error.status === 404;
}

/** 문의 번호로 상세를 읽는다. 없으면 null */
async function getInquiryOrNull(code: string): Promise<InquiryDetail | null> {
  try {
    return await getInquiry(code);
  } catch (error) {
    if (isNotFoundError(error)) {
      return null;
    }

    throw error;
  }
}

/** 카카오톡 닉네임 부분 일치. 최근 문의일 순 최대 NICKNAME_SEARCH_LIMIT건 */
async function searchInquiriesByNickname(nickname: string) {
  const { items, pagination } = await listInquiries({
    ...DEFAULT_INQUIRY_LIST_QUERY,
    field: 'kakaoNickname',
    order: 'desc',
    q: nickname,
    size: NICKNAME_SEARCH_LIMIT,
    sort: 'inquiredOn',
  });

  return { items, total: pagination.total };
}

export function ChoidolsangDayDialog({
  date,
  today,
  state,
  onRetry,
  onClose,
}: ChoidolsangDayDialogProps) {
  const router = useRouter();
  const [step, setStep] = useState<'day' | 'add'>('day');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  const inputRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  // 단계를 바꿀 때만 포커스를 옮긴다(처음 열 때는 Modal이 제목에 준다).
  const pendingFocusRef = useRef(false);
  // 입력을 고치면 이전 요청 결과를 버리려고 요청마다 번호를 붙인다.
  const requestIdRef = useRef(0);
  const heading = formatDayHeadingFrom(date, today);

  useEffect(() => {
    if (!pendingFocusRef.current) {
      return;
    }

    pendingFocusRef.current = false;

    if (step === 'add') {
      inputRef.current?.focus();
    } else {
      addButtonRef.current?.focus();
    }
  }, [step]);

  function changeStep(next: 'day' | 'add') {
    pendingFocusRef.current = true;
    setStep(next);
  }

  function resetSearch() {
    requestIdRef.current += 1;
    setSearch({ kind: 'idle' });
  }

  /** 요청 번호를 새로 받는다. 돌아왔을 때 번호가 같아야 결과를 쓴다. */
  function nextRequestId() {
    requestIdRef.current += 1;
    return requestIdRef.current;
  }

  async function runSearch(text: string) {
    const requestId = nextRequestId();
    setSearch({ kind: 'searching', query: text });

    try {
      const outcome = await findInquiryByCodeOrNickname(text, {
        getByCode: getInquiryOrNull,
        searchByNickname: searchInquiriesByNickname,
      });

      if (requestIdRef.current !== requestId) {
        return;
      }

      if (outcome.kind === 'found') {
        setSearch({ inquiry: outcome.inquiry, kind: 'found' });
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

  async function selectChoice(inquiry: Inquiry) {
    if (search.kind !== 'choices') {
      return;
    }

    const { choices, query: searchedQuery } = search;
    const requestId = nextRequestId();
    setSearch({ choices, kind: 'loading-choice', query: searchedQuery });

    try {
      const detail = await getInquiry(inquiry.code);

      if (requestIdRef.current === requestId) {
        setSearch({
          choices: { ...choices, query: searchedQuery },
          inquiry: detail,
          kind: 'found',
        });
      }
    } catch (error) {
      if (requestIdRef.current === requestId) {
        setSearch(
          isNotFoundError(error)
            ? { kind: 'not-found', query: searchedQuery }
            : { kind: 'error', query: searchedQuery },
        );
      }
    }
  }

  function backToChoices() {
    if (search.kind === 'found' && search.choices) {
      const { query: searchedQuery, ...choices } = search.choices;
      nextRequestId();
      setSearch({ choices, kind: 'choices', query: searchedQuery });
    }
  }

  function handleSearch() {
    if (!query.trim() || search.kind === 'searching') {
      return;
    }

    void runSearch(query.trim());
  }

  const canReserve = search.kind === 'found' && isReservable(search.inquiry);

  const isAddStep = step === 'add';

  return (
    <Modal
      closeOnBackdropClick
      description={
        isAddStep
          ? `${heading}에 연결할 문의를 문의 번호나 카카오톡 닉네임으로 찾아 주세요.`
          : getDayDescription(date, today, state)
      }
      focusTitleOnOpen
      footer={
        isAddStep ? (
          <div className="flex gap-2 max-md:w-full max-md:flex-col-reverse">
            <button
              className={`${SECONDARY_BUTTON_CLASS_NAME} max-md:w-full`}
              onClick={() => {
                resetSearch();
                setQuery('');
                changeStep('day');
              }}
              type="button"
            >
              이전
            </button>
            <button
              className={`${PRIMARY_BUTTON_CLASS_NAME} max-md:w-full`}
              disabled={!canReserve}
              onClick={() => {
                if (search.kind === 'found') {
                  const params = new URLSearchParams({ date, inquiry: search.inquiry.code });
                  router.push(`/choidolsang/reservations/new?${params.toString()}`);
                }
              }}
              type="button"
            >
              이 문의로 예약 일정 추가
            </button>
          </div>
        ) : (
          <button
            className={`${PRIMARY_BUTTON_CLASS_NAME} ${SHEET_BUTTON_CLASS_NAME}`}
            onClick={() => changeStep('add')}
            ref={addButtonRef}
            type="button"
          >
            <Icon className="size-4" name="plus" />
            예약 일정 추가
          </button>
        )
      }
      isOpen
      onClose={onClose}
      sheetOnMobile
      title={isAddStep ? '예약 일정 추가' : heading}
      widthClassName="w-[min(34rem,calc(100vw-2rem))]"
    >
      {isAddStep ? (
        <InquirySearch
          inputRef={inputRef}
          isSearching={search.kind === 'searching'}
          onQueryChange={(value) => {
            setQuery(value);
            resetSearch();
          }}
          onSearch={handleSearch}
          query={query}
        >
          <SearchResult
            date={date}
            onBackToChoices={backToChoices}
            onRetry={() => {
              if (search.kind === 'error') {
                void runSearch(search.query);
              }
            }}
            onSelectChoice={(inquiry) => void selectChoice(inquiry)}
            state={search}
          />
        </InquirySearch>
      ) : (
        // 예약이 적어도 목록이 버튼 바로 위에 붙지 않게 최소 높이와 아래 여백을 둔다.
        <div className="min-h-48 pb-6 max-md:min-h-40">
          <DayReservationList label={heading} onRetry={onRetry} state={state} />
        </div>
      )}
    </Modal>
  );
}
