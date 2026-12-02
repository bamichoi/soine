import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangDashboardService, conversionQuery } from './dashboard.service';

type Row = { month: number; total: number; converted: number; duplicateRejected: number };

function setup(rows: Row[] = []) {
  const prisma = { $queryRaw: jest.fn((_query: Prisma.Sql) => Promise.resolve(rows)) };
  const service = new ChoidolsangDashboardService(prisma as unknown as PrismaService);

  return { prisma, service };
}

/** 서울 시각 (UTC+9) */
function seoul(dateTime: string): Date {
  return new Date(`${dateTime}+09:00`);
}

function normalize(sql: string): string {
  return sql.replace(/\s+/g, ' ');
}

describe('ChoidolsangDashboardService', () => {
  it('fills January to the current month and keeps DB counts', async () => {
    const { service } = setup([
      { converted: 3, month: 2, duplicateRejected: 2, total: 10 },
      { converted: 0, month: 4, duplicateRejected: 1, total: 5 },
    ]);

    const result = await service.get(seoul('2026-04-15T10:00:00'));

    expect(result).toEqual({
      conversion: {
        months: [
          { converted: 0, month: 1, duplicateRejected: 0, total: 0 },
          { converted: 3, month: 2, duplicateRejected: 2, total: 10 },
          { converted: 0, month: 3, duplicateRejected: 0, total: 0 },
          { converted: 0, month: 4, duplicateRejected: 1, total: 5 },
        ],
      },
      month: 4,
      year: 2026,
    });
  });

  it('uses the Korean date for the current month at the month boundary', async () => {
    const { prisma, service } = setup();

    // UTC로는 11월 30일 15:30이지만 한국은 12월 1일 0:30이다.
    const result = await service.get(new Date('2026-11-30T15:30:00Z'));

    expect(result.year).toBe(2026);
    expect(result.month).toBe(12);
    expect(result.conversion.months).toHaveLength(12);
    expect(prisma.$queryRaw.mock.calls[0][0].values).toEqual(['2026-01-01', '2027-01-01']);
  });

  it('is still the last month of the year one minute before Korean midnight', async () => {
    const { prisma, service } = setup();

    const result = await service.get(seoul('2026-11-30T23:59:00'));

    expect(result.month).toBe(11);
    // 11월까지만 센다: 12월 1일(한국 날짜)부터의 문의는 넣지 않는다.
    expect(prisma.$queryRaw.mock.calls[0][0].values).toEqual(['2026-01-01', '2026-12-01']);
  });

  it('starts a new year on Korean New Year', async () => {
    const { prisma, service } = setup();

    const result = await service.get(new Date('2026-12-31T15:00:00Z'));

    expect(result).toEqual({
      conversion: { months: [{ converted: 0, month: 1, duplicateRejected: 0, total: 0 }] },
      month: 1,
      year: 2027,
    });
    expect(prisma.$queryRaw.mock.calls[0][0].values).toEqual(['2027-01-01', '2027-02-01']);
  });

  it('ignores rows outside January to the current month', async () => {
    const { service } = setup([
      { converted: 1, month: 3, duplicateRejected: 1, total: 2 },
      { converted: 9, month: 5, duplicateRejected: 9, total: 9 },
    ]);

    const result = await service.get(seoul('2026-03-01T00:00:00'));

    expect(result.conversion.months).toEqual([
      { converted: 0, month: 1, duplicateRejected: 0, total: 0 },
      { converted: 0, month: 2, duplicateRejected: 0, total: 0 },
      { converted: 1, month: 3, duplicateRejected: 1, total: 2 },
    ]);
  });
});

describe('conversionQuery', () => {
  const sql = normalize(conversionQuery('2026-01-01', '2027-01-01').text);

  it('groups inquiries by the month of the inquiry date', () => {
    expect(sql).toContain('EXTRACT(MONTH FROM i."inquiredOn")');
    expect(sql).toContain('i."inquiredOn" >= $1::date AND i."inquiredOn" < $2::date');
    expect(sql).toContain('GROUP BY 1');
  });

  it('leaves out hidden (deleted) inquiries', () => {
    expect(sql).toContain('i."deletedAt" IS NULL');
  });

  it('counts any reservation, including cancelled ones, as converted', () => {
    expect(sql).toContain('LEFT JOIN "choidolsang"."reservations" r ON r."inquiryId" = i."id"');
    expect(sql).toContain('COUNT(r."id")');
    // 예약 상태로 거르지 않는다(취소환불도 전환).
    expect(sql).not.toContain('r."status"');
  });

  it('counts only rejections whose category is schedule_conflict', () => {
    expect(sql).toContain(
      'COUNT(*) FILTER ( WHERE i."status" = \'rejected\' AND i."rejectionCategory" = \'schedule_conflict\' )::int AS "duplicateRejected"',
    );
    // 자세한 사유 글은 보지 않는다.
    expect(sql).not.toContain('rejectionReason');
  });

  it('counts rejections in the same query that leaves out deleted inquiries', () => {
    // 거절 집계도 같은 WHERE(숨김 삭제 제외, 문의 날짜 범위)를 탄다.
    const where = sql.slice(sql.indexOf('WHERE i."deletedAt" IS NULL'));
    expect(sql.indexOf('AS "duplicateRejected"')).toBeLessThan(
      sql.indexOf('FROM "choidolsang"."inquiries" i'),
    );
    expect(where).toContain('i."inquiredOn" >= $1::date');
    expect(sql.match(/SELECT/g)).toHaveLength(1);
  });

  it('passes the dates as bind values', () => {
    expect(conversionQuery('2026-01-01', '2026-06-01')).toBeInstanceOf(Prisma.Sql);
    expect(conversionQuery('2026-01-01', '2026-06-01').values).toEqual([
      '2026-01-01',
      '2026-06-01',
    ]);
  });
});
