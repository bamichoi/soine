import type { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { closingQuery, GoodplaceDashboardService, inflowQuery } from './dashboard.service';

type MonthRow = { month: number; total: number; converted: number };
type InflowRow = { source: string | null; count: number };

function setup(monthRows: MonthRow[] = [], inflowRows: InflowRow[] = []) {
  const prisma = {
    $queryRaw: jest.fn((query: Prisma.Sql) =>
      Promise.resolve(query.sql.includes('"inflowSource"') ? inflowRows : monthRows),
    ),
    $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
  };
  const service = new GoodplaceDashboardService(prisma as unknown as PrismaService);

  return { prisma, service };
}

/** 서울 시각 (UTC+9) */
function seoul(dateTime: string): Date {
  return new Date(`${dateTime}+09:00`);
}

function normalize(sql: string): string {
  return sql.replace(/\s+/g, ' ');
}

function closingCall(prisma: ReturnType<typeof setup>['prisma']): Prisma.Sql {
  const call = prisma.$queryRaw.mock.calls.find(([query]) => query.sql.includes('"meetAt"'));
  return (call as [Prisma.Sql])[0];
}

describe('GoodplaceDashboardService', () => {
  it('fills January to the current month and counts inflow by source', async () => {
    const { prisma, service } = setup(
      [
        { converted: 2, month: 1, total: 4 },
        { converted: 0, month: 3, total: 6 },
      ],
      [
        { count: 62, source: 'naver_land' },
        { count: 36, source: 'instagram' },
        // 유입 경로를 아직 넣지 않은 미팅
        { count: 5, source: null },
      ],
    );

    const result = await service.get(seoul('2026-03-10T09:00:00'));

    expect(result).toEqual({
      closing: {
        months: [
          { converted: 2, month: 1, total: 4 },
          { converted: 0, month: 2, total: 0 },
          { converted: 0, month: 3, total: 6 },
        ],
      },
      // 미팅이 없는 경로는 0, 유입 경로가 없는 미팅은 unknown
      inflow: { instagram: 36, naverLand: 62, other: 0, unknown: 5 },
      month: 3,
      year: 2026,
    });
    // 두 집계를 한 번에 보낸다(달마다·미팅마다 따로 묻지 않는다).
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('uses Korean midnight for the month boundary', async () => {
    const { prisma, service } = setup();

    // UTC로는 11월 30일 15:00, 한국은 12월 1일 0:00이다.
    const result = await service.get(new Date('2026-11-30T15:00:00Z'));

    expect(result.month).toBe(12);
    expect(result.closing.months).toHaveLength(12);
    expect(closingCall(prisma).values).toEqual([
      new Date('2025-12-31T15:00:00Z'),
      new Date('2026-12-31T15:00:00Z'),
    ]);
  });

  it('stays in November one millisecond before Korean midnight', async () => {
    const { prisma, service } = setup();

    const result = await service.get(new Date('2026-11-30T14:59:59.999Z'));

    expect(result.month).toBe(11);
    expect(closingCall(prisma).values).toEqual([
      seoul('2026-01-01T00:00:00'),
      seoul('2026-12-01T00:00:00'),
    ]);
  });

  it('returns zero inflow when there are no meetings', async () => {
    const { service } = setup();

    const result = await service.get(seoul('2026-01-05T00:00:00'));

    expect(result.inflow).toEqual({ instagram: 0, naverLand: 0, other: 0, unknown: 0 });
    expect(result.closing.months).toEqual([{ converted: 0, month: 1, total: 0 }]);
  });
});

describe('closingQuery', () => {
  const sql = normalize(
    closingQuery(seoul('2026-01-01T00:00:00'), seoul('2027-01-01T00:00:00')).text,
  );

  // meetAt은 첫 미팅 일시(미팅 일정 중 가장 이른 시각)다(ADR-0026 결정 3).
  it('groups meetings by the Korean month of the first meeting time', () => {
    expect(sql).toContain(`EXTRACT(MONTH FROM m."meetAt" AT TIME ZONE 'Asia/Seoul')`);
    expect(sql).toContain('m."meetAt" >= $1 AND m."meetAt" < $2');
  });

  it('counts only meetings with a completed contract (contracting is not closed)', () => {
    expect(sql).toContain(`c."meetingId" = m."id" AND c."status" = 'completed'`);
    expect(sql).not.toContain('contracting');
  });
});

describe('inflowQuery', () => {
  it('counts every meeting by inflow source without a period', () => {
    const query = inflowQuery();
    const sql = normalize(query.text);

    expect(sql).toContain('m."inflowSource"::text AS "source"');
    expect(sql).not.toContain('WHERE');
    expect(query.values).toEqual([]);
  });
});
