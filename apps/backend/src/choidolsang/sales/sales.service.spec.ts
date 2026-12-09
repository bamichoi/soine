import type { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangSalesService } from './sales.service';

const CONCEPT_A = { deletedAt: null, id: 'concept-a', name: '한복 클래식' };
const CONCEPT_B = {
  deletedAt: new Date('2026-11-20T00:00:00.000Z'),
  id: 'concept-b',
  name: '모던 화이트',
};

/** 지출 합계 집계 셋(업무 완료·앞 기간 업무 완료·예정). 지출이 없을 때 */
const NO_EXPENSES = [
  { _sum: { amount: null } },
  { _sum: { amount: null } },
  { _sum: { amount: null } },
];

function createService(results: unknown[]) {
  const reservation = {
    aggregate: jest.fn((args: unknown) => args),
    count: jest.fn((args: unknown) => args),
    findMany: jest.fn((args: unknown) => args),
  };
  const expense = { aggregate: jest.fn((args: unknown) => args) };
  const prisma = {
    $transaction: jest.fn(() => Promise.resolve(results)),
    choidolsangReservation: reservation,
    choidolsangReservationExpense: expense,
  };

  return {
    expense,
    reservation,
    service: new ChoidolsangSalesService(prisma as unknown as PrismaService),
  };
}

describe('ChoidolsangSalesService summary', () => {
  it('sums completed reservations by completion time, with trend, concepts and change', async () => {
    const { reservation, service } = createService([
      { _count: 3, _sum: { totalAmount: 800000 } },
      { _count: 0, _sum: { cancelRevenue: null } },
      { _sum: { totalAmount: 400000 } },
      { _sum: { cancelRevenue: null } },
      { _count: 2, _sum: { totalAmount: 600000 } },
      [
        { completedAt: new Date('2026-11-15T03:00:00.000Z'), expenses: [], totalAmount: 250000 },
        { completedAt: new Date('2026-11-22T03:00:00.000Z'), expenses: [], totalAmount: 550000 },
        { completedAt: new Date('2026-10-05T03:00:00.000Z'), expenses: [], totalAmount: 400000 },
      ],
      [],
      [
        { concept: CONCEPT_A, expenses: [], totalAmount: 250000 },
        { concept: CONCEPT_B, expenses: [], totalAmount: 280000 },
        { concept: CONCEPT_B, expenses: [], totalAmount: 270000 },
      ],
      ...NO_EXPENSES,
    ]);

    const summary = await service.summary({ month: '2026-11' });

    expect(reservation.aggregate).toHaveBeenCalledWith({
      _count: true,
      _sum: { totalAmount: true },
      where: {
        completedAt: {
          gte: new Date('2026-10-31T15:00:00.000Z'),
          lt: new Date('2026-11-30T15:00:00.000Z'),
        },
        status: 'completed',
      },
    });
    expect(summary).toMatchObject({
      averageAmount: 266667,
      changeRate: 100,
      count: 3,
      expected: { count: 2, totalAmount: 600000 },
      period: { key: '2026-11', kind: 'month' },
      previousTotalAmount: 400000,
      totalAmount: 800000,
    });
    expect(summary.trend).toHaveLength(12);
    expect(summary.trend.at(-1)).toEqual({ count: 2, month: '2026-11', totalAmount: 800000 });
    expect(summary.trend.at(-2)).toEqual({ count: 1, month: '2026-10', totalAmount: 400000 });
    expect(summary.byConcept).toEqual([
      {
        conceptId: 'concept-b',
        count: 2,
        isDeleted: true,
        name: '모던 화이트',
        share: 68.8,
        totalAmount: 550000,
      },
      {
        conceptId: 'concept-a',
        count: 1,
        isDeleted: false,
        name: '한복 클래식',
        share: 31.3,
        totalAmount: 250000,
      },
    ]);
  });

  it('returns zeros and no change rate when there are no sales', async () => {
    const { service } = createService([
      { _count: 0, _sum: { totalAmount: null } },
      { _count: 0, _sum: { cancelRevenue: null } },
      { _sum: { totalAmount: null } },
      { _sum: { cancelRevenue: null } },
      { _count: 0, _sum: { totalAmount: null } },
      [],
      [],
      [],
      ...NO_EXPENSES,
    ]);

    await expect(service.summary({ year: 2026 })).resolves.toMatchObject({
      averageAmount: 0,
      byConcept: [],
      changeRate: null,
      count: 0,
      period: { key: '2026', kind: 'year' },
      totalAmount: 0,
    });
  });
});

describe('ChoidolsangSalesService cancel revenue', () => {
  it('adds kept deposits of cancelled reservations by cancellation time', async () => {
    const { reservation, service } = createService([
      { _count: 2, _sum: { totalAmount: 500000 } },
      { _count: 1, _sum: { cancelRevenue: 50000 } },
      { _sum: { totalAmount: 200000 } },
      { _sum: { cancelRevenue: 50000 } },
      { _count: 0, _sum: { totalAmount: null } },
      [
        { completedAt: new Date('2026-11-15T03:00:00.000Z'), expenses: [], totalAmount: 250000 },
        { completedAt: new Date('2026-11-22T03:00:00.000Z'), expenses: [], totalAmount: 250000 },
      ],
      [
        // 11/30 23:30 한국 시간 = 11월
        { cancelRevenue: 50000, cancelledAt: new Date('2026-11-30T14:30:00.000Z') },
        // 11/1 00:10 한국 시간이지만 UTC로는 10월
        { cancelRevenue: 30000, cancelledAt: new Date('2026-10-31T15:10:00.000Z') },
      ],
      [
        { concept: CONCEPT_A, expenses: [], totalAmount: 250000 },
        { concept: CONCEPT_A, expenses: [], totalAmount: 250000 },
      ],
      ...NO_EXPENSES,
    ]);

    const summary = await service.summary({ month: '2026-11' });

    expect(reservation.aggregate).toHaveBeenCalledWith({
      _count: true,
      _sum: { cancelRevenue: true },
      where: {
        cancelRevenue: { gt: 0 },
        cancelledAt: {
          gte: new Date('2026-10-31T15:00:00.000Z'),
          lt: new Date('2026-11-30T15:00:00.000Z'),
        },
        status: 'cancelled',
      },
    });
    expect(summary).toMatchObject({
      // 건당 평균은 업무 완료 건만 센다.
      averageAmount: 250000,
      cancelRevenue: { count: 1, totalAmount: 50000 },
      // (550,000 - 250,000) / 250,000
      changeRate: 120,
      completed: { count: 2, totalAmount: 500000 },
      count: 2,
      previousTotalAmount: 250000,
      totalAmount: 550000,
    });
    expect(summary.trend.at(-1)).toEqual({ count: 4, month: '2026-11', totalAmount: 580000 });
    // 컨셉별 매출은 업무 완료만, 비중도 업무 완료 합계 기준
    expect(summary.byConcept).toEqual([
      expect.objectContaining({ count: 2, share: 100, totalAmount: 500000 }),
    ]);
  });
});

describe('ChoidolsangSalesService income (ADR-0029)', () => {
  // T7: 완료 A(330,000, 떡값 30,000) + B(200,000) + 취소 C(취소 수익 50,000)
  const COMPLETED_AT = new Date('2026-11-15T03:00:00.000Z');
  const RESULTS = [
    { _count: 2, _sum: { totalAmount: 530000 } },
    { _count: 1, _sum: { cancelRevenue: 50000 } },
    { _sum: { totalAmount: 330000 } },
    { _sum: { cancelRevenue: null } },
    { _count: 1, _sum: { totalAmount: 330000 } },
    [
      { completedAt: COMPLETED_AT, expenses: [{ amount: 30000 }], totalAmount: 330000 },
      { completedAt: COMPLETED_AT, expenses: [], totalAmount: 200000 },
    ],
    [{ cancelRevenue: 50000, cancelledAt: COMPLETED_AT }],
    [
      { concept: CONCEPT_A, expenses: [{ amount: 10000 }, { amount: 20000 }], totalAmount: 330000 },
      { concept: CONCEPT_B, expenses: [], totalAmount: 200000 },
    ],
    // 업무 완료 지출, 앞 기간 업무 완료 지출, 예정 지출
    { _sum: { amount: 30000 } },
    { _sum: { amount: 30000 } },
    { _sum: { amount: 30000 } },
  ];

  it('counts completed sales as income (total minus expenses), cancel revenue as it is', async () => {
    const { expense, service } = createService(RESULTS);

    const summary = await service.summary({ month: '2026-11' });

    expect(expense.aggregate).toHaveBeenCalledWith({
      _sum: { amount: true },
      where: {
        reservation: {
          completedAt: {
            gte: new Date('2026-10-31T15:00:00.000Z'),
            lt: new Date('2026-11-30T15:00:00.000Z'),
          },
          status: 'completed',
        },
      },
    });
    expect(summary).toMatchObject({
      averageAmount: 250000,
      cancelRevenue: { count: 1, totalAmount: 50000 },
      completed: { count: 2, totalAmount: 500000 },
      expected: { count: 1, totalAmount: 300000 },
      previousTotalAmount: 300000,
      totalAmount: 550000,
    });
    expect(summary.trend.at(-1)).toEqual({ count: 3, month: '2026-11', totalAmount: 550000 });
    // 비중 분모는 업무 완료 수입 합계(500,000)
    expect(summary.byConcept).toEqual([
      expect.objectContaining({ conceptId: 'concept-a', share: 60, totalAmount: 300000 }),
      expect.objectContaining({ conceptId: 'concept-b', share: 40, totalAmount: 200000 }),
    ]);
  });

  it('lists a completed sale with its income', async () => {
    const { service } = createService([
      [
        {
          ...ROW,
          code: 'RICECAKE',
          completedAt: COMPLETED_AT,
          expenses: [{ amount: 30000 }],
          totalAmount: 330000,
        },
      ],
      [],
    ]);

    const result = await service.items({ month: '2026-11', page: 1 });

    expect(result.items[0]).toMatchObject({ amount: 300000, status: 'completed' });
  });
});

const ROW = {
  cancelRevenue: null,
  cancelledAt: null,
  completedAt: null,
  concept: { name: '한복 클래식' },
  createdAt: new Date('2026-11-01T00:00:00.000Z'),
  customerName: '박민지',
  eventAt: new Date('2026-11-15T02:00:00.000Z'),
  expenses: [],
  totalAmount: 250000,
};

describe('ChoidolsangSalesService items', () => {
  it('lists completed sales and cancel revenue of the period, newest first', async () => {
    const { reservation, service } = createService([
      [
        { ...ROW, code: 'PWB9QT10', completedAt: new Date('2026-11-15T03:00:00.000Z') },
        { ...ROW, code: 'OLDER001', completedAt: new Date('2026-11-02T03:00:00.000Z') },
      ],
      [
        {
          ...ROW,
          cancelRevenue: 50000,
          cancelledAt: new Date('2026-11-20T03:00:00.000Z'),
          code: 'CANCEL01',
        },
      ],
    ]);

    const result = await service.items({ month: '2026-11', page: 1 });

    expect(reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ cancelRevenue: { gt: 0 }, status: 'cancelled' }),
      }),
    );
    expect(result.items.map((item) => item.code)).toEqual(['CANCEL01', 'PWB9QT10', 'OLDER001']);
    expect(result.items[0]).toEqual({
      amount: 50000,
      code: 'CANCEL01',
      conceptName: '한복 클래식',
      customerName: '박민지',
      eventAt: '2026-11-15T02:00:00.000Z',
      recordedAt: '2026-11-20T03:00:00.000Z',
      status: 'cancelled',
    });
    expect(result.items[1]).toMatchObject({
      amount: 250000,
      recordedAt: '2026-11-15T03:00:00.000Z',
      status: 'completed',
    });
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 3, totalPages: 1 });
  });

  it('uses the requested page and size', async () => {
    const rows = Array.from({ length: 45 }, (_, index) => ({
      ...ROW,
      code: `CODE${String(index).padStart(4, '0')}`,
      completedAt: new Date(Date.UTC(2026, 10, 1, 0, index)),
    }));
    const { service } = createService([rows, []]);

    const result = await service.items({ month: '2026-11', page: 2, size: 10 });

    expect(result.items).toHaveLength(10);
    // 최근 순이므로 2페이지 첫 줄은 열한 번째로 늦은 행이다.
    expect(result.items[0].code).toBe('CODE0034');
    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 45, totalPages: 5 });
  });
});
