import { Injectable } from '@nestjs/common';
import {
  type DashboardMonth,
  fillMonths,
  nextMonth,
  seoulMonthStart,
  toSeoulYearMonth,
} from '../../common/dashboard-months';
import { type GoodplaceInflowSource, Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';

export type GoodplaceDashboard = {
  /** 한국 시각 기준 오늘의 해 */
  year: number;
  /** 한국 시각 기준 오늘의 달 (1 ~ 12) */
  month: number;
  /**
   * 미팅 대비 계약 성사: 달마다 미팅 수(total)와 그중 계약완료 계약이 있는 미팅 수(converted).
   * 1월부터 이번 달까지 순서대로 모두 들어 있다.
   */
  closing: { months: DashboardMonth[] };
  /** 유입 경로별 전체 미팅 수 (기간 제한 없음) */
  inflow: { naverLand: number; instagram: number; other: number };
};

type MonthRow = { month: number; total: number; converted: number };
type InflowRow = { source: string; count: number };

/**
 * 올해 1월 1일 0시(한국 시각)부터 다음 달 1일 0시 전까지 미팅을 미팅 일시(meetAt)의 한국 시각 달별로 센다.
 * 계약완료(completed) 계약이 하나라도 있는 미팅만 성사다. 계약중·계약취소만 있는 미팅은 성사가 아니다.
 */
export function closingQuery(start: Date, end: Date): Prisma.Sql {
  return Prisma.sql`
    SELECT
      EXTRACT(MONTH FROM m."meetAt" AT TIME ZONE 'Asia/Seoul')::int AS "month",
      COUNT(*)::int AS "total",
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1 FROM "goodplace"."contracts" c
          WHERE c."meetingId" = m."id" AND c."status" = 'completed'
        )
      )::int AS "converted"
    FROM "goodplace"."meetings" m
    WHERE m."meetAt" >= ${start}
      AND m."meetAt" < ${end}
    GROUP BY 1
    ORDER BY 1
  `;
}

/** 전체 미팅을 유입 경로별로 센다. 기간 제한 없음, 미팅 상태와 상관없다. */
export function inflowQuery(): Prisma.Sql {
  return Prisma.sql`
    SELECT m."inflowSource"::text AS "source", COUNT(*)::int AS "count"
    FROM "goodplace"."meetings" m
    GROUP BY 1
  `;
}

const INFLOW_KEYS: Record<GoodplaceInflowSource, keyof GoodplaceDashboard['inflow']> = {
  instagram: 'instagram',
  // biome-ignore lint/style/useNamingConvention: DB enum 값 그대로 쓴다.
  naver_land: 'naverLand',
  other: 'other',
};

@Injectable()
export class GoodplaceDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(now: Date = new Date()): Promise<GoodplaceDashboard> {
    const current = toSeoulYearMonth(now);
    const start = seoulMonthStart({ month: 1, year: current.year });
    const end = seoulMonthStart(nextMonth(current));

    const [rows, inflowRows] = await this.prisma.$transaction([
      this.prisma.$queryRaw<MonthRow[]>(closingQuery(start, end)),
      this.prisma.$queryRaw<InflowRow[]>(inflowQuery()),
    ]);

    const inflow: GoodplaceDashboard['inflow'] = { instagram: 0, naverLand: 0, other: 0 };

    for (const row of inflowRows) {
      // 모르는 값(새 유입 경로가 생겼는데 여기 없을 때)은 세지 않는다.
      const key = INFLOW_KEYS[row.source as GoodplaceInflowSource] as
        | keyof GoodplaceDashboard['inflow']
        | undefined;

      if (key) {
        inflow[key] += Number(row.count);
      }
    }

    return {
      closing: { months: fillMonths(rows, current.month) },
      inflow,
      month: current.month,
      year: current.year,
    };
  }
}
