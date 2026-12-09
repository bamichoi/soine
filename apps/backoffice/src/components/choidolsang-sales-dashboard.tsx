'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { ErrorNotice, Notice, PageHead, PeriodNav } from '@/components/page-parts';
import { SalesConceptTable } from '@/components/sales-concept-table';
import { SalesItemsTable } from '@/components/sales-items-table';
import { SalesTrendChart } from '@/components/sales-trend-chart';
import { addMonths, formatYearMonthParam, parseYearMonth, type YearMonth } from '@/lib/calendar';
import { getSeoulToday } from '@/lib/choidolsang-inquiries-api';
import {
  getSalesSummary,
  SALES_YEAR_MAX,
  SALES_YEAR_MIN,
  type SalesPeriod,
  type SalesSummary,
} from '@/lib/choidolsang-sales-api';
import { formatCount } from '@/lib/goodplace-format';
import { DEFAULT_PAGE_SIZE, parsePageSize } from '@/lib/list-query';
import { formatWon } from '@/lib/money';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME, HERO_CLASS_NAME } from '@/lib/ui';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; key: string; summary: SalesSummary };

function parsePage(value: string | null): number {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function isYearInRange(year: number): boolean {
  return year >= SALES_YEAR_MIN && year <= SALES_YEAR_MAX;
}

// 주소의 ?month=2026-11 또는 ?year=2026을 읽는다. 없거나 범위 밖이면 이번 달.
function readPeriod(params: URLSearchParams, thisMonth: YearMonth): SalesPeriod {
  const year = params.get('year');

  if (year && /^\d{4}$/.test(year) && isYearInRange(Number(year))) {
    return { key: year, kind: 'year' };
  }

  const month = parseYearMonth(params.get('month'));

  return {
    key: formatYearMonthParam(month && isYearInRange(month.year) ? month : thisMonth),
    kind: 'month',
  };
}

function periodYear(period: SalesPeriod): number {
  return Number(period.key.slice(0, 4));
}

function periodTitle(period: SalesPeriod): string {
  if (period.kind === 'year') {
    return `${period.key}년`;
  }

  const [year, month] = period.key.split('-').map(Number);
  return `${year}년 ${month}월`;
}

/** 첫 카드에 쓰는 짧은 기간 이름: 월별 '11월', 연간 '2026년' */
function shortPeriod(period: SalesPeriod): string {
  return period.kind === 'year' ? `${period.key}년` : `${Number(period.key.slice(5, 7))}월`;
}

/** 앞뒤 기간. 2000~2100년 밖이면 null */
function shiftPeriod(period: SalesPeriod, amount: number): SalesPeriod | null {
  if (period.kind === 'year') {
    const year = periodYear(period) + amount;
    return isYearInRange(year) ? { key: String(year), kind: 'year' } : null;
  }

  const next = addMonths(parseYearMonth(period.key) as YearMonth, amount);
  return isYearInRange(next.year) ? { key: formatYearMonthParam(next), kind: 'month' } : null;
}

// ---------------------------------------------------------------- 제목 줄

function KindSegment({
  kind,
  onChange,
}: {
  kind: SalesPeriod['kind'];
  onChange: (kind: SalesPeriod['kind']) => void;
}) {
  return (
    <fieldset
      aria-label="보기 단위"
      className="m-0 inline-flex rounded-[14px] border-0 bg-[var(--line)] p-1"
    >
      {(['month', 'year'] as const).map((value) => (
        <button
          aria-pressed={kind === value}
          className={`cursor-pointer rounded-[10px] px-4 py-[7px] text-sm font-bold transition ${
            kind === value
              ? 'bg-[var(--surface)] text-[var(--foreground)] shadow-(--shadow-xs)'
              : 'text-[var(--muted)] hover:bg-[var(--surface)]/50 hover:text-[var(--foreground)]'
          } ${FOCUS_CLASS_NAME}`}
          key={value}
          onClick={() => onChange(value)}
          type="button"
        >
          {value === 'month' ? '월별' : '연간'}
        </button>
      ))}
    </fieldset>
  );
}

// ---------------------------------------------------------------- 첫 카드: 합계·알약·추이

// 앞 기간 대비 증감. 색만으로 뜻을 전하지 않도록 ▲▼ 기호와 글을 함께 쓴다.
function ChangeText({ summary }: { summary: SalesSummary }) {
  const previousLabel = summary.period.kind === 'month' ? '지난달' : '지난해';

  if (summary.changeRate === null) {
    return <span className={FAINT_CLASS_NAME}>{previousLabel} 매출 없음</span>;
  }

  if (summary.changeRate === 0) {
    return <span className="text-[var(--muted)]">{previousLabel}과 같음</span>;
  }

  const isUp = summary.changeRate > 0;

  return (
    <span className={`font-bold ${isUp ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
      {previousLabel}보다 {isUp ? '▲' : '▼'} {Math.abs(summary.changeRate)}%
    </span>
  );
}

function Pill({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-[var(--background)] px-4 py-3.5">
      <p className="text-[13px] font-semibold text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-xl font-extrabold break-all tabular-nums">{value}</p>
      {sub ? <p className={`mt-0.5 text-xs tabular-nums ${FAINT_CLASS_NAME}`}>{sub}</p> : null}
    </div>
  );
}

type HeroProps = {
  period: SalesPeriod;
  summary: SalesSummary;
  monthHref: (month: string) => string;
};

/** 첫 카드. 왼쪽 합계와 알약 넷, 오른쪽 12개 달 추이 막대. xl 미만은 막대를 아래로 */
function SalesHero({ period, summary, monthHref }: HeroProps) {
  const label = `${shortPeriod(period)} 매출`;

  return (
    <section
      aria-label={`${label} 요약`}
      className={`grid gap-6 xl:grid-cols-[1fr_420px] xl:gap-8 ${HERO_CLASS_NAME}`}
    >
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-[var(--muted)]">{label}</p>
        <p className="mt-1.5 text-[36px] leading-[1.15] font-extrabold tracking-[-0.03em] break-all tabular-nums md:text-[44px]">
          {formatCount(summary.totalAmount)}
          <small className="ml-0.5 text-[22px] font-bold md:text-[26px]">원</small>
        </p>
        <p className="mt-1 text-sm tabular-nums">
          <ChangeText summary={summary} />
        </p>
        <div className="mt-[22px] grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <Pill
            label="완료 건수"
            sub={formatWon(summary.completed.totalAmount)}
            value={`${formatCount(summary.count)}건`}
          />
          <Pill label="건당 평균" sub="업무 완료 건만" value={formatWon(summary.averageAmount)} />
          <Pill
            label="취소 수익"
            sub={`취소 ${formatCount(summary.cancelRevenue.count)}건 · 돌려주지 않은 예약금`}
            value={formatWon(summary.cancelRevenue.totalAmount)}
          />
          <Pill
            label="예정 매출"
            sub={`예약중 ${formatCount(summary.expected.count)}건 · 이 기간 행사`}
            value={formatWon(summary.expected.totalAmount)}
          />
        </div>
        <p className={`mt-3 text-xs ${FAINT_CLASS_NAME}`}>
          {/* 사람이 확정해야 함: 매출 정의(ADR-0029 결정 4, 2026-12-09 사용자 확정) */}
          매출은 업무 완료한 예약의 수입(최종 결제 금액 − 지출, 완료를 누른 날)과 취소 수익(취소를
          누른 날)을 더한 값입니다. 예정 매출도 지출을 뺀 금액입니다.
        </p>
      </div>
      <SalesTrendChart
        monthHref={monthHref}
        selectedMonth={period.kind === 'month' ? period.key : null}
        title={period.kind === 'month' ? '최근 12개월' : `${period.key}년 흐름`}
        trend={summary.trend}
      />
    </section>
  );
}

// ---------------------------------------------------------------- 화면

// 매출 화면. 업무 완료 수입(최종 결제 금액 − 지출)은 완료를 누른 날, 취소 수익은 취소를 누른 날(한국 날짜) 기준으로 모은다(ADR-0007, ADR-0029).
// 기간(?month=, ?year=), 내역 페이지(&page=)·개수(&size=)는 주소에 남긴다. 기본인 이번 달은 생략한다.
export function ChoidolsangSalesDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const thisMonth = parseYearMonth(getSeoulToday().slice(0, 7)) as YearMonth;
  const period = readPeriod(new URLSearchParams(searchParams.toString()), thisMonth);
  const page = parsePage(searchParams.get('page'));
  const size = parsePageSize(searchParams.get('size'));
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const periodKey = `${period.kind}:${period.key}`;

  useEffect(() => {
    let isActive = true;
    setState({ kind: 'loading' });
    const [kind, key] = periodKey.split(':') as [SalesPeriod['kind'], string];

    // reloadKey는 '다시 시도'로 같은 기간을 다시 불러오기 위한 값이다.
    void reloadKey;
    getSalesSummary({ key, kind })
      .then((summary) => {
        if (isActive) {
          setState({ key: periodKey, kind: 'loaded', summary });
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
  }, [periodKey, reloadKey]);

  function hrefFor(next: SalesPeriod, nextPage = 1, nextSize = size): string {
    const params = new URLSearchParams();
    const isThisMonth = next.kind === 'month' && next.key === formatYearMonthParam(thisMonth);

    if (!isThisMonth) {
      params.set(next.kind, next.key);
    }

    if (nextPage > 1) {
      params.set('page', String(nextPage));
    }

    if (nextSize !== DEFAULT_PAGE_SIZE) {
      params.set('size', String(nextSize));
    }

    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  }

  function goTo(next: SalesPeriod, nextPage = 1, nextSize = size) {
    router.replace(hrefFor(next, nextPage, nextSize), { scroll: false });
  }

  // 월별 → 연간: 그 달의 해. 연간 → 월별: 올해면 이번 달, 다른 해면 1월.
  function handleKindChange(kind: SalesPeriod['kind']) {
    if (kind === period.kind) {
      return;
    }

    const year = periodYear(period);

    if (kind === 'year') {
      goTo({ key: String(year), kind: 'year' });
    } else {
      const month = year === thisMonth.year ? thisMonth.month : 1;
      goTo({ key: formatYearMonthParam({ month, year }), kind: 'month' });
    }
  }

  function moveTo(amount: number) {
    const next = shiftPeriod(period, amount);
    return next ? () => goTo(next) : null;
  }

  const unit = period.kind === 'year' ? '해' : '달';
  // 기간이 바뀐 직후 새로 불러오기 전에는 이전 기간의 응답이 남아 있으므로 쓰지 않는다.
  const summary = state.kind === 'loaded' && state.key === periodKey ? state.summary : null;

  return (
    <section aria-label="매출">
      <PageHead title="매출">
        <KindSegment kind={period.kind} onChange={handleKindChange} />
        <PeriodNav
          label={periodTitle(period)}
          next={{ label: `다음 ${unit}`, onClick: moveTo(1) }}
          previous={{ label: `이전 ${unit}`, onClick: moveTo(-1) }}
        />
      </PageHead>

      {state.kind === 'error' ? (
        <ErrorNotice
          onRetry={() => setReloadKey((key) => key + 1)}
          text="매출을 불러오지 못했습니다."
        />
      ) : summary ? (
        <>
          <SalesHero
            monthHref={(month) => hrefFor({ key: month, kind: 'month' })}
            period={period}
            summary={summary}
          />
          <SalesConceptTable rows={summary.byConcept} />
        </>
      ) : (
        <Notice text="매출을 불러오고 있습니다." />
      )}

      <SalesItemsTable
        onPageChange={(nextPage) => goTo(period, nextPage)}
        onPageSizeChange={(nextSize) => goTo(period, 1, nextSize)}
        page={page}
        period={period}
        size={size}
      />
    </section>
  );
}
