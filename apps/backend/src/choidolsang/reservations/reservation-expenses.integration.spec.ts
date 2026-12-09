// 예약 지출 실제 DB 통합 시험 (ADR-0029). 가짜 Prisma로는 확인되지 않는 것을 본다:
// 지출 줄이 예약과 한 트랜잭션에서 생기고 고쳐지는지(줄 id 유지·순서·CHECK·CASCADE),
// 업무 완료 예약을 고쳐도 상태·완료 일시가 그대로인지, 매출이 수입(최종 결제 금액 − 지출)으로 잡히는지.
//
// CHOIDOLSANG_INTEGRATION_DATABASE_URL(없으면 CI가 넣는 DANDELION_INTEGRATION_DATABASE_URL)이 있을 때만 돈다.
// 마이그레이션을 적용한 버리는 DB를 가리켜야 한다. 매출은 먼 달(2032년 3월)로 세어 다른 행과 섞이지 않게 하고,
// 시험이 만든 행은 끝나면 지운다.
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangSalesService } from '../sales/sales.service';
import { ChoidolsangReservationsService } from './reservations.service';

const DATABASE_URL =
  process.env.CHOIDOLSANG_INTEGRATION_DATABASE_URL ??
  process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

const SALES_MONTH = '2032-03';
const COMPLETED_AT = new Date('2032-03-15T03:00:00.000Z');

describeWithDatabase('choidolsang reservation expenses with a real database (ADR-0029)', () => {
  let prisma: PrismaService;
  let reservations: ChoidolsangReservationsService;
  let sales: ChoidolsangSalesService;
  let previousDatabaseUrl: string | undefined;
  let conceptId: string;
  const tag = randomUUID().slice(0, 8);

  function fields(overrides: Record<string, unknown> = {}) {
    return {
      assignees: ['choi_gilwoo' as const],
      babyGender: 'girl' as const,
      babyName: '지출시험',
      conceptId,
      confirmedOn: '2032-02-10',
      customerName: `지출시험 ${tag}`,
      customerPhone: '01000000000',
      eventAt: '2032-03-05T11:00:00+09:00',
      eventLocation: '서울 지출시험',
      guestCount: 10,
      hasSnap: false,
      totalAmount: 330000,
      ...overrides,
    };
  }

  const riceCake = (amount: number, id?: string) => ({
    amount,
    category: 'rice_cake' as const,
    ...(id ? { id } : {}),
  });

  beforeAll(async () => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    prisma = new PrismaService();
    reservations = new ChoidolsangReservationsService(prisma);
    sales = new ChoidolsangSalesService(prisma);

    const concept = await prisma.choidolsangConcept.create({
      data: { name: `지출시험 컨셉 ${tag}`, price: 300000 },
    });
    conceptId = concept.id;
  });

  afterAll(async () => {
    if (prisma) {
      const made = await prisma.choidolsangReservation.findMany({
        select: { inquiryId: true },
        where: { customerName: { contains: tag } },
      });
      const ids = made.map((reservation) => reservation.inquiryId);
      // 지출 줄은 예약을 지우면 함께 지워진다(CASCADE).
      await prisma.choidolsangReservation.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiryRecord.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiry.deleteMany({ where: { id: { in: ids } } });
      await prisma.choidolsangConcept.deleteMany({ where: { id: conceptId } });
      await prisma.$disconnect();
    }

    process.env.DATABASE_URL = previousDatabaseUrl;
  });

  it('saves the expense lines with the reservation and keeps their ids when editing', async () => {
    const created = await reservations.createDirect({
      ...fields(),
      expenses: [riceCake(30000), riceCake(0)],
    });
    const [lineA, lineB] = created.expenses;

    expect(created).toMatchObject({
      expenseAmount: 30000,
      expenses: [riceCake(30000), riceCake(0)],
      incomeAmount: 300000,
      isEditable: true,
    });

    const updated = await reservations.update(created.code, {
      ...fields({ totalAmount: 360000 }),
      expenses: [riceCake(50000, lineA?.id), riceCake(10000)],
    });

    expect(updated.expenses).toEqual([
      { amount: 50000, category: 'rice_cake', id: lineA?.id },
      { amount: 10000, category: 'rice_cake', id: expect.any(String) },
    ]);
    expect(updated.expenses.map((line) => line.id)).not.toContain(lineB?.id);
    expect(updated).toMatchObject({ expenseAmount: 60000, incomeAmount: 300000 });

    const positions = await prisma.choidolsangReservationExpense.findMany({
      orderBy: { position: 'asc' },
      select: { position: true },
      where: { reservationId: created.id },
    });
    expect(positions.map((row) => row.position)).toEqual([0, 2]);
  });

  it('changes the reservation updatedAt when only the expenses change', async () => {
    const created = await reservations.createDirect(fields());
    const updated = await reservations.update(created.code, {
      ...fields(),
      expenses: [riceCake(30000)],
    });

    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(
      new Date(created.updatedAt).getTime(),
    );
  });

  it('refuses a total below the stored expenses and changes nothing', async () => {
    const created = await reservations.createDirect({ ...fields(), expenses: [riceCake(30000)] });

    await expect(
      reservations.update(created.code, { ...fields({ depositAmount: 0, totalAmount: 20000 }) }),
    ).rejects.toThrow('expenses must not exceed totalAmount');
    await expect(reservations.findByCode(created.code)).resolves.toMatchObject({
      expenseAmount: 30000,
      totalAmount: 330000,
      updatedAt: created.updatedAt,
    });
  });

  it('keeps neither the inquiry nor the reservation when the reservation with expenses fails', async () => {
    const nickname = `지출실패 ${tag}`;

    // 예약자 성함이 열 길이(100자)를 넘어 예약 INSERT가 실패한다. 문의도 함께 되돌아가야 한다.
    await expect(
      reservations.createDirect({
        ...fields({ customerName: `${tag}${'가'.repeat(120)}` }),
        expenses: [riceCake(30000)],
        kakaoNickname: nickname,
      }),
    ).rejects.toThrow();
    expect(await prisma.choidolsangInquiry.count({ where: { kakaoNickname: nickname } })).toBe(0);
  });

  it('refuses a negative amount in the database', async () => {
    const created = await reservations.createDirect(fields());

    await expect(
      prisma.choidolsangReservationExpense.create({
        data: { amount: -1, category: 'rice_cake', position: 0, reservationId: created.id },
      }),
    ).rejects.toThrow();
  });

  it('edits a completed reservation without touching its status, and counts income as sales', async () => {
    const before = await sales.summary({ month: SALES_MONTH });
    const created = await reservations.createDirect(fields());
    await reservations.complete(created.code);
    // 매출 달을 먼 달로 옮긴다(다른 행과 섞이지 않게).
    await prisma.choidolsangReservation.update({
      data: { completedAt: COMPLETED_AT },
      where: { id: created.id },
    });
    const completedBefore = await sales.summary({ month: SALES_MONTH });

    // 소급: 완료 예약에 떡값을 넣는다. 최종 결제 금액은 그대로다.
    const edited = await reservations.update(created.code, {
      ...fields(),
      expenses: [riceCake(30000)],
    });
    const after = await sales.summary({ month: SALES_MONTH });

    expect(edited).toMatchObject({
      completedAt: COMPLETED_AT.toISOString(),
      incomeAmount: 300000,
      status: 'completed',
      totalAmount: 330000,
    });
    expect(completedBefore.completed.totalAmount - before.completed.totalAmount).toBe(330000);
    expect(after.completed.totalAmount - before.completed.totalAmount).toBe(300000);

    const items = await sales.items({ month: SALES_MONTH, size: 100 });
    expect(items.items.find((item) => item.code === created.code)?.amount).toBe(300000);
  });

  it('counts expected sales as income', async () => {
    const before = await sales.summary({ month: SALES_MONTH });

    await reservations.createDirect({ ...fields(), expenses: [riceCake(30000)] });
    const after = await sales.summary({ month: SALES_MONTH });

    expect(after.expected.totalAmount - before.expected.totalAmount).toBe(300000);
  });
});
