'use client';

import Link from 'next/link';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { ReservationStatusBadge } from '@/components/reservation-status-badge';
import { formatDayHeadingFrom } from '@/lib/calendar';
import { toSeoulDateAndTime } from '@/lib/choidolsang-inquiries-api';
import type { ReservationCalendarItem } from '@/lib/choidolsang-reservations-api';
import {
  SCHEDULE_ENTRY_LABELS,
  SCHEDULE_ENTRY_TYPES,
  scheduleEntryHref,
} from '@/lib/choidolsang-schedule-links';
import { formatPhone } from '@/lib/phone';
import {
  FOCUS_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 초이돌상 일정의 날짜 창 (docs/design/choidolsang-schedule-modal.md, ADR-0028).
// day: 그날 예약 목록 → choose: 남길 일 세 가지 중 하나를 골라 등록 폼 페이지로 간다.
// 단계는 같은 모달 안에서 내용만 바꾸고 주소에 남기지 않는다(굿플레이스 날짜 창과 같은 모양).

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
  /** 거절·예약하지 않은 고객을 남기고 돌아왔을 때 띄우는 확인 한 줄 */
  savedMessage?: string | null;
  onRetry: () => void;
  onClose: () => void;
};

/** 모달 버튼은 모바일 시트에서 꽉 차게 둔다. */
const SHEET_BUTTON_CLASS_NAME = 'max-md:flex-1';

/** 남길 일을 고르는 줄 */
const CHOICE_CLASS_NAME = `group flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[var(--background)] px-4 py-3.5 text-left transition hover:bg-[var(--line)]/60 ${FOCUS_CLASS_NAME}`;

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

/** 남길 일 세 줄: 돌잔치 예약 일정 / 거절한 고객 / 예약하지 않은 고객. 고르면 등록 폼 페이지로 간다. */
function ChooseStep({
  date,
  firstRef,
}: {
  date: string;
  firstRef: RefObject<HTMLAnchorElement | null>;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {SCHEDULE_ENTRY_TYPES.map((type, index) => (
        <li key={type}>
          <Link
            className={CHOICE_CLASS_NAME}
            href={scheduleEntryHref(type, date)}
            ref={index === 0 ? firstRef : undefined}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold">
                {SCHEDULE_ENTRY_LABELS[type].title}
              </span>
              <span className="block text-[13px] text-[var(--muted)]">
                {SCHEDULE_ENTRY_LABELS[type].description}
              </span>
            </span>
            <Icon
              className="size-4 shrink-0 text-[var(--muted)] transition group-hover:translate-x-0.5"
              name="chevron-right"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ChoidolsangDayDialog({
  date,
  today,
  state,
  savedMessage,
  onRetry,
  onClose,
}: ChoidolsangDayDialogProps) {
  const [step, setStep] = useState<'day' | 'choose'>('day');
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const firstChoiceRef = useRef<HTMLAnchorElement>(null);
  // 단계를 바꿀 때만 포커스를 옮긴다(처음 열 때는 Modal이 제목에 준다).
  const pendingFocusRef = useRef(false);
  const heading = formatDayHeadingFrom(date, today);
  const isChooseStep = step === 'choose';

  useEffect(() => {
    if (!pendingFocusRef.current) {
      return;
    }

    pendingFocusRef.current = false;

    // 고르기로 오면 첫 줄, [이전]으로 돌아오면 [일정 등록]에 포커스
    if (step === 'choose') {
      firstChoiceRef.current?.focus();
    } else {
      addButtonRef.current?.focus();
    }
  }, [step]);

  function changeStep(next: 'day' | 'choose') {
    pendingFocusRef.current = true;
    setStep(next);
  }

  return (
    <Modal
      closeOnBackdropClick
      description={
        isChooseStep ? `${heading}에 남길 일을 골라 주세요.` : getDayDescription(date, today, state)
      }
      focusTitleOnOpen
      footer={
        isChooseStep ? (
          <button
            className={`${SECONDARY_BUTTON_CLASS_NAME} ${SHEET_BUTTON_CLASS_NAME}`}
            onClick={() => changeStep('day')}
            type="button"
          >
            이전
          </button>
        ) : (
          <button
            className={`${PRIMARY_BUTTON_CLASS_NAME} ${SHEET_BUTTON_CLASS_NAME}`}
            onClick={() => changeStep('choose')}
            ref={addButtonRef}
            type="button"
          >
            <Icon className="size-4" name="plus" />
            일정 등록
          </button>
        )
      }
      isOpen
      onClose={onClose}
      sheetOnMobile
      title={isChooseStep ? '일정 등록' : heading}
      widthClassName="w-[min(34rem,calc(100vw-2rem))]"
    >
      {isChooseStep ? (
        <ChooseStep date={date} firstRef={firstChoiceRef} />
      ) : (
        // 예약이 적어도 목록이 버튼 바로 위에 붙지 않게 최소 높이와 아래 여백을 둔다.
        <div className="min-h-48 pb-6 max-md:min-h-40">
          {/* 달력에는 예약만 보이므로, 고객을 남기고 돌아오면 확인 한 줄을 띄운다(ADR-0028 Q-4). */}
          {savedMessage ? (
            <output className="mb-3 flex items-center gap-2 rounded-xl bg-[var(--success-soft)] px-3 py-2.5 text-[13px] font-semibold text-[var(--success)]">
              <Icon className="size-4 shrink-0" name="check" />
              {savedMessage}
            </output>
          ) : null}
          <DayReservationList label={heading} onRetry={onRetry} state={state} />
        </div>
      )}
    </Modal>
  );
}
