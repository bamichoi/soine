import { requestAdminApi } from '@/lib/admin-auth-api';
import { DEFAULT_PAGE_SIZE, type Paginated } from '@/lib/list-query';

/** 화면에서 오갈 수 있는 해 */
export const SALES_YEAR_MIN = 2000;
export const SALES_YEAR_MAX = 2100;

/** 매출 조회 기간: 한 달(YYYY-MM) 또는 한 해(YYYY) */
export type SalesPeriod = { kind: 'month'; key: string } | { kind: 'year'; key: string };

export type SalesSummary = {
  period: SalesPeriod;
  /** 매출 합계 = 업무 완료 수입 + 취소 수익 */
  totalAmount: number;
  /** 업무 완료 건수 */
  count: number;
  /** 업무 완료 건당 평균 수입 (취소 수익 빼고) */
  averageAmount: number;
  /** 업무 완료된 예약의 수입 = 최종 결제 금액 − 지출 (완료한 날 기준, ADR-0029) */
  completed: { totalAmount: number; count: number };
  /** 취소 수익: 취소하며 돌려주지 않은 예약금 (취소한 날 기준) */
  cancelRevenue: { totalAmount: number; count: number };
  /** 앞 기간 매출 합계 (취소 수익 포함) */
  previousTotalAmount: number;
  /** 앞 기간 대비 증감률(%). 앞 기간 매출이 0이면 null */
  changeRate: number | null;
  /** 이 기간에 행사가 있는 예약중 예약의 수입 */
  expected: { totalAmount: number; count: number };
  /** 달마다 매출 합계(취소 수익 포함)와 매출 건수 */
  trend: { month: string; totalAmount: number; count: number }[];
  /** 돌상 컨셉별 업무 완료 수입 (취소 수익 빼고) */
  byConcept: {
    conceptId: string;
    name: string;
    isDeleted: boolean;
    count: number;
    totalAmount: number;
    share: number;
  }[];
};

/** 매출 내역 한 줄: 업무 완료(completed) 또는 취소 수익(cancelled) */
export type SalesItem = {
  code: string;
  status: 'completed' | 'cancelled';
  /** 매출로 잡힌 시각: 업무 완료 시각 또는 취소 시각 */
  recordedAt: string;
  eventAt: string;
  customerName: string;
  conceptName: string;
  /** 업무 완료는 수입(최종 결제 금액 − 지출), 취소는 취소 수익 */
  amount: number;
};

export type SalesItemsResponse = Paginated<SalesItem>;

function periodParams(period: SalesPeriod): URLSearchParams {
  return new URLSearchParams(
    period.kind === 'month' ? { month: period.key } : { year: period.key },
  );
}

export async function getSalesSummary(period: SalesPeriod): Promise<SalesSummary> {
  const response = await requestAdminApi(`choidolsang/sales/summary?${periodParams(period)}`);

  return (await response.json()) as SalesSummary;
}

export async function listSalesItems(
  period: SalesPeriod,
  page: number,
  size: number,
): Promise<SalesItemsResponse> {
  const params = periodParams(period);

  if (page > 1) {
    params.set('page', String(page));
  }

  if (size !== DEFAULT_PAGE_SIZE) {
    params.set('size', String(size));
  }

  const response = await requestAdminApi(`choidolsang/sales/items?${params}`);

  return (await response.json()) as SalesItemsResponse;
}
