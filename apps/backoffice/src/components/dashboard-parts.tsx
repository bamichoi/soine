'use client';

import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { ErrorNotice, Notice, PageHead } from '@/components/page-parts';
import {
  barHeight,
  buildInflowShares,
  buildMonthBars,
  type ChoidolsangDashboardMonth,
  currentMonthOf,
  type DashboardMonth,
  type InflowCounts,
  type InflowKey,
  type MonthBar,
  rateAxisMax,
  toDuplicateMonths,
  toRate,
} from '@/lib/dashboard';
import { formatCount } from '@/lib/goodplace-format';
import { CARD_CLASS_NAME, FAINT_CLASS_NAME, FOCUS_CLASS_NAME } from '@/lib/ui';

// 대시보드 공용 부품 (docs/design/dashboard.md). 초이돌상·굿플레이스 대시보드가 같이 쓴다.

const DASHBOARD_CARD_CLASS_NAME = `${CARD_CLASS_NAME} p-5 md:p-6`;

// ---------------------------------------------------------------- 불러오기 · 틀

type LoadState<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'loaded'; data: T };

type DashboardFrameProps<T extends { year: number; month: number }> = {
  /** 화면 하나에 요청 하나. 모듈 수준 함수를 넘긴다(바뀌면 다시 불러온다). */
  load: () => Promise<T>;
  /** 카드들 */
  children: (data: T) => ReactNode;
};

/** 제목 줄(+ 기준 달) · 불러오는 중 · 오류(다시 시도) · 카드 격자 */
export function DashboardFrame<T extends { year: number; month: number }>({
  load,
  children,
}: DashboardFrameProps<T>) {
  const [state, setState] = useState<LoadState<T>>({ kind: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isActive = true;
    setState({ kind: 'loading' });
    // reloadKey는 '다시 시도'로 다시 불러오기 위한 값이다.
    void reloadKey;

    load()
      .then((data) => {
        if (isActive) {
          setState({ data, kind: 'loaded' });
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
  }, [load, reloadKey]);

  return (
    <>
      <PageHead title="대시보드">
        {/* 기준 해·달은 서버의 한국 시각 오늘이다(브라우저 시계에 기대지 않는다). */}
        {state.kind === 'loaded' ? (
          <p className="text-[13px] font-semibold text-[var(--muted)] tabular-nums">
            {state.data.year}년 {state.data.month}월 기준
          </p>
        ) : null}
      </PageHead>
      {state.kind === 'loading' ? <Notice text="대시보드를 불러오고 있습니다." /> : null}
      {state.kind === 'error' ? (
        <ErrorNotice
          onRetry={() => setReloadKey((key) => key + 1)}
          text="대시보드를 불러오지 못했습니다."
        />
      ) : null}
      {state.kind === 'loaded' ? (
        <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
          {children(state.data)}
        </div>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- 비율 카드

type RateCardProps = {
  /** 카드 제목 (예: '예약 전환률') */
  title: string;
  /** 분모 이름 (예: '문의', '미팅') */
  noun: string;
  /** 분모 이름 + 주격 조사 (예: '문의가', '미팅이') */
  nounSubject: string;
  /** 분자 동작 (예: '예약', '계약') */
  verb: string;
  year: number;
  /** 이번 달 (1 ~ 12) */
  month: number;
  /** 1월부터 이번 달까지 */
  months: DashboardMonth[];
};

/** 이번 달 큰 수치 · 분자/분모 문구 · 올해 월별 막대 (0~100% 고정 축) */
export function RateCard({ title, noun, nounSubject, verb, year, month, months }: RateCardProps) {
  const current = currentMonthOf(months, month);
  const rate = toRate(current.converted, current.total);
  const bars = buildMonthBars(months, month);

  return (
    <section className={DASHBOARD_CARD_CLASS_NAME}>
      <h3 className="text-[15px] font-bold">{title}</h3>
      <BigRate rate={rate} />
      {rate === null ? (
        <p className="mt-1 text-[13px] text-[var(--muted)] tabular-nums">
          {month}월 {nounSubject} 아직 없습니다
        </p>
      ) : (
        <p className="mt-1 text-[13px] text-[var(--muted)] tabular-nums">
          {month}월 {noun} {formatCount(current.total)}건 중{' '}
          <b className="font-bold text-[var(--foreground)]">{formatCount(current.converted)}</b>건{' '}
          {verb}
        </p>
      )}
      <MonthRateChart
        axisMax={100}
        bars={bars}
        countText={(bar) =>
          `${noun} ${formatCount(bar.total)}건 중 ${formatCount(bar.converted)}건`
        }
        emptyText={() => `${noun} 없음`}
        title={title}
        year={year}
      />
    </section>
  );
}

type DuplicateRateCardProps = {
  year: number;
  /** 이번 달 (1 ~ 12) */
  month: number;
  /** 1월부터 이번 달까지. converted = 전환, duplicateRejected = 일정 중복 거절 */
  months: ChoidolsangDashboardMonth[];
};

const DUPLICATE_TITLE = '중복 예약률';

/**
 * 중복 예약률 = 그 달 문의 중 거절 사유가 '일정 중복'인 문의 ÷ 그 달 문의 중 예약 전환 (ADR-0025).
 * 100%를 넘을 수 있어 막대 축 위끝은 올해 최댓값에 맞춰 늘어난다(최소 100%).
 */
export function DuplicateRateCard({ year, month, months }: DuplicateRateCardProps) {
  const duplicateMonths = toDuplicateMonths(months);
  // 분모(total) = 전환, 분자(converted) = 일정 중복 거절
  const current = currentMonthOf(duplicateMonths, month);
  const rate = toRate(current.converted, current.total);
  const bars = buildMonthBars(duplicateMonths, month);

  return (
    <section className={DASHBOARD_CARD_CLASS_NAME}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold">{DUPLICATE_TITLE}</h3>
        <span className={`text-[13px] ${FAINT_CLASS_NAME}`}>거절 사유가 '일정 중복'인 문의만</span>
      </div>
      <BigRate rate={rate} />
      <p className="mt-1 text-[13px] text-[var(--muted)] tabular-nums">
        {current.total === 0 && current.converted === 0 ? (
          <>{month}월 예약이 아직 없습니다</>
        ) : (
          <>
            {month}월 예약 {formatCount(current.total)}건 대비 일정 중복 거절{' '}
            <b className="font-bold text-[var(--foreground)]">{formatCount(current.converted)}</b>건
          </>
        )}
      </p>
      <MonthRateChart
        axisMax={rateAxisMax(bars)}
        bars={bars}
        countText={(bar) =>
          `예약 ${formatCount(bar.total)}건 대비 일정 중복 거절 ${formatCount(bar.converted)}건`
        }
        emptyText={(bar) =>
          bar.converted > 0
            ? `예약 없음, 일정 중복 거절 ${formatCount(bar.converted)}건`
            : '예약 없음'
        }
        title={DUPLICATE_TITLE}
        year={year}
      />
    </section>
  );
}

/** 이번 달 큰 수치. 분모가 0이면 '-' */
function BigRate({ rate }: { rate: number | null }) {
  if (rate === null) {
    return (
      <p className={`mt-2 text-[36px] leading-[1.15] font-extrabold ${FAINT_CLASS_NAME}`}>-</p>
    );
  }

  return (
    <p className="mt-2 text-[36px] leading-[1.15] font-extrabold tracking-[-0.03em] tabular-nums">
      {rate}
      <small className="ml-0.5 text-[22px] font-bold">%</small>
    </p>
  );
}

type BarTexts = {
  /** 값이 있는 달의 건수 문구 (예: '문의 40건 중 12건') */
  countText: (bar: MonthBar) => string;
  /** 분모 0인 달의 문구 (예: '문의 없음') */
  emptyText: (bar: MonthBar) => string;
};

type MonthRateChartProps = BarTexts & {
  title: string;
  year: number;
  bars: MonthBar[];
  /** 축 위끝(%). 위 점선은 이 값, 가운데 점선은 절반 */
  axisMax: number;
};

/** 올해 월별 막대: 0~axisMax% 축, 바닥선 + 가운데·위 점선 */
function MonthRateChart({ title, year, bars, axisMax, countText, emptyText }: MonthRateChartProps) {
  return (
    <div className="mt-6">
      <h4 className="text-[13px] font-semibold text-[var(--muted)]">{year}년 월별</h4>
      <div className="mt-3 grid grid-cols-[30px_1fr] gap-x-1.5">
        <div
          aria-hidden="true"
          className={`relative h-24 text-[10px] font-semibold tabular-nums ${FAINT_CLASS_NAME}`}
        >
          <span className="absolute top-0 right-0 -translate-y-1/2">{axisMax}%</span>
          <span className="absolute top-1/2 right-0 -translate-y-1/2">{axisMax / 2}%</span>
        </div>
        <ul
          aria-label={`${year}년 월별 ${title}`}
          className="relative grid h-24 grid-cols-12 items-end gap-1.5 sm:gap-2.5"
        >
          <li
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[var(--line)]"
          />
          <li
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--line)]"
          />
          <li
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-[var(--line)]"
          />
          {bars.map((bar) => (
            <MonthBarItem
              axisMax={axisMax}
              bar={bar}
              countText={countText}
              emptyText={emptyText}
              key={bar.month}
              title={title}
              year={year}
            />
          ))}
        </ul>
        <div
          aria-hidden="true"
          className="col-start-2 mt-1.5 grid grid-cols-12 gap-1.5 text-center text-[11px] tabular-nums sm:gap-2.5"
        >
          {bars.map((bar) => (
            <span className={monthLabelClassName(bar)} key={bar.month}>
              {bar.month}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function monthLabelClassName(bar: MonthBar): string {
  if (bar.isCurrent) {
    return 'font-extrabold text-[var(--brand)]';
  }

  return bar.state === 'future'
    ? `font-semibold ${FAINT_CLASS_NAME} opacity-50`
    : `font-semibold ${FAINT_CLASS_NAME}`;
}

type MonthBarItemProps = BarTexts & { bar: MonthBar; year: number; title: string; axisMax: number };

/** 달 칸의 화면 읽기 라벨과 툴팁 두 줄 */
function describeBar({ bar, year, title, countText, emptyText }: MonthBarItemProps) {
  const valueText = bar.rate === null ? '-' : `${bar.rate}%`;
  const detail = bar.rate === null ? emptyText(bar) : countText(bar);
  const label =
    bar.rate === null
      ? `${year}년 ${bar.month}월 ${detail}`
      : `${year}년 ${bar.month}월 ${title} ${bar.rate}%, ${detail}`;

  return {
    detail,
    label: bar.isCurrent ? `${label}, 진행 중` : label,
    tipTitle: `${bar.month}월 ${valueText}${bar.isCurrent ? ' · 진행 중' : ''}`,
  };
}

/** 툴팁 자리: 막대 바로 위. 1~6월은 오른쪽으로, 7~12월은 왼쪽으로 펼쳐 카드 밖으로 나가지 않게 한다. */
function tipStyleOf(bar: MonthBar, axisMax: number): CSSProperties {
  return {
    bottom: bar.rate === null ? '18px' : `calc(${barHeight(bar.rate, axisMax)}% + 6px)`,
    ...(bar.month <= 6 ? { left: '-8px' } : { right: '-8px' }),
  };
}

/** 막대: 이번 달은 진한 색, 0%는 2px 최소 막대, 높이는 축 위끝에 견준 비율 */
function BarFill({ bar, axisMax }: { bar: MonthBar; axisMax: number }) {
  if (bar.rate === null) {
    return (
      <span aria-hidden="true" className={`text-[11px] leading-none ${FAINT_CLASS_NAME}`}>
        -
      </span>
    );
  }

  const color = bar.state === 'current' ? 'bg-[var(--brand)]' : 'bg-[var(--brand)]/35';

  return (
    <span
      aria-hidden="true"
      className={`block w-3.5 rounded-t-[5px] ${color} ${bar.rate === 0 ? 'h-0.5' : ''} group-hover/bar:bg-[var(--brand-hover)]`}
      style={bar.rate === 0 ? undefined : { height: `${barHeight(bar.rate, axisMax)}%` }}
    />
  );
}

/** 달 칸 하나: 막대(또는 '-')와 툴팁. 아직 안 온 달은 비어 있고 포커스되지 않는다. */
function MonthBarItem(props: MonthBarItemProps) {
  const { bar, axisMax } = props;

  if (bar.state === 'future') {
    return <li aria-hidden="true" className="relative h-full" />;
  }

  const { label, tipTitle, detail } = describeBar(props);

  // 누르는 동작은 없지만 키보드·모바일 탭으로 툴팁을 보도록 포커스를 받는다(명세 3-3).
  return (
    <li
      aria-current={bar.isCurrent ? 'date' : undefined}
      aria-label={label}
      className={`group/bar relative flex h-full cursor-default items-end justify-center rounded-md ${FOCUS_CLASS_NAME}`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: 툴팁을 키보드·탭으로 열기 위한 포커스다(명세 3-3).
      tabIndex={0}
    >
      <BarFill axisMax={axisMax} bar={bar} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-10 hidden rounded-[10px] bg-[var(--foreground)] px-2.5 py-[7px] text-xs whitespace-nowrap text-[var(--surface)] tabular-nums group-hover/bar:block group-focus/bar:block"
        style={tipStyleOf(bar, axisMax)}
      >
        <b className="block text-[13px]">{tipTitle}</b>
        {detail}
      </span>
    </li>
  );
}

// ---------------------------------------------------------------- 유입 비율 카드

const INFLOW_COLOR_CLASS_NAMES: Record<InflowKey, string> = {
  instagram: 'bg-[var(--brand)]/45',
  naverLand: 'bg-[var(--brand)]',
  other: 'bg-[var(--muted)]/35',
};

/**
 * 전체 미팅의 유입 경로 비율: 가로 누적 막대 한 줄 + 범례.
 * 비율은 유입 경로를 넣은 미팅끼리 내고, 미입력은 막대 아래 한 줄로 따로 센다(ADR-0026 D-6).
 */
export function InflowCard({ inflow }: { inflow: InflowCounts }) {
  const { total, unknown, items } = buildInflowShares(inflow);
  const unknownLine =
    unknown > 0 ? (
      <p className="mt-3 flex items-center justify-between border-t border-[var(--line)]/60 pt-3 text-[13px] text-[var(--muted)]">
        <span>
          미입력<span className={FAINT_CLASS_NAME}> · 비율에서 뺐어요</span>
        </span>
        <span className="w-12 text-right tabular-nums">{formatCount(unknown)}건</span>
      </p>
    ) : null;

  return (
    <section className={DASHBOARD_CARD_CLASS_NAME}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold">유입 비율</h3>
        <span className={`text-[13px] ${FAINT_CLASS_NAME} tabular-nums`}>
          전체 미팅 {formatCount(total + unknown)}건
        </span>
      </div>
      {total === 0 ? (
        <>
          <div aria-hidden="true" className="mt-4 h-3 w-full rounded-full bg-[var(--background)]" />
          <p className="mt-3 text-[13px] text-[var(--muted)]">
            {unknown > 0 ? '아직 유입 경로를 넣은 미팅이 없습니다' : '아직 미팅이 없습니다'}
          </p>
          {unknownLine}
        </>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="mt-4 flex h-3 w-full gap-0.5 overflow-hidden rounded-full"
          >
            {items
              .filter((item) => item.count > 0)
              .map((item) => (
                <span
                  className={`h-full min-w-1 ${INFLOW_COLOR_CLASS_NAMES[item.key]}`}
                  key={item.key}
                  style={{ width: `${item.width}%` }}
                />
              ))}
          </div>
          <ul aria-label="유입 경로별 미팅" className="mt-4 grid gap-2.5">
            {items.map((item) => {
              const isZero = item.count === 0;

              return (
                <li
                  className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 text-sm"
                  key={item.key}
                >
                  <span
                    aria-hidden="true"
                    className={`size-2 rounded-full ${INFLOW_COLOR_CLASS_NAMES[item.key]}`}
                  />
                  <span className="font-semibold">{item.label}</span>
                  <span
                    className={`w-11 text-right font-bold tabular-nums ${isZero ? FAINT_CLASS_NAME : ''}`}
                  >
                    {item.share}%
                  </span>
                  <span className={`w-12 text-right text-[13px] ${FAINT_CLASS_NAME} tabular-nums`}>
                    {formatCount(item.count)}건
                  </span>
                </li>
              );
            })}
          </ul>
          {unknownLine}
        </>
      )}
    </section>
  );
}
