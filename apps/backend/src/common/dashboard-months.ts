// 대시보드 비율 지표의 달 계산 (Issue #67). 초이돌상·굿플레이스 대시보드가 같이 쓴다.
// 달 경계는 한국 시각(Asia/Seoul, UTC+9, 서머타임 없음)이다.

const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

export type YearMonth = { year: number; month: number };

/** 비율 지표의 한 달: 분모(total)와 분자(converted) 건수. %는 화면이 계산한다. */
export type DashboardMonth = {
  /** 1 ~ 12 */
  month: number;
  total: number;
  converted: number;
};

/** 시각이 한국 시각으로 몇 년 몇 월인지 */
export function toSeoulYearMonth(date: Date): YearMonth {
  const seoul = new Date(date.getTime() + SEOUL_OFFSET_MS);
  return { month: seoul.getUTCMonth() + 1, year: seoul.getUTCFullYear() };
}

/** 그 달 1일 (YYYY-MM-DD). DATE 컬럼 비교에 쓴다. */
export function firstDayOf({ year, month }: YearMonth): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

/** 다음 달 */
export function nextMonth({ year, month }: YearMonth): YearMonth {
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
}

/** 한국 시각으로 그 달 1일 0시 */
export function seoulMonthStart(yearMonth: YearMonth): Date {
  return new Date(`${firstDayOf(yearMonth)}T00:00:00+09:00`);
}

/**
 * DB가 센 달별 건수를 1월부터 이번 달까지 채운다. 건수가 없는 달은 0, 범위 밖의 달은 버린다.
 */
export function fillMonths(
  rows: { month: number; total: number; converted: number }[],
  lastMonth: number,
): DashboardMonth[] {
  const byMonth = new Map(rows.map((row) => [Number(row.month), row]));

  return Array.from({ length: lastMonth }, (_, index) => {
    const row = byMonth.get(index + 1);
    return {
      converted: row ? Number(row.converted) : 0,
      month: index + 1,
      total: row ? Number(row.total) : 0,
    };
  });
}
