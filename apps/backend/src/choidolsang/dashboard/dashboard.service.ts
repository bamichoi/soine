import { Injectable } from '@nestjs/common';
import {
  type DashboardMonth,
  fillMonths,
  firstDayOf,
  nextMonth,
  toSeoulYearMonth,
} from '../../common/dashboard-months';
import { Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';

/** 초이돌상 달별 문의 집계: 전환 건수에 일정 중복 거절 건수(duplicateRejected)를 더한다. */
export type ChoidolsangDashboardMonth = DashboardMonth & {
  /** 그 달 문의 중 거절 사유 종류가 일정 중복(schedule_conflict)인 문의 수 (ADR-0025) */
  duplicateRejected: number;
};

export type ChoidolsangDashboard = {
  /** 한국 시각 기준 오늘의 해 */
  year: number;
  /** 한국 시각 기준 오늘의 달 (1 ~ 12) */
  month: number;
  /**
   * 상담 대비 예약 전환: 달마다 문의 수(total)와 그중 예약이 만들어진 문의 수(converted).
   * 중복 예약률(일정 중복 거절 ÷ 전환)을 위해 일정 중복으로 거절된 문의 수(duplicateRejected)도 함께 준다.
   * 1월부터 이번 달까지 순서대로 모두 들어 있다.
   */
  conversion: { months: ChoidolsangDashboardMonth[] };
};

type MonthRow = { month: number; total: number; converted: number; duplicateRejected: number };

/**
 * 올해 1월 1일부터 이번 달 말까지 문의를 문의 날짜(inquiredOn, 한국 날짜) 달별로 센다.
 * - 숨김 삭제된 문의(deletedAt)도 센다(ADR-0030). 사람이 확정해야 함: deletedAt 뜻 변경.
 * - 예약 행이 있으면 전환이다. 예약 상태는 보지 않으므로 취소환불된 예약도 전환으로 센다.
 *   (문의 하나에 예약 하나: reservations.inquiryId가 unique라 JOIN이 문의를 늘리지 않는다.)
 * - 거절(rejected)된 문의 중 거절 사유 종류가 일정 중복(schedule_conflict)인 것만 중복 거절로 센다(ADR-0025).
 */
export function conversionQuery(start: string, end: string): Prisma.Sql {
  return Prisma.sql`
    SELECT
      EXTRACT(MONTH FROM i."inquiredOn")::int AS "month",
      COUNT(*)::int AS "total",
      COUNT(r."id")::int AS "converted",
      COUNT(*) FILTER (
        WHERE i."status" = 'rejected' AND i."rejectionCategory" = 'schedule_conflict'
      )::int AS "duplicateRejected"
    FROM "choidolsang"."inquiries" i
    LEFT JOIN "choidolsang"."reservations" r ON r."inquiryId" = i."id"
    WHERE i."inquiredOn" >= ${start}::date
      AND i."inquiredOn" < ${end}::date
    GROUP BY 1
    ORDER BY 1
  `;
}

@Injectable()
export class ChoidolsangDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(now: Date = new Date()): Promise<ChoidolsangDashboard> {
    const current = toSeoulYearMonth(now);
    const start = firstDayOf({ month: 1, year: current.year });
    const end = firstDayOf(nextMonth(current));
    const rows = await this.prisma.$queryRaw<MonthRow[]>(conversionQuery(start, end));
    const duplicateByMonth = new Map(
      rows.map((row) => [Number(row.month), Number(row.duplicateRejected)]),
    );
    const months = fillMonths(rows, current.month).map((item) => ({
      ...item,
      duplicateRejected: duplicateByMonth.get(item.month) ?? 0,
    }));

    return {
      conversion: { months },
      month: current.month,
      year: current.year,
    };
  }
}
