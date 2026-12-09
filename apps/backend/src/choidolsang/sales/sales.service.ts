import { Injectable } from '@nestjs/common';
import { DEFAULT_PAGE_SIZE, type Pagination, toPagination } from '../../common/page-size';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { sumExpenses, toIncomeAmount } from '../reservations/income';
import type { SalesItemsQueryDto, SalesPeriodQueryDto } from './dto/sales-query.dto';
import {
  monthPeriod,
  monthRange,
  previousPeriod,
  type SalesPeriod,
  toSeoulMonthKey,
  trendMonths,
  yearPeriod,
} from './sales-period';

export type SalesSummary = {
  period: { kind: 'month' | 'year'; key: string };
  /** 매출 합계 = 업무 완료 수입 + 취소 수익 */
  totalAmount: number;
  /** 업무 완료 건수 */
  count: number;
  /** 업무 완료 건당 평균 수입 (원, 반올림). 취소 수익은 넣지 않는다. 건수가 0이면 0 */
  averageAmount: number;
  /** 업무 완료된 예약의 수입 = 최종 결제 금액 − 지출 합계 (완료 시각 기준, ADR-0029) */
  completed: { totalAmount: number; count: number };
  /** 취소 수익: 취소환불하며 돌려주지 않은 예약금 (취소 시각 기준, 0원 취소는 빼고 센다) */
  cancelRevenue: { totalAmount: number; count: number };
  /** 바로 앞 기간(지난달·지난해) 매출 합계 (취소 수익 포함) */
  previousTotalAmount: number;
  /** 앞 기간 대비 증감률(%). 앞 기간 매출이 0이면 null */
  changeRate: number | null;
  /** 예정 매출: 이 기간에 행사가 있는 예약중 예약의 수입 */
  expected: { totalAmount: number; count: number };
  /** 12개 달의 매출(취소 수익 포함)과 매출 건수 (월 보기: 최근 12개월, 연 보기: 그해 1~12월) */
  trend: { month: string; totalAmount: number; count: number }[];
  /** 돌상 컨셉별 업무 완료 수입, 많은 순. 취소 수익은 넣지 않는다. */
  byConcept: {
    conceptId: string;
    name: string;
    isDeleted: boolean;
    count: number;
    totalAmount: number;
    /** 이 기간 업무 완료 수입에서 차지하는 비중(%, 소수 첫째 자리) */
    share: number;
  }[];
};

/** 매출 내역 한 줄. 업무 완료(completed) 또는 취소 수익(cancelled) */
export type SalesItem = {
  code: string;
  status: 'completed' | 'cancelled';
  /** 매출로 잡힌 시각: 업무 완료 시각 또는 취소 시각 */
  recordedAt: string;
  eventAt: string;
  customerName: string;
  conceptName: string;
  /** 매출 금액: 업무 완료는 수입(최종 결제 금액 − 지출), 취소는 취소 수익 */
  amount: number;
};

export type SalesItemsResponse = {
  items: SalesItem[];
  pagination: Pagination;
};

type Range = { start: Date; end: Date };

/** 행마다 지출 금액을 함께 읽는다(수입 계산) */
const EXPENSE_AMOUNTS = { select: { amount: true } } as const;

/** 행 하나의 수입 = 최종 결제 금액 − 지출 합계 */
function incomeOf(row: { totalAmount: number; expenses: { amount: number }[] }): number {
  return toIncomeAmount(row.totalAmount, sumExpenses(row.expenses));
}

/** 합계 집계 결과에서 수입 합계 = 최종 결제 금액 합계 − 지출 합계 */
function incomeSum(
  reservations: { _sum: { totalAmount: number | null } },
  expenses: { _sum: { amount: number | null } },
): number {
  return toIncomeAmount(reservations._sum.totalAmount ?? 0, expenses._sum.amount ?? 0);
}

/**
 * 업무 완료 매출: 완료를 누른 시각 기준. 금액은 수입(최종 결제 금액 − 지출 합계)이다.
 * 사람이 확정해야 함: 매출 정의 변경(ADR-0029 결정 4, ADR-0007 결정 1 개정, 2026-12-09 사용자 확정).
 */
function completedIn({ start, end }: Range) {
  return { completedAt: { gte: start, lt: end }, status: 'completed' as const };
}

/** 취소 수익: 취소를 누른 시각 기준, 돌려주지 않은 예약금이 있는 것만 (ADR-0007, ADR-0012) */
function cancelRevenueIn({ start, end }: Range) {
  return {
    cancelRevenue: { gt: 0 },
    cancelledAt: { gte: start, lt: end },
    status: 'cancelled' as const,
  };
}

export function toPeriod(query: SalesPeriodQueryDto): SalesPeriod {
  if (query.month) {
    return monthPeriod(query.month);
  }

  return yearPeriod(query.year as number);
}

function roundShare(value: number): number {
  return Math.round(value * 10) / 10;
}

@Injectable()
export class ChoidolsangSalesService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(query: SalesPeriodQueryDto): Promise<SalesSummary> {
    const period = toPeriod(query);
    const months = trendMonths(period);
    const before = previousPeriod(period);
    const trendRange = monthRange(months);
    const reservation = this.prisma.choidolsangReservation;
    const expense = this.prisma.choidolsangReservationExpense;
    const expectedWhere = {
      eventAt: { gte: period.start, lt: period.end },
      status: 'reserved' as const,
    };

    const [
      completed,
      cancelled,
      previousCompleted,
      previousCancelled,
      expected,
      completedTrendRows,
      cancelledTrendRows,
      conceptRows,
      completedExpenses,
      previousCompletedExpenses,
      expectedExpenses,
    ] = await this.prisma.$transaction([
      reservation.aggregate({
        _count: true,
        _sum: { totalAmount: true },
        where: completedIn(period),
      }),
      reservation.aggregate({
        _count: true,
        _sum: { cancelRevenue: true },
        where: cancelRevenueIn(period),
      }),
      reservation.aggregate({ _sum: { totalAmount: true }, where: completedIn(before) }),
      reservation.aggregate({ _sum: { cancelRevenue: true }, where: cancelRevenueIn(before) }),
      reservation.aggregate({ _count: true, _sum: { totalAmount: true }, where: expectedWhere }),
      reservation.findMany({
        select: { completedAt: true, expenses: EXPENSE_AMOUNTS, totalAmount: true },
        where: completedIn(trendRange),
      }),
      reservation.findMany({
        select: { cancelRevenue: true, cancelledAt: true },
        where: cancelRevenueIn(trendRange),
      }),
      reservation.findMany({
        select: {
          concept: { select: { deletedAt: true, id: true, name: true } },
          expenses: EXPENSE_AMOUNTS,
          totalAmount: true,
        },
        where: completedIn(period),
      }),
      expense.aggregate({ _sum: { amount: true }, where: { reservation: completedIn(period) } }),
      expense.aggregate({ _sum: { amount: true }, where: { reservation: completedIn(before) } }),
      expense.aggregate({ _sum: { amount: true }, where: { reservation: expectedWhere } }),
    ]);

    const completedAmount = incomeSum(completed, completedExpenses);
    const cancelRevenueAmount = cancelled._sum.cancelRevenue ?? 0;
    const totalAmount = completedAmount + cancelRevenueAmount;
    const count = completed._count;
    const previousTotalAmount =
      incomeSum(previousCompleted, previousCompletedExpenses) +
      (previousCancelled._sum.cancelRevenue ?? 0);
    const trendRows = [
      ...completedTrendRows.map((row) => ({ amount: incomeOf(row), at: row.completedAt })),
      ...cancelledTrendRows.map((row) => ({ amount: row.cancelRevenue ?? 0, at: row.cancelledAt })),
    ];

    return {
      averageAmount: count > 0 ? Math.round(completedAmount / count) : 0,
      byConcept: this.groupByConcept(
        conceptRows.map((row) => ({ amount: incomeOf(row), concept: row.concept })),
        completedAmount,
      ),
      cancelRevenue: { count: cancelled._count, totalAmount: cancelRevenueAmount },
      changeRate:
        previousTotalAmount > 0
          ? roundShare(((totalAmount - previousTotalAmount) / previousTotalAmount) * 100)
          : null,
      completed: { count, totalAmount: completedAmount },
      count,
      expected: { count: expected._count, totalAmount: incomeSum(expected, expectedExpenses) },
      period: { key: period.key, kind: period.kind },
      previousTotalAmount,
      totalAmount,
      trend: this.groupByMonth(trendRows, months),
    };
  }

  /**
   * 기간 매출 내역: 업무 완료와 취소 수익을 매출로 잡힌 시각 최근 순으로 섞어 보여 준다.
   * 두 기준 시각이 달라 DB에서 한 번에 정렬하지 않고, 기간의 행을 읽어 서버에서 정렬·자른다
   * (한 해 예약 수가 많지 않다. 많아지면 SQL UNION으로 바꾼다).
   */
  async items(query: SalesItemsQueryDto): Promise<SalesItemsResponse> {
    const period = toPeriod(query);
    const page = query.page ?? 1;
    const pageSize = query.size ?? DEFAULT_PAGE_SIZE;
    const select = {
      cancelRevenue: true,
      cancelledAt: true,
      code: true,
      completedAt: true,
      concept: { select: { name: true } },
      createdAt: true,
      customerName: true,
      eventAt: true,
      expenses: EXPENSE_AMOUNTS,
      totalAmount: true,
    } as const;
    const [completedRows, cancelledRows] = await this.prisma.$transaction([
      this.prisma.choidolsangReservation.findMany({ select, where: completedIn(period) }),
      this.prisma.choidolsangReservation.findMany({ select, where: cancelRevenueIn(period) }),
    ]);

    type Row = (typeof completedRows)[number];
    const toItem = (row: Row, status: SalesItem['status']) => ({
      createdAt: row.createdAt,
      item: {
        amount: status === 'completed' ? incomeOf(row) : (row.cancelRevenue ?? 0),
        code: row.code,
        conceptName: row.concept.name,
        customerName: row.customerName,
        eventAt: row.eventAt.toISOString(),
        recordedAt: (
          (status === 'completed' ? row.completedAt : row.cancelledAt) as Date
        ).toISOString(),
        status,
      },
    });
    const all = [
      ...completedRows.map((row) => toItem(row, 'completed')),
      ...cancelledRows.map((row) => toItem(row, 'cancelled')),
    ].sort(
      (a, b) =>
        b.item.recordedAt.localeCompare(a.item.recordedAt) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    );

    return {
      items: all.slice((page - 1) * pageSize, page * pageSize).map((entry) => entry.item),
      pagination: toPagination(page, pageSize, all.length),
    };
  }

  private groupByMonth(
    rows: { at: Date | null; amount: number }[],
    months: string[],
  ): SalesSummary['trend'] {
    const byMonth = new Map(months.map((month) => [month, { count: 0, totalAmount: 0 }]));

    for (const row of rows) {
      const bucket = row.at ? byMonth.get(toSeoulMonthKey(row.at)) : undefined;

      if (bucket) {
        bucket.count += 1;
        bucket.totalAmount += row.amount;
      }
    }

    return months.map((month) => ({
      month,
      ...(byMonth.get(month) as { count: number; totalAmount: number }),
    }));
  }

  private groupByConcept(
    rows: { concept: { id: string; name: string; deletedAt: Date | null }; amount: number }[],
    totalAmount: number,
  ): SalesSummary['byConcept'] {
    const byConcept = new Map<string, SalesSummary['byConcept'][number]>();

    for (const { concept, amount } of rows) {
      const entry = byConcept.get(concept.id) ?? {
        conceptId: concept.id,
        count: 0,
        isDeleted: concept.deletedAt !== null,
        name: concept.name,
        share: 0,
        totalAmount: 0,
      };
      entry.count += 1;
      entry.totalAmount += amount;
      byConcept.set(concept.id, entry);
    }

    return [...byConcept.values()]
      .map((entry) => ({
        ...entry,
        share: totalAmount > 0 ? roundShare((entry.totalAmount / totalAmount) * 100) : 0,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount || a.name.localeCompare(b.name, 'ko'));
  }
}
