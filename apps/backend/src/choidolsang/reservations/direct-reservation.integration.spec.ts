// 일정 바로 예약 실제 DB 통합 시험 (ADR-0028). 가짜 Prisma로는 확인되지 않는 것을 본다:
// 문의·예약이 한 트랜잭션에서 함께 생기고, 중간에 실패하면 둘 다 남지 않는지, 대시보드가 바로 예약·거절 고객을 그대로 세는지.
//
// CHOIDOLSANG_INTEGRATION_DATABASE_URL(없으면 CI가 넣는 DANDELION_INTEGRATION_DATABASE_URL)이 있을 때만 돈다.
// 마이그레이션을 적용한 버리는 DB를 가리켜야 한다. 대시보드는 먼 해(2031년)로 세어 다른 행과 섞이지 않게 하고,
// 시험이 만든 행은 끝나면 지운다.
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ChoidolsangDashboardService } from '../dashboard/dashboard.service';
import { ChoidolsangInquiriesService } from '../inquiries/inquiries.service';
import { ChoidolsangReservationsService } from './reservations.service';

const DATABASE_URL =
  process.env.CHOIDOLSANG_INTEGRATION_DATABASE_URL ??
  process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

/** 대시보드를 셀 '오늘'(한국 시각 2031년 6월 20일 정오) */
const NOW = new Date('2031-06-20T03:00:00.000Z');

describeWithDatabase('choidolsang direct reservation with a real database (ADR-0028)', () => {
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
      babyName: '통합시험',
      conceptId,
      confirmedOn: '2031-06-10',
      customerName: `통합시험 ${tag}`,
      customerPhone: '01000000000',
      eventAt: '2031-07-05T11:00:00+09:00',
      eventLocation: '서울 통합시험',
      guestCount: 10,
      hasSnap: false,
      totalAmount: 300000,
      ...overrides,
    };
  }

  function june() {
    return dashboard.get(NOW).then((result) => result.conversion.months[5]);
  }

  beforeAll(async () => {
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;
    prisma = new PrismaService();
    reservations = new ChoidolsangReservationsService(prisma);
    inquiries = new ChoidolsangInquiriesService(prisma);
    dashboard = new ChoidolsangDashboardService(prisma);

    const concept = await prisma.choidolsangConcept.create({
      data: { name: `통합시험 컨셉 ${tag}`, price: 300000 },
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

  it('creates a confirmed inquiry and its reservation together', async () => {
    const reservation = await reservations.createDirect({
      ...fields(),
      inquiryContent: '처음 연락 내용',
      kakaoNickname: `하늘맘 ${tag}`,
    });
    const inquiry = await inquiries.findByCode(reservation.code);

    expect(reservation.inquiryCode).toBe(reservation.code);
    expect(reservation.status).toBe('reserved');
    expect(inquiry).toMatchObject({
      desiredConcept: { id: conceptId },
      desiredReservationAt: '2031-07-05T02:00:00.000Z',
      inquiredOn: '2031-06-10',
      kakaoNickname: `하늘맘 ${tag}`,
      location: '서울 통합시험',
      rejectionCategory: null,
      rejectionReason: null,
      reservationCode: reservation.code,
      status: 'confirmed',
    });
    expect(inquiry.records).toEqual([
      expect.objectContaining({ content: '처음 연락 내용', recordedOn: '2031-06-10' }),
    ]);
  });

  it('leaves the nickname null and adds no record when they are not sent', async () => {
    const reservation = await reservations.createDirect(fields());
    const inquiry = await inquiries.findByCode(reservation.code);

    expect(inquiry.kakaoNickname).toBeNull();
    expect(inquiry.records).toEqual([]);
    expect(inquiry.content).toBe('');
  });

  it('keeps neither the inquiry nor the reservation when the reservation fails', async () => {
    // 다른 통합 시험 파일이 같은 DB에 동시에 문의를 만들 수 있어 전체 수가 아니라 이 시험의 닉네임으로 센다.
    const nickname = `실패 ${tag}`;

    // 예약자 성함이 열 길이(100자)를 넘어 예약 INSERT가 실패한다. 문의 INSERT도 함께 되돌아가야 한다.
    await expect(
      reservations.createDirect({
        ...fields({ customerName: `${tag}${'가'.repeat(120)}` }),
        kakaoNickname: nickname,
      }),
    ).rejects.toThrow();
    expect(await prisma.choidolsangInquiry.count({ where: { kakaoNickname: nickname } })).toBe(0);
  });

  it('counts direct reservations and schedule-registered customers in the dashboard', async () => {
    const start = await june();

    await reservations.createDirect(fields());
    await reservations.createDirect(fields());
    await inquiries.create({
      inquiredOn: '2031-06-11',
      kakaoNickname: `거절 ${tag}`,
      rejectionCategory: 'schedule_conflict',
      status: 'rejected',
    });
    await inquiries.create({
      inquiredOn: '2031-06-12',
      kakaoNickname: `대기 ${tag}`,
      status: 'pending',
    });

    const end = await june();

    expect({
      converted: end.converted - start.converted,
      duplicateRejected: end.duplicateRejected - start.duplicateRejected,
      total: end.total - start.total,
    }).toEqual({ converted: 2, duplicateRejected: 1, total: 4 });
  });
});
