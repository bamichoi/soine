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
  formatInquiryDate,
  formatSeoulDateTime,
  getFirstLine,
  getInquiry,
  type InquiryDetail,
  toSeoulDateAndTime,
} from '@/lib/choidolsang-inquiries-api';
import type { ReservationCalendarItem } from '@/lib/choidolsang-reservations-api';
import { normalizeInquiryCodeInput } from '@/lib/inquiry-code';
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
// 1단계: 그날 예약 목록. 2단계: 문의 번호로 문의를 찾아 예약 폼으로 넘긴다(같은 모달 안에서 내용만 바뀜).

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

type SearchState =
  | { kind: 'idle' }
  | { kind: 'invalid' }
  | { kind: 'searching'; code: string }
  | { kind: 'found'; inquiry: InquiryDetail }
  | { kind: 'not-found'; code: string }
  | { kind: 'error'; code: string };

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

function FoundInquiry({ inquiry, date }: { inquiry: InquiryDetail; date: string }) {
  return (
    <>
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
        <dl className="mt-3 grid grid-cols-[84px_minmax(0,1fr)] gap-y-1 text-[13px]">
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
}: {
  state: SearchState;
  date: string;
  onRetry: () => void;
}) {
  switch (state.kind) {
    case 'idle':
    case 'invalid':
      return null;
    case 'searching':
      return <ResultMessage>찾고 있습니다.</ResultMessage>;
    case 'not-found':
      return (
        <ResultMessage>
          <span>
            <strong className="font-mono text-[var(--foreground)]" translate="no">
              ‘{state.code}’
            </strong>{' '}
            문의를 찾지 못했습니다.
            <br />
            번호를 다시 확인해 주세요.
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
      return <FoundInquiry date={date} inquiry={state.inquiry} />;
  }
}

function InquirySearch({
  date,
  query,
  state,
  inputRef,
  onQueryChange,
  onSearch,
  onRetry,
}: {
  date: string;
  query: string;
  state: SearchState;
  inputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (value: string) => void;
  onSearch: () => void;
  onRetry: () => void;
}) {
  const messageId = useId();
  const isInvalid = state.kind === 'invalid';

  return (
    <div>
      <div className="flex gap-2">
        <input
          aria-describedby={messageId}
          aria-invalid={isInvalid || undefined}
          aria-label="문의 번호"
          autoCapitalize="characters"
          autoComplete="off"
          className={`${INPUT_CLASS_NAME} font-mono tracking-wide uppercase placeholder:font-sans placeholder:tracking-normal placeholder:normal-case`}
          data-autofocus
          maxLength={20}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSearch();
            }
          }}
          placeholder="예: 7K3FQ9AM"
          ref={inputRef}
          spellCheck={false}
          type="text"
          value={query}
        />
        <button
          className={`${SECONDARY_BUTTON_CLASS_NAME} h-11`}
          disabled={!query.trim() || state.kind === 'searching'}
          onClick={onSearch}
          type="button"
        >
          찾기
        </button>
      </div>
      {isInvalid ? (
        <p className="mt-1.5 text-xs text-[var(--error)]" id={messageId}>
          문의 번호는 영문과 숫자로 입력해 주세요.
        </p>
      ) : (
        <p className={`mt-1.5 text-xs ${FAINT_CLASS_NAME}`} id={messageId}>
          문의 목록·상세에 있는 8자리 번호입니다.
        </p>
      )}
      <div aria-live="polite" className="mt-5 min-h-40">
        <SearchResult date={date} onRetry={onRetry} state={state} />
      </div>
    </div>
  );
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
  // 번호를 고치면 이전 요청 결과를 버리려고 요청마다 번호를 붙인다.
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

  async function runSearch(code: string) {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setSearch({ code, kind: 'searching' });

    try {
      const inquiry = await getInquiry(code);

      if (requestIdRef.current === requestId) {
        setSearch({ inquiry, kind: 'found' });
      }
    } catch (error) {
      if (requestIdRef.current === requestId) {
        setSearch(
          error instanceof AdminApiError && error.status === 404
            ? { code, kind: 'not-found' }
            : { code, kind: 'error' },
        );
      }
    }
  }

  function handleSearch() {
    if (!query.trim() || search.kind === 'searching') {
      return;
    }

    const code = normalizeInquiryCodeInput(query);

    if (!code) {
      resetSearch();
      setSearch({ kind: 'invalid' });
      return;
    }

    void runSearch(code);
  }

  const canReserve = search.kind === 'found' && isReservable(search.inquiry);

  const isAddStep = step === 'add';

  return (
    <Modal
      closeOnBackdropClick
      description={
        isAddStep
          ? `${heading}에 연결할 문의 번호를 입력해 주세요.`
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
          date={date}
          inputRef={inputRef}
          onQueryChange={(value) => {
            setQuery(value);
            resetSearch();
          }}
          onRetry={() => {
            if (search.kind === 'error') {
              void runSearch(search.code);
            }
          }}
          onSearch={handleSearch}
          query={query}
          state={search}
        />
      ) : (
        <DayReservationList label={heading} onRetry={onRetry} state={state} />
      )}
    </Modal>
  );
}
