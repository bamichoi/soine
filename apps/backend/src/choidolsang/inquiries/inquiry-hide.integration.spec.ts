// 초이돌상 문의 숨김 삭제 실제 DB 통합 시험 (ADR-0030). 가짜 Prisma로는 확인되지 않는 것을 본다:
// 조건부 갱신으로 처음 숨긴 시각이 남는지, 목록·검색에서만 빠지고 상세·대시보드·이어진 예약은 그대로인지.
//
// CHOIDOLSANG_INTEGRATION_DATABASE_URL(없으면 CI가 넣는 DANDELION_INTEGRATION_DATABASE_URL)이 있을 때만 돈다.
// 마이그레이션을 적용한 버리는 DB를 가리켜야 한다. 대시보드는 먼 해(2032년)로 세어 다른 행과 섞이지 않게 하고,
// 시험이 만든 행은 끝나면 지운다.
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangDashboardService } from '../dashboard/dashboard.service';
import { ChoidolsangReservationsService } from '../reservations/reservations.service';
import { ChoidolsangInquiriesService } from './inquiries.service';

const DATABASE_URL =
  process.env.CHOIDOLSANG_INTEGRATION_DATABASE_URL ??
  process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

/** 대시보드를 셀 '오늘'(한국 시각 2032년 6월 20일 정오) */
const NOW = new Date('2032-06-20T03:00:00.000Z');

describeWithDatabase('choidolsang inquiry hide with a real database (ADR-0030)', () => {
  let prisma: PrismaService;
  let reservations: ChoidolsangReservationsService;
  let inquiries: ChoidolsangInquiriesService;
  let dashboard: ChoidolsangDashboardService;
  let previousDatabaseUrl: string | undefined;
  let conceptId: string;
  const tag = randomUUID().slice(0, 8);

  function fields(overrides: Record<string, unknown> = {}) {
    return {
      assignees: ['choi_gilwoo' as const],
      babyGender: 'girl' as const,
      babyName: '숨김시험',
      conceptId,
      confirmedOn: '2032-06-10',
      customerName: `숨김시험 ${tag}`,
      customerPhone: '01000000000',
      eventAt: '2032-07-05T11:00:00+09:00',
      eventLocation: '서울 숨김시험',
      guestCount: 10,
      hasSnap: false,
      totalAmount: 300000,
      ...overrides,
    };
  }

  function june() {
    return dashboard.get(NOW).then((result) => result.conversion.months[5]);
  }

  function listCodes(q: string) {
    return inquiries
      .list({ field: 'all', q, size: 100 })
      .then((result) => ({ codes: result.items.map((item) => item.code), result }));
  }

  beforeAll(async () => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    prisma = new PrismaService();
    reservations = new ChoidolsangReservationsService(prisma);
    inquiries = new ChoidolsangInquiriesService(prisma);
    dashboard = new ChoidolsangDashboardService(prisma);

    const concept = await prisma.choidolsangConcept.create({
      data: { name: `숨김시험 컨셉 ${tag}`, price: 300000 },
    });
    conceptId = concept.id;
  });

  afterAll(async () => {
    if (prisma) {
      const made = await prisma.choidolsangInquiry.findMany({
        select: { id: true },
        where: {
          // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
          OR: [
            { kakaoNickname: { contains: tag } },
            { reservation: { customerName: { contains: tag } } },
          ],
        },
      });
      const ids = made.map((inquiry) => inquiry.id);
      await prisma.choidolsangReservation.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiryRecord.deleteMany({ where: { inquiryId: { in: ids } } });
      await prisma.choidolsangInquiry.deleteMany({ where: { id: { in: ids } } });
      await prisma.choidolsangConcept.deleteMany({ where: { id: conceptId } });
      await prisma.$disconnect();
    }

    process.env.DATABASE_URL = previousDatabaseUrl;
  });

  it('hides a pending inquiry only from the list and search, keeping the first hidden time', async () => {
    const created = await inquiries.create({
      content: `숨김 대상 ${tag}`,
      inquiredOn: '2032-06-11',
      kakaoNickname: `대기 ${tag}`,
    });
    const before = await listCodes(tag);
    expect(before.codes).toContain(created.code);

    await inquiries.remove(created.code.toLowerCase());
    const first = await prisma.choidolsangInquiry.findUniqueOrThrow({
      where: { code: created.code },
    });
    // 두 번째 삭제도 성공하고 처음 시각을 바꾸지 않는다.
    await inquiries.remove(created.code);
    const second = await prisma.choidolsangInquiry.findUniqueOrThrow({
      where: { code: created.code },
    });

    expect(first.deletedAt).not.toBeNull();
    expect(second.deletedAt).toEqual(first.deletedAt);
    expect(second.status).toBe('pending');
    expect(await prisma.choidolsangInquiryRecord.count({ where: { inquiryId: first.id } })).toBe(1);

    const after = await listCodes(tag);
    expect(after.codes).not.toContain(created.code);
    expect(after.result.pagination.total).toBe(before.result.pagination.total - 1);

    // 상세는 열리고 deletedAt이 실린다. 쓰기는 404.
    await expect(inquiries.findByCode(created.code)).resolves.toMatchObject({
      deletedAt: first.deletedAt?.toISOString(),
      status: 'pending',
    });
    await expect(inquiries.update(created.code, { kakaoNickname: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(inquiries.reject(created.code, { category: 'price' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      reservations.create({ ...fields(), inquiryCode: created.code }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 404 for an unknown code', async () => {
    await expect(inquiries.remove('ZZZZZZZZ')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the dashboard counts and the linked reservation working after hiding', async () => {
    const reservation = await reservations.createDirect({
      ...fields(),
      inquiryContent: '처음 연락 내용',
    });
    const rejected = await inquiries.create({
      inquiredOn: '2032-06-12',
      kakaoNickname: `거절 ${tag}`,
      rejectionCategory: 'schedule_conflict',
      status: 'rejected',
    });
    const start = await june();

    await inquiries.remove(reservation.code);
    await inquiries.remove(rejected.code);

    expect(await june()).toEqual(start);

    // 이어진 예약: 상세의 '문의 내용', 수정('문의 내용' 포함), 취소환불이 그대로 된다.
    await expect(reservations.findByCode(reservation.code)).resolves.toMatchObject({
      inquiryContent: '처음 연락 내용',
    });
    await expect(
      reservations.update(reservation.code, { ...fields(), inquiryContent: '고친 내용' }),
    ).resolves.toMatchObject({ inquiryContent: '고친 내용' });
    await expect(reservations.cancel(reservation.code, { refundAmount: 0 })).resolves.toMatchObject(
      { status: 'cancelled' },
    );
    await expect(inquiries.findByCode(reservation.code)).resolves.toMatchObject({
      status: 'cancelled',
    });
  });
});
