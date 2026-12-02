'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type DayScheduleState, GoodplaceDayDialog } from '@/components/goodplace-day-dialog';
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
import { type GoodplaceScheduleItem, listGoodplaceSchedule } from '@/lib/goodplace-schedule-api';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME, SECONDARY_BUTTON_CLASS_NAME } from '@/lib/ui';

/** 넓은 화면에서 한 칸에 보여 줄 일정 수. 넘치면 +N으로 줄인다. */
const MAX_CHIPS_PER_DAY = 2;

type ScheduleKind = GoodplaceScheduleItem['kind'];

const KIND_LABELS: Record<ScheduleKind, string> = {
  balance: '잔금',
  contract: '계약',
  meeting: '미팅',
};

/** 범례 순서와 문구 */
const LEGEND: { kind: ScheduleKind; label: string }[] = [
  { kind: 'meeting', label: '미팅 (미팅 일정)' },
  { kind: 'contract', label: '계약 (계약일)' },
  { kind: 'balance', label: '잔금 (잔금일)' },
];

const CHIP_CLASS_NAMES: Record<ScheduleKind, string> = {
  balance: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  contract: 'bg-[var(--success-soft)] text-[var(--success)]',
  meeting: 'bg-[var(--brand-soft)] text-[var(--brand)]',
};

const DOT_CLASS_NAMES: Record<ScheduleKind, string> = {
  balance: 'bg-[var(--warning)]',
  contract: 'bg-[var(--success)]',
  meeting: 'bg-[var(--brand)]',
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; byDate: Map<string, GoodplaceScheduleItem[]> };

/** 일요일 빨강, 토요일 파랑, 나머지는 fallback */
function weekdayTextClass(weekday: number, fallback = ''): string {
  if (weekday === 0) {
    return 'text-[var(--error)]';
  }

  return weekday === 6 ? 'text-[var(--brand)]' : fallback;
}

/** 미팅은 시각, 계약·잔금은 날짜만 있으므로 시각이 없다. */
function getTime(item: GoodplaceScheduleItem): string | null {
  return item.kind === 'meeting' ? toSeoulDateAndTime(item.meetAt).time : null;
}

/** 미팅은 고객 이름(누구를 만나나), 계약·잔금은 대상 매물 이름 */
function getChipName(item: GoodplaceScheduleItem): string {
  return item.kind === 'meeting' ? item.customerName : item.listingName;
}

// 날짜별로 묶는다. 하루 안에서는 계약·잔금(시각 없음)을 먼저, 미팅은 시각순으로 둔다.
function groupByDate(items: GoodplaceScheduleItem[]): Map<string, GoodplaceScheduleItem[]> {
  const byDate = new Map<string, GoodplaceScheduleItem[]>();
  const sorted = [...items].sort((a, b) => (getTime(a) ?? '').localeCompare(getTime(b) ?? ''));

  for (const item of sorted) {
    byDate.set(item.date, [...(byDate.get(item.date) ?? []), item]);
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

/** 12월 5일 (토) 일정 3건 / 일정 없음 / 끝에 ', 오늘'. 불러오는 중이면 날짜만 */
function getDayCellLabel(date: string, isToday: boolean, count: number | null): string {
  const heading = formatDayHeading(date);
  const label =
    count === null ? heading : count > 0 ? `${heading} 일정 ${count}건` : `${heading} 일정 없음`;

  return isToday ? `${label}, 오늘` : label;
}

function chipClassName(item: GoodplaceScheduleItem, isOpen: boolean): string {
  // 모달이 열린 날(연한 파랑 바탕)에서는 미팅 칩이 묻히지 않게 흰 바탕으로 둔다.
  return isOpen && item.kind === 'meeting'
    ? 'bg-[var(--surface)] text-[var(--brand)]'
    : CHIP_CLASS_NAMES[item.kind];
}

type DayCellProps = {
  day: CalendarDay;
  isToday: boolean;
  /** 모달이 열린 날 */
  isOpen: boolean;
  /** 로빙 tabindex에서 Tab으로 들어오는 칸 */
  isTabStop: boolean;
  /** 불러오기 전이면 null (건수를 모른다) */
  items: GoodplaceScheduleItem[] | null;
  buttonRef: (element: HTMLButtonElement | null) => void;
  onOpen: (date: string) => void;
  onFocus: (date: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, date: string) => void;
};

function DayCell({
  day,
  isToday,
  isOpen,
  isTabStop,
  items: loadedItems,
  buttonRef,
  onOpen,
  onFocus,
  onKeyDown,
}: DayCellProps) {
  const items = loadedItems ?? [];
  const hidden = items.length - MAX_CHIPS_PER_DAY;
  const otherMonth = day.isCurrentMonth ? '' : 'opacity-40';

  return (
    <td className="p-0 align-top">
      <button
        aria-haspopup="dialog"
        aria-label={getDayCellLabel(day.date, isToday, loadedItems ? loadedItems.length : null)}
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

        {/* 좁은 화면: 점으로 일정 수만 */}
        {items.length > 0 ? (
          <span aria-hidden="true" className={`flex flex-wrap gap-0.5 sm:hidden ${otherMonth}`}>
            {items.slice(0, 4).map((item) => (
              <span
                className={`size-1.5 rounded-full ${DOT_CLASS_NAMES[item.kind]}`}
                key={`${item.kind}-${item.id}`}
              />
            ))}
          </span>
        ) : null}

        {/* 넓은 화면: 미팅은 시각과 고객 이름, 계약·잔금은 종류와 매물 이름 */}
        <span
          aria-hidden="true"
          className={`hidden w-full min-w-0 flex-col gap-0.5 sm:flex ${otherMonth}`}
        >
          {items.slice(0, MAX_CHIPS_PER_DAY).map((item) => (
            <span
              className={`truncate rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold ${chipClassName(item, isOpen)}`}
              key={`${item.kind}-${item.id}`}
            >
              <span className="tabular-nums">{getTime(item) ?? KIND_LABELS[item.kind]}</span>{' '}
              {getChipName(item)}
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

function CalendarTop() {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <ul
        aria-label="달력 색 안내"
        className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs font-semibold text-[var(--muted)]"
      >
        {LEGEND.map(({ kind, label }) => (
          <li className="inline-flex items-center gap-1.5" key={kind}>
            <span aria-hidden="true" className={`size-2 rounded-full ${DOT_CLASS_NAMES[kind]}`} />
            {label}
          </li>
        ))}
      </ul>
      <p className={`text-xs ${FAINT_CLASS_NAME}`}>진행중단 미팅과 취소된 계약은 표시하지 않음</p>
    </div>
  );
}

// 굿플레이스 일정 달력 (docs/design/goodplace-schedule-modal.md 1절).
// 보고 있는 달(?month=2026-12)과 열린 날 모달(?day=2026-12-05)을 주소에 남겨 새로고침해도 유지한다.
// 미팅은 미팅 일정마다, 계약은 계약일, 잔금은 잔금일 칸에 표시하고, 날짜를 누르면 그날 일정 모달을 연다.
export function GoodplaceScheduleCalendar() {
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
  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const previousOpenDateRef = useRef<string | null>(null);
  const isVisible = (date: string | null) => days.some((day) => day.date === date);
  // 보이는 칸이 아닌 날은 일정을 받아 오지 않았으므로 모달을 열지 않는다.
  const openDate = isVisible(dayParam) ? dayParam : null;
  const monthPrefix = formatYearMonthParam(current);
  const tabStopDate = isVisible(focusDate)
    ? (focusDate as string)
    : isThisMonth
      ? today
      : `${monthPrefix}-01`;

  // 달을 바꾸면 이전 달 일정이 남지 않게 불러오는 중으로 둔다(아래 불러오기보다 먼저 돈다).
  useEffect(() => {
    void rangeFrom;
    setState({ kind: 'loading' });
  }, [rangeFrom]);

  useEffect(() => {
    let isActive = true;

    // reloadKey는 '다시 시도'와, 모달에서 일정을 더한 뒤 같은 기간을 다시 불러오기 위한 값이다.
    // 다시 불러오는 동안에는 보던 일정을 그대로 둔다(모달 목록이 깜빡이지 않게).
    void reloadKey;
    setState((previous) => (previous.kind === 'loaded' ? previous : { kind: 'loading' }));
    listGoodplaceSchedule(rangeFrom, rangeTo)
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
    router.replace(buildHref(current, date), { scroll: false });
  }

  function closeDay() {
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

  const dayState: DayScheduleState =
    state.kind === 'loaded'
      ? { items: openDate ? (state.byDate.get(openDate) ?? []) : [], kind: 'loaded' }
      : state;

  return (
    <div>
      {/* 이번 달을 보고 있으면 '오늘'을 누를 수 없다. 모달은 열지 않는다. */}
      <PageHead title="일정">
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
            text="일정을 불러오지 못했습니다."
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
                    items={state.kind === 'loaded' ? (state.byDate.get(day.date) ?? []) : null}
                    key={day.date}
                    onFocus={setFocusDate}
                    onKeyDown={handleCellKeyDown}
                    onOpen={openDay}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {openDate ? (
        <GoodplaceDayDialog
          date={openDate}
          key={openDate}
          onClose={closeDay}
          onRetry={() => setReloadKey((key) => key + 1)}
          onSaved={() => setReloadKey((key) => key + 1)}
          state={dayState}
          today={today}
        />
      ) : null}
    </div>
  );
}
