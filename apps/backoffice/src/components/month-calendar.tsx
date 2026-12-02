'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
  ChoidolsangDayDialog,
  type DayReservationsState,
} from '@/components/choidolsang-day-dialog';
import { ErrorNotice, PageHead, PeriodNav } from '@/components/page-parts';
import {
  addDays,
  addMonths,
  buildMonthDays,
  type CalendarDay,
  formatDayHeading,
  formatYearMonthParam,
  parseDateKey,
  parseYearMonth,
  WEEKDAY_LABELS,
  type YearMonth,
} from '@/lib/calendar';
import { getSeoulToday, toSeoulDateAndTime } from '@/lib/choidolsang-inquiries-api';
import {
  listCalendarReservations,
  type ReservationCalendarItem,
  type ReservationStatus,
} from '@/lib/choidolsang-reservations-api';
import {
  readScheduleSaved,
  SCHEDULE_SAVED_MESSAGES,
  type ScheduleCustomerType,
} from '@/lib/choidolsang-schedule-links';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME, SECONDARY_BUTTON_CLASS_NAME } from '@/lib/ui';

/** 넓은 화면에서 한 칸에 보여 줄 예약 수. 넘치면 +N으로 줄인다. */
const MAX_CHIPS_PER_DAY = 2;

const CHIP_CLASS_NAMES: Record<ReservationStatus, string> = {
  cancelled: 'bg-[var(--background)] text-[var(--muted)]',
  completed: 'bg-[var(--success-soft)] text-[var(--success)]',
  reserved: 'bg-[var(--brand-soft)] text-[var(--brand)]',
};

const DOT_CLASS_NAMES: Record<ReservationStatus, string> = {
  cancelled: 'bg-[var(--muted)]',
  completed: 'bg-[var(--success)]',
  reserved: 'bg-[var(--brand)]',
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; byDate: Map<string, ReservationCalendarItem[]> };

/** 일요일 빨강, 토요일 파랑, 나머지는 fallback */
function weekdayTextClass(weekday: number, fallback = ''): string {
  if (weekday === 0) {
    return 'text-[var(--error)]';
  }

  return weekday === 6 ? 'text-[var(--brand)]' : fallback;
}

function getEventTime(item: ReservationCalendarItem): string {
  return toSeoulDateAndTime(item.eventAt).time;
}

// 예약을 한국 날짜별로 묶는다.
function groupByDate(items: ReservationCalendarItem[]): Map<string, ReservationCalendarItem[]> {
  const byDate = new Map<string, ReservationCalendarItem[]>();

  for (const item of items) {
    const date = toSeoulDateAndTime(item.eventAt).date;
    byDate.set(date, [...(byDate.get(date) ?? []), item]);
  }

  return byDate;
}

/** 달력 칸에서 누른 키로 옮겨 갈 칸 번호. 다루지 않는 키면 null */
function getKeyTarget(key: string, index: number, weekStart: number): number | null {
  switch (key) {
    case 'ArrowLeft':
      return index - 1;
    case 'ArrowRight':
      return index + 1;
    case 'ArrowUp':
      return index - 7;
    case 'ArrowDown':
      return index + 7;
    case 'Home':
      return weekStart;
    case 'End':
      return weekStart + 6;
    default:
      return null;
  }
}

type DayCellProps = {
  day: CalendarDay;
  isToday: boolean;
  /** 모달이 열린 날 */
  isOpen: boolean;
  /** 로빙 tabindex에서 Tab으로 들어오는 칸 */
  isTabStop: boolean;
  /** 불러오기 전이면 null (건수를 모른다) */
  reservations: ReservationCalendarItem[] | null;
  buttonRef: (element: HTMLButtonElement | null) => void;
  onOpen: (date: string) => void;
  onFocus: (date: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: string) => void;
};

function chipClassName(item: ReservationCalendarItem, isOpen: boolean): string {
  // 모달이 열린 날(연한 파랑 바탕)에서는 예약중 칩이 묻히지 않게 흰 바탕으로 둔다.
  return isOpen && item.status === 'reserved'
    ? 'bg-[var(--surface)] text-[var(--brand)]'
    : CHIP_CLASS_NAMES[item.status];
}

/** 12월 5일 (토) 예약 2건 / 예약 없음 / 끝에 ', 오늘'. 불러오는 중이면 날짜만 */
function getDayCellLabel(date: string, isToday: boolean, count: number | null): string {
  const heading = formatDayHeading(date);
  const label =
    count === null ? heading : count > 0 ? `${heading} 예약 ${count}건` : `${heading} 예약 없음`;

  return isToday ? `${label}, 오늘` : label;
}

function DayCell({
  day,
  isToday,
  isOpen,
  isTabStop,
  reservations,
  buttonRef,
  onOpen,
  onFocus,
  onKeyDown,
}: DayCellProps) {
  const items = reservations ?? [];
  const hidden = items.length - MAX_CHIPS_PER_DAY;
  const otherMonth = day.isCurrentMonth ? '' : 'opacity-40';

  return (
    <td className="p-0 align-top">
      <button
        aria-haspopup="dialog"
        aria-label={getDayCellLabel(day.date, isToday, reservations ? reservations.length : null)}
        className={`flex h-16 w-full cursor-pointer flex-col gap-1 rounded-xl p-1.5 text-left sm:h-28 sm:p-2 ${
          isOpen ? 'bg-[var(--brand-soft)]' : 'hover:bg-[var(--background)]'
        } ${FOCUS_CLASS_NAME}`}
        onClick={() => onOpen(day.date)}
        onFocus={() => onFocus(day.date)}
        onKeyDown={(event) => onKeyDown(event, day.date)}
        ref={buttonRef}
        tabIndex={isTabStop ? 0 : -1}
        type="button"
      >
        <time
          className={`grid size-6 shrink-0 place-items-center rounded-full text-[13px] tabular-nums ${
            isToday
              ? 'bg-[var(--brand)] font-bold text-[var(--on-accent)]'
              : `font-semibold ${weekdayTextClass(day.weekday)} ${otherMonth}`
          }`}
          dateTime={day.date}
        >
          {day.day}
        </time>

        {/* 좁은 화면: 점으로 예약 수만 */}
        {items.length > 0 ? (
          <span aria-hidden="true" className={`flex flex-wrap gap-0.5 sm:hidden ${otherMonth}`}>
            {items.slice(0, 4).map((item) => (
              <span
                className={`size-1.5 rounded-full ${DOT_CLASS_NAMES[item.status]}`}
                key={item.code}
              />
            ))}
          </span>
        ) : null}

        {/* 넓은 화면: 시간과 장소 */}
        <span
          aria-hidden="true"
          className={`hidden w-full min-w-0 flex-col gap-0.5 sm:flex ${otherMonth}`}
        >
          {items.slice(0, MAX_CHIPS_PER_DAY).map((item) => (
            <span
              className={`truncate rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold ${chipClassName(item, isOpen)}`}
              key={item.code}
            >
              <span className="tabular-nums">{getEventTime(item)}</span> {item.eventLocation}
            </span>
          ))}
          {hidden > 0 ? (
            <span className={`px-1.5 text-[11px] font-semibold ${FAINT_CLASS_NAME}`}>
              +{hidden}건
            </span>
          ) : null}
        </span>
      </button>
    </td>
  );
}

// 달력 칸 색이 뜻하는 예약 상태. 취소환불 예약은 달력에 표시하지 않는다.
const LEGEND: { status: ReservationStatus; label: string }[] = [
  { label: '예약중', status: 'reserved' },
  { label: '완료', status: 'completed' },
];

function CalendarTop() {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <ul
        aria-label="달력 색 안내"
        className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-semibold text-[var(--muted)]"
      >
        {LEGEND.map((entry) => (
          <li className="inline-flex items-center gap-1.5" key={entry.status}>
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${DOT_CLASS_NAMES[entry.status]}`}
            />
            {entry.label}
          </li>
        ))}
      </ul>
      <p className={`text-xs ${FAINT_CLASS_NAME}`}>취소환불은 표시하지 않음</p>
    </div>
  );
}

// 월 달력. 보고 있는 달(?month=2026-11)과 열린 날 모달(?day=2026-11-24)을 주소에 남겨 새로고침해도 유지한다.
// 예약중·완료 예약을 행사 날짜 칸에 표시하고, 날짜를 누르면 그날 일정 상세 모달을 연다.
// 등록 폼에서 고객을 남기고 오면 ?saved=rejected|pending이 붙는다. 확인 한 줄만 띄우고 주소에서는 바로 지운다.
export function MonthCalendar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const today = getSeoulToday();
  const thisMonth = parseYearMonth(today.slice(0, 7)) as YearMonth;
  const dayParam = parseDateKey(searchParams.get('day'));
  // month가 없고 day만 있으면 day의 달을 보여 준다.
  const current =
    parseYearMonth(searchParams.get('month')) ??
    (dayParam ? parseYearMonth(dayParam.slice(0, 7)) : null) ??
    thisMonth;
  const days = buildMonthDays(current);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );
  const isThisMonth = current.year === thisMonth.year && current.month === thisMonth.month;
  const rangeFrom = days[0].date;
  const rangeTo = addDays(days[days.length - 1].date, 1);
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  // 로빙 tabindex: 마지막으로 포커스한 칸. 보이는 칸이 아니면 오늘(이번 달) 또는 그 달 1일.
  const [focusDate, setFocusDate] = useState<string | null>(null);
  // 고객을 남기고 돌아온 날과 종류. 그날 창을 닫거나 다른 날을 열면 지운다.
  const [savedNotice, setSavedNotice] = useState<{
    date: string;
    type: ScheduleCustomerType;
  } | null>(null);
  const savedParam = readScheduleSaved(searchParams.get('saved'));
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const previousOpenDateRef = useRef<string | null>(null);
  const isVisible = (date: string | null) => days.some((day) => day.date === date);
  // 보이는 칸이 아닌 날은 예약을 받아 오지 않았으므로 모달을 열지 않는다.
  const openDate = isVisible(dayParam) ? dayParam : null;
  const monthPrefix = formatYearMonthParam(current);
  const tabStopDate = isVisible(focusDate)
    ? (focusDate as string)
    : isThisMonth
      ? today
      : `${monthPrefix}-01`;

  useEffect(() => {
    let isActive = true;
    setState({ kind: 'loading' });

    // reloadKey는 '다시 시도'로 같은 기간을 다시 불러오기 위한 값이다.
    void reloadKey;
    listCalendarReservations(rangeFrom, rangeTo)
      .then((items) => {
        if (isActive) {
          setState({ byDate: groupByDate(items), kind: 'loaded' });
        }
      })
      .catch(() => {
        if (isActive) {
          setState({ kind: 'error' });
        }
      });

    return () => {
      isActive = false;
    };
  }, [rangeFrom, rangeTo, reloadKey]);

  // 저장 확인은 한 번만 띄운다. 새로고침해도 다시 뜨지 않게 주소에서 saved를 지운다.
  useEffect(() => {
    if (!(savedParam && dayParam)) {
      return;
    }

    setSavedNotice({ date: dayParam, type: savedParam });
    const params = new URLSearchParams(searchParams.toString());
    params.delete('saved');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [dayParam, pathname, router, savedParam, searchParams]);

  // 모달이 닫히면(주소에서 day가 빠지면) 그 날 칸으로 포커스를 돌린다.
  useEffect(() => {
    const previous = previousOpenDateRef.current;
    previousOpenDateRef.current = openDate;

    if (previous && !openDate) {
      setFocusDate(previous);
      cellRefs.current.get(previous)?.focus();
    }
  }, [openDate]);

  /** 보는 달과 열린 날을 주소로 만든다. 이번 달이고 열린 날도 이번 달이면 month는 생략한다. */
  function buildHref(target: YearMonth, day: string | null): string {
    const params = new URLSearchParams();
    const targetParam = formatYearMonthParam(target);
    const isTargetThisMonth = target.year === thisMonth.year && target.month === thisMonth.month;

    if (!isTargetThisMonth || (day !== null && !day.startsWith(targetParam))) {
      params.set('month', targetParam);
    }

    if (day) {
      params.set('day', day);
    }

    const query = params.toString();

    return query ? `${pathname}?${query}` : pathname;
  }

  function goTo(target: YearMonth) {
    setFocusDate(null);
    router.replace(buildHref(target, null), { scroll: false });
  }

  function openDay(date: string) {
    setFocusDate(date);
    setSavedNotice(null);
    router.replace(buildHref(current, date), { scroll: false });
  }

  function closeDay() {
    setSavedNotice(null);
    router.replace(buildHref(current, null), { scroll: false });
  }

  // 방향키로 하루·일주일씩, Home/End로 그 주 첫날·끝날로 옮긴다. 보이는 칸 끝에서는 멈춘다.
  function handleCellKeyDown(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const index = days.findIndex((day) => day.date === date);
    const weekStart = index - (index % 7);
    const target = getKeyTarget(event.key, index, weekStart);

    if (target === null) {
      return;
    }

    event.preventDefault();

    if (target >= 0 && target < days.length) {
      cellRefs.current.get(days[target].date)?.focus();
    }
  }

  const dayState: DayReservationsState =
    state.kind === 'loaded'
      ? { items: openDate ? (state.byDate.get(openDate) ?? []) : [], kind: 'loaded' }
      : state;

  return (
    <div>
      {/* 이번 달을 보고 있으면 '오늘'을 누를 수 없다. 모달은 열지 않는다. */}
      <PageHead title="일정">
        {/* 예약·고객은 날짜를 눌러 연 창의 [일정 등록]에서 남긴다(ADR-0028). */}
        <button
          className={SECONDARY_BUTTON_CLASS_NAME}
          disabled={isThisMonth}
          onClick={() => goTo(thisMonth)}
          type="button"
        >
          오늘
        </button>
        <PeriodNav
          label={`${current.year}년 ${current.month}월`}
          next={{ label: '다음 달', onClick: () => goTo(addMonths(current, 1)) }}
          previous={{ label: '이전 달', onClick: () => goTo(addMonths(current, -1)) }}
        />
      </PageHead>

      {state.kind === 'error' ? (
        <div className="mb-3">
          <ErrorNotice
            onRetry={() => setReloadKey((key) => key + 1)}
            text="예약 일정을 불러오지 못했습니다."
          />
        </div>
      ) : null}

      <section aria-label="일정 달력" className="rounded-[20px] bg-[var(--surface)] p-4 md:p-6">
        <CalendarTop />
        <table className="-mx-1 w-[calc(100%+0.5rem)] table-fixed border-separate border-spacing-1">
          <caption className="sr-only">
            {current.year}년 {current.month}월 달력
          </caption>
          <thead>
            <tr>
              {WEEKDAY_LABELS.map((label, weekday) => (
                <th
                  className={`py-2 text-center text-xs font-semibold ${weekdayTextClass(weekday, 'text-[var(--muted)]')}`}
                  key={label}
                  scope="col"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0].date}>
                {week.map((day) => (
                  <DayCell
                    buttonRef={(element) => {
                      if (element) {
                        cellRefs.current.set(day.date, element);
                      } else {
                        cellRefs.current.delete(day.date);
                      }
                    }}
                    day={day}
                    isOpen={day.date === openDate}
                    isTabStop={day.date === tabStopDate}
                    isToday={day.date === today}
                    key={day.date}
                    onFocus={setFocusDate}
                    onKeyDown={handleCellKeyDown}
                    onOpen={openDay}
                    reservations={
                      state.kind === 'loaded' ? (state.byDate.get(day.date) ?? []) : null
                    }
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {openDate ? (
        <ChoidolsangDayDialog
          date={openDate}
          key={openDate}
          onClose={closeDay}
          onRetry={() => setReloadKey((key) => key + 1)}
          savedMessage={
            savedNotice?.date === openDate ? SCHEDULE_SAVED_MESSAGES[savedNotice.type] : null
          }
          state={dayState}
          today={today}
        />
      ) : null}
    </div>
  );
}
