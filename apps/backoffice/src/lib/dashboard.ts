// 대시보드 지표 계산 (docs/design/dashboard.md, Issue #67). 초이돌상·굿플레이스 대시보드가 같이 쓴다.
// 서버는 건수만 주고 %는 여기서 계산한다. 비율은 반올림한 정수 %.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).

/** 비율 지표의 한 달: 분모(total)와 분자(converted) 건수 */
export type DashboardMonth = { month: number; total: number; converted: number };

/**
 * 초이돌상 한 달: 문의(total)·전환(converted)·일정 중복 거절(duplicateRejected) 건수.
 * duplicateRejected는 거절 사유 종류가 일정 중복(schedule_conflict)인 문의만 센다(ADR-0025).
 */
export type ChoidolsangDashboardMonth = DashboardMonth & { duplicateRejected: number };

/** GET /admin/choidolsang/dashboard */
export type ChoidolsangDashboard = {
  /** 한국 시각 기준 오늘의 해·달 */
  year: number;
  month: number;
  /** 상담 대비 예약 전환과 일정 중복 거절 수. 1월부터 이번 달까지 */
  conversion: { months: ChoidolsangDashboardMonth[] };
};

/** GET /admin/goodplace/dashboard */
export type GoodplaceDashboard = {
  year: number;
  month: number;
  /** 미팅 대비 계약 성사. 1월부터 이번 달까지 */
  closing: { months: DashboardMonth[] };
  /** 유입 경로별 전체 미팅 수 */
  inflow: InflowCounts;
};

/** 유입 경로별 미팅 수. unknown은 유입 경로를 아직 넣지 않은 미팅 수(ADR-0026 D-6) */
export type InflowCounts = {
  naverLand: number;
  instagram: number;
  other: number;
  unknown: number;
};

/** 반올림한 정수 %. 분모가 0이면 null('-') */
export function toRate(converted: number, total: number): number | null {
  return total > 0 ? Math.round((converted / total) * 100) : null;
}

/**
 * 중복 예약률(일정 중복 거절 ÷ 전환)을 비율 막대가 읽는 모양으로 바꾼다:
 * 분모(total) = 전환, 분자(converted) = 일정 중복 거절.
 * 전환이 0인 달은 분모 0이라 '-'가 된다. 100%를 넘을 수 있다.
 */
export function toDuplicateMonths(months: ChoidolsangDashboardMonth[]): DashboardMonth[] {
  return months.map((item) => ({
    converted: item.duplicateRejected,
    month: item.month,
    total: item.converted,
  }));
}

/** 비율 막대 축의 위끝(%). 기본 100, 100%를 넘는 달이 있으면 그 최댓값을 50 단위로 올린다. */
export function rateAxisMax(bars: { rate: number | null }[]): number {
  const highest = Math.max(0, ...bars.map((bar) => bar.rate ?? 0));

  return Math.max(100, Math.ceil(highest / 50) * 50);
}

/** 축 위끝에 견준 막대 높이(%). 값이 없으면 0 */
export function barHeight(rate: number | null, axisMax: number): number {
  return rate === null || axisMax <= 0 ? 0 : (rate / axisMax) * 100;
}

/**
 * 달 막대 하나의 상태
 * - past: 지난 달, 분모 > 0
 * - current: 이번 달, 분모 > 0
 * - empty: 분모 0 (지난 달·이번 달)
 * - future: 아직 안 온 달
 */
export type MonthBarState = 'past' | 'current' | 'empty' | 'future';

export type MonthBar = {
  month: number;
  state: MonthBarState;
  isCurrent: boolean;
  total: number;
  converted: number;
  /** 정수 %. empty·future는 null */
  rate: number | null;
};

/** 1~12월 막대. 응답에 없는 달(이번 달 뒤)은 future */
export function buildMonthBars(months: DashboardMonth[], currentMonth: number): MonthBar[] {
  const byMonth = new Map(months.map((item) => [item.month, item]));

  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const item = byMonth.get(month);
    const isCurrent = month === currentMonth;

    if (month > currentMonth) {
      return { converted: 0, isCurrent, month, rate: null, state: 'future', total: 0 };
    }

    const total = item?.total ?? 0;
    const converted = item?.converted ?? 0;
    const rate = toRate(converted, total);

    return {
      converted,
      isCurrent,
      month,
      rate,
      state: rate === null ? 'empty' : isCurrent ? 'current' : 'past',
      total,
    };
  });
}

/** 이번 달 항목. 없으면 0건 */
export function currentMonthOf(months: DashboardMonth[], currentMonth: number): DashboardMonth {
  return (
    months.find((item) => item.month === currentMonth) ?? {
      converted: 0,
      month: currentMonth,
      total: 0,
    }
  );
}

/** 비율을 내는 세 경로 (미입력은 비율에서 뺀다) */
export type InflowKey = Exclude<keyof InflowCounts, 'unknown'>;

/** 유입 경로 순서와 이름 (순서 고정: 네이버부동산 → 인스타그램 → 기타) */
export const INFLOW_SOURCES: { key: InflowKey; label: string }[] = [
  { key: 'naverLand', label: '네이버부동산' },
  { key: 'instagram', label: '인스타그램' },
  { key: 'other', label: '기타' },
];

export type InflowShare = {
  key: InflowKey;
  label: string;
  count: number;
  /** 반올림 정수 %. 합이 99·101이 될 수 있다. 전체가 0이면 0 */
  share: number;
  /** 누적 막대 조각 너비(%). 반올림하지 않은 값 */
  width: number;
};

/**
 * 세 경로의 비율. total은 유입 경로를 넣은 미팅(세 경로 합)이고, 미입력(unknown)은 비율에서 빼고
 * unknown으로 따로 돌려준다. 전체 미팅 수 = total + unknown.
 */
export function buildInflowShares(inflow: InflowCounts): {
  total: number;
  unknown: number;
  items: InflowShare[];
} {
  const total = INFLOW_SOURCES.reduce((sum, { key }) => sum + inflow[key], 0);

  return {
    unknown: inflow.unknown,
    items: INFLOW_SOURCES.map(({ key, label }) => {
      const count = inflow[key];
      return {
        count,
        key,
        label,
        share: total > 0 ? Math.round((count / total) * 100) : 0,
        width: total > 0 ? (count / total) * 100 : 0,
      };
    }),
    total,
  };
}
