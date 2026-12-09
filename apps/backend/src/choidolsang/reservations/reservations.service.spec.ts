import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import * as editPolicy from './edit-policy';
import {
  buildAssigneeWhere,
  buildReservationWhere,
  ChoidolsangReservationsService,
  planExpenseChanges,
} from './reservations.service';

const CONCEPT = {
  components: [],
  createdAt: new Date('2026-11-01T00:00:00.000Z'),
  deletedAt: null,
  id: '11111111-1111-4111-8111-111111111111',
  name: '한복 클래식',
  price: 250000,
  updatedAt: new Date('2026-11-01T00:00:00.000Z'),
};

const RESERVATION = {
  assignees: ['jo_yura'],
  babyGender: 'girl',
  babyName: '서윤',
  cancelRevenue: null,
  cancelledAt: null,
  code: 'R7K3FQ9A',
  completedAt: null,
  concept: CONCEPT,
  conceptId: CONCEPT.id,
  confirmedOn: new Date('2026-11-24T00:00:00.000Z'),
  createdAt: new Date('2026-11-24T01:00:00.000Z'),
  customerName: '김고객',
  customerPhone: '01012345678',
  depositAmount: 50000,
  eventAt: new Date('2026-12-05T02:00:00.000Z'),
  eventLocation: '서울 강남구',
  expenses: [],
  extraComponents: ['풍선'],
  guestCount: 10,
  hasSnap: true,
  id: 'reservation-1',
  inquiry: { code: '7K3FQ9AM', records: [] },
  inquiryId: 'inquiry-1',
  refundAmount: null,
  requests: null,
  status: 'reserved',
  totalAmount: 300000,
  updatedAt: new Date('2026-11-24T01:00:00.000Z'),
};

const INPUT = {
  assignees: ['jo_yura' as const, 'choi_gilwoo' as const],
  babyGender: 'boy' as const,
  babyName: '도윤',
  confirmedOn: '2026-11-24',
  conceptId: CONCEPT.id,
  customerName: '김고객',
  customerPhone: '01012345678',
  eventAt: '2026-12-05T11:00:00+09:00',
  eventLocation: '서울 강남구',
  guestCount: 12,
  hasSnap: false,
  inquiryCode: '7k3fq9am',
  totalAmount: 300000,
};

function createPrismaMock() {
  const reservation = {
    count: jest.fn(),
    create: jest.fn(() => Promise.resolve({ code: 'R7K3FQ9A' })),
    findMany: jest.fn(),
    findUnique: jest.fn((): Promise<unknown> => Promise.resolve(RESERVATION)),
    updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
  };
  const inquiry = {
    create: jest.fn(() => Promise.resolve({ code: '7K3FQ9AM', id: 'inquiry-1' })),
    findFirst: jest.fn(
      (): Promise<unknown> => Promise.resolve({ id: 'inquiry-1', status: 'pending' }),
    ),
    findUniqueOrThrow: jest.fn(() =>
      Promise.resolve({ code: '7K3FQ9AM', id: 'inquiry-1', status: 'pending' }),
    ),
    update: jest.fn(() => Promise.resolve({})),
  };
  const concept = {
    findFirst: jest.fn((): Promise<unknown> => Promise.resolve({ id: CONCEPT.id })),
  };
  const record = {
    create: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({})),
    findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
    update: jest.fn(() => Promise.resolve({})),
  };
  const expense = {
    createMany: jest.fn(() => Promise.resolve({ count: 1 })),
    deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
    findMany: jest.fn((): Promise<unknown> => Promise.resolve([])),
    update: jest.fn(() => Promise.resolve({})),
  };
  const tx = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    choidolsangConcept: concept,
    choidolsangInquiry: inquiry,
    choidolsangInquiryRecord: record,
    choidolsangReservation: reservation,
    choidolsangReservationExpense: expense,
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  };

  return {
    concept,
    expense,
    inquiry,
    prisma,
    record,
    reservation,
    service: new ChoidolsangReservationsService(prisma as unknown as PrismaService),
    tx,
  };
}

describe('ChoidolsangReservationsService create', () => {
  let mock: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    mock = createPrismaMock();
  });

  it('creates a reservation numbered like its inquiry and confirms the inquiry', async () => {
    const result = await mock.service.create(INPUT);

    expect(mock.tx.$executeRaw).toHaveBeenCalled();
    expect(mock.reservation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        // 담당자는 고정 목록 순서로 저장한다.
        assignees: ['choi_gilwoo', 'jo_yura'],
        code: '7K3FQ9AM',
        conceptId: CONCEPT.id,
        confirmedOn: new Date('2026-11-24T00:00:00.000Z'),
        customerPhone: '01012345678',
        depositAmount: 50000,
        eventAt: new Date('2026-12-05T02:00:00.000Z'),
        babyGender: 'boy',
        babyName: '도윤',
        extraComponents: [],
        guestCount: 12,
        hasSnap: false,
        inquiryId: 'inquiry-1',
        totalAmount: 300000,
      }),
    });
    expect(mock.inquiry.update).toHaveBeenCalledWith({
      data: { rejectionCategory: null, rejectionReason: null, status: 'confirmed' },
      where: { id: 'inquiry-1' },
    });
    expect(result).toMatchObject({
      assignees: ['jo_yura'],
      balanceAmount: 250000,
      cancelRevenue: null,
      inquiryCode: '7K3FQ9AM',
      refundAmount: null,
      refundPolicy: { deadline: '2026-11-28' },
    });
  });

  it('refuses a deposit larger than the total', async () => {
    await expect(mock.service.create({ ...INPUT, depositAmount: 400000 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mock.reservation.create).not.toHaveBeenCalled();
  });

  it('refuses an inquiry that is already confirmed or cancelled', async () => {
    mock.inquiry.findUniqueOrThrow.mockResolvedValue({
      code: '7K3FQ9AM',
      id: 'inquiry-1',
      status: 'confirmed',
    });

    await expect(mock.service.create(INPUT)).rejects.toBeInstanceOf(ConflictException);
    expect(mock.reservation.create).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing or deleted inquiry', async () => {
    mock.inquiry.findFirst.mockResolvedValue(null);

    await expect(mock.service.create(INPUT)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses an unknown or deleted concept', async () => {
    mock.concept.findFirst.mockResolvedValue(null);

    await expect(mock.service.create(INPUT)).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.reservation.create).not.toHaveBeenCalled();
  });

  it('turns a second reservation for the same inquiry into 409', async () => {
    mock.reservation.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        clientVersion: 'test',
        code: 'P2002',
        meta: { target: ['inquiryId'] },
      }),
    );

    await expect(mock.service.create(INPUT)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('ChoidolsangReservationsService createDirect (ADR-0028)', () => {
  let mock: ReturnType<typeof createPrismaMock>;
  const { inquiryCode: _inquiryCode, ...FIELDS } = INPUT;
  const codeTaken = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      clientVersion: 'test',
      code: 'P2002',
      meta: { target: ['code'] },
    });

  beforeEach(() => {
    mock = createPrismaMock();
  });

  it('creates a confirmed inquiry that copies the reservation, then the reservation', async () => {
    const result = await mock.service.createDirect({ ...FIELDS, kakaoNickname: '하늘맘' });

    expect(mock.inquiry.create).toHaveBeenCalledWith({
      data: {
        code: expect.stringMatching(/^[0-9A-Z]{8}$/),
        desiredConceptId: CONCEPT.id,
        desiredReservationAt: new Date('2026-12-05T02:00:00.000Z'),
        inquiredOn: new Date('2026-11-24T00:00:00.000Z'),
        kakaoNickname: '하늘맘',
        location: '서울 강남구',
        rejectionCategory: null,
        rejectionReason: null,
        status: 'confirmed',
      },
      select: { code: true, id: true },
    });
    expect(mock.reservation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: '7K3FQ9AM',
        conceptId: CONCEPT.id,
        depositAmount: 50000,
        inquiryId: 'inquiry-1',
      }),
    });
    // 문의에서 예약할 때와 달리 문의 행을 잠그거나 고치지 않는다.
    expect(mock.inquiry.update).not.toHaveBeenCalled();
    expect(result).toMatchObject({ inquiryCode: '7K3FQ9AM' });
  });

  it('keeps the nickname null and adds no record without inquiry content', async () => {
    await mock.service.createDirect(FIELDS);

    const [{ data }] = mock.inquiry.create.mock.calls[0] as unknown as [
      { data: Record<string, unknown> },
    ];

    expect(data.kakaoNickname).toBeNull();
    expect(data).not.toHaveProperty('records');
  });

  it('saves the inquiry content as the first record on the confirmed date', async () => {
    await mock.service.createDirect({ ...FIELDS, inquiryContent: '돌잔치 문의드려요' });

    expect(mock.inquiry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          records: {
            create: [
              { content: '돌잔치 문의드려요', recordedOn: new Date('2026-11-24T00:00:00.000Z') },
            ],
          },
        }),
      }),
    );
  });

  it('refuses a deposit larger than the total before writing', async () => {
    await expect(
      mock.service.createDirect({ ...FIELDS, depositAmount: 400000 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.inquiry.create).not.toHaveBeenCalled();
  });

  it('creates no inquiry when the concept is unknown or deleted', async () => {
    mock.concept.findFirst.mockResolvedValue(null);

    await expect(mock.service.createDirect(FIELDS)).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.inquiry.create).not.toHaveBeenCalled();
    expect(mock.reservation.create).not.toHaveBeenCalled();
  });

  it('retries the whole transaction with a new code when the code is taken', async () => {
    mock.inquiry.create.mockRejectedValueOnce(codeTaken());

    await expect(mock.service.createDirect(FIELDS)).resolves.toMatchObject({ code: 'R7K3FQ9A' });
    expect(mock.inquiry.create).toHaveBeenCalledTimes(2);
    // 두 번 모두 새 트랜잭션에서 시도한다.
    expect(mock.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('gives up with 409 after repeated code collisions', async () => {
    mock.inquiry.create.mockRejectedValue(codeTaken());

    await expect(mock.service.createDirect(FIELDS)).rejects.toBeInstanceOf(ConflictException);
    expect(mock.inquiry.create).toHaveBeenCalledTimes(5);
  });

  it('does not retry inside a transaction passed in', async () => {
    mock.inquiry.create.mockRejectedValue(codeTaken());

    await expect(
      mock.service.createDirect(
        FIELDS,
        mock.tx as unknown as Parameters<typeof mock.service.createDirect>[1],
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(mock.inquiry.create).toHaveBeenCalledTimes(1);
  });
});

describe('ChoidolsangReservationsService status changes', () => {
  let mock: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    mock = createPrismaMock();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('cancels a reserved reservation with the given refund and cancels the inquiry', async () => {
    await mock.service.cancel('r7k3fq9a', { refundAmount: 20000 });

    expect(mock.reservation.updateMany).toHaveBeenCalledWith({
      data: {
        cancelRevenue: 30000,
        cancelledAt: expect.any(Date),
        refundAmount: 20000,
        status: 'cancelled',
      },
      where: { code: 'R7K3FQ9A', depositAmount: 50000, status: 'reserved' },
    });
    expect(mock.inquiry.update).toHaveBeenCalledWith({
      data: { status: 'cancelled' },
      where: { id: 'inquiry-1' },
    });
  });

  // 행사 2026-12-05 11:00(한국 시간) → 환불 마감일 11/28
  it('refunds the whole deposit by default until the end of the deadline day', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-28T23:59:00+09:00') });

    await mock.service.cancel('R7K3FQ9A');

    expect(mock.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ cancelRevenue: 0, refundAmount: 50000 }),
      }),
    );
  });

  it('refunds nothing by default from 6 days before the event (Korean midnight)', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T00:00:00+09:00') });

    await mock.service.cancel('R7K3FQ9A', {});

    expect(mock.reservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ cancelRevenue: 50000, refundAmount: 0 }),
      }),
    );
  });

  it('accepts a refund of 0 or the whole deposit', async () => {
    await mock.service.cancel('R7K3FQ9A', { refundAmount: 0 });
    await mock.service.cancel('R7K3FQ9A', { refundAmount: 50000 });

    expect(mock.reservation.updateMany).toHaveBeenCalledTimes(2);
  });

  it('refuses a refund larger than the deposit with 400', async () => {
    await expect(mock.service.cancel('R7K3FQ9A', { refundAmount: 50001 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
    expect(mock.inquiry.update).not.toHaveBeenCalled();
  });

  it('shows the refund deadline and the default refund for now', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-29T09:00:00+09:00') });

    await expect(mock.service.findByCode('R7K3FQ9A')).resolves.toMatchObject({
      refundPolicy: { deadline: '2026-11-28', defaultRefundAmount: 0 },
    });
  });

  it('completes a reserved reservation without touching the inquiry', async () => {
    await mock.service.complete('R7K3FQ9A');

    expect(mock.reservation.updateMany).toHaveBeenCalledWith({
      data: { completedAt: expect.any(Date), status: 'completed' },
      where: { code: 'R7K3FQ9A', depositAmount: 50000, status: 'reserved' },
    });
    expect(mock.inquiry.update).not.toHaveBeenCalled();
  });

  it('returns 409 for a completed or cancelled reservation', async () => {
    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'completed' });

    await expect(mock.service.cancel('R7K3FQ9A')).rejects.toBeInstanceOf(ConflictException);
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('returns 409 when the reservation changed in the meantime', async () => {
    mock.reservation.updateMany.mockResolvedValue({ count: 0 });

    await expect(mock.service.cancel('R7K3FQ9A')).rejects.toBeInstanceOf(ConflictException);
    expect(mock.inquiry.update).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown reservation', async () => {
    mock.reservation.findUnique.mockResolvedValue(null);

    await expect(mock.service.complete('ZZZZZZZZ')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ChoidolsangReservationsService calendar', () => {
  let mock: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    mock = createPrismaMock();
    mock.reservation.findMany.mockResolvedValue([
      {
        assignees: ['jo_yura', 'choi_gilwoo'],
        code: 'R7K3FQ9A',
        concept: { name: '한복 클래식' },
        customerName: '김고객',
        eventAt: new Date('2026-12-05T02:00:00.000Z'),
        eventLocation: '서울 강남구',
        status: 'reserved',
      },
    ]);
  });

  it('lists reserved and completed reservations in the Korean date range', async () => {
    const items = await mock.service.listForCalendar({ from: '2026-11-29', to: '2027-01-10' });

    expect(mock.reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          eventAt: {
            gte: new Date('2026-11-28T15:00:00.000Z'),
            lt: new Date('2027-01-09T15:00:00.000Z'),
          },
          status: { in: ['reserved', 'completed'] },
        },
      }),
    );
    expect(items).toEqual([
      {
        assignees: ['choi_gilwoo', 'jo_yura'],
        code: 'R7K3FQ9A',
        conceptName: '한복 클래식',
        customerName: '김고객',
        eventAt: '2026-12-05T02:00:00.000Z',
        eventLocation: '서울 강남구',
        status: 'reserved',
      },
    ]);
  });

  it('refuses an empty, reversed or too long range', async () => {
    await expect(
      mock.service.listForCalendar({ from: '2026-12-01', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      mock.service.listForCalendar({ from: '2026-01-01', to: '2026-12-31' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('ChoidolsangReservationsService update', () => {
  const { inquiryCode: _inquiryCode, ...FIELDS } = INPUT;
  const OTHER_CONCEPT_ID = '22222222-2222-4222-8222-222222222222';
  let mock: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    mock = createPrismaMock();
    mock.reservation.findUnique.mockResolvedValue({
      ...RESERVATION,
      conceptId: CONCEPT.id,
      status: 'reserved',
    });
  });

  it('updates a reserved reservation, guarded by the reserved status', async () => {
    await mock.service.update('r7k3fq9a', { ...FIELDS, guestCount: 20 });

    expect(mock.reservation.updateMany).toHaveBeenCalledWith({
      data: expect.objectContaining({ conceptId: CONCEPT.id, guestCount: 20 }),
      where: { code: 'R7K3FQ9A', status: 'reserved' },
    });
    // 같은 컨셉이면 삭제 여부를 다시 확인하지 않는다.
    expect(mock.concept.findFirst).not.toHaveBeenCalled();
  });

  it('checks a newly chosen concept', async () => {
    mock.concept.findFirst.mockResolvedValue(null);

    await expect(
      mock.service.update('R7K3FQ9A', { ...FIELDS, conceptId: OTHER_CONCEPT_ID }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('refuses to edit a cancelled reservation', async () => {
    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'cancelled' });

    await expect(mock.service.update('R7K3FQ9A', FIELDS)).rejects.toBeInstanceOf(ConflictException);
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
  });

  // 임시(ADR-0029 결정 5): 업무 완료 예약도 고친다. 상태·완료 일시는 보내지 않아 그대로다.
  it('edits a completed reservation for now, guarded by the completed status', async () => {
    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'completed' });

    await mock.service.update('R7K3FQ9A', {
      ...FIELDS,
      expenses: [{ amount: 30000, category: 'rice_cake' }],
    });

    const call = (
      mock.reservation.updateMany.mock.calls as unknown as [
        { data: Record<string, unknown>; where: unknown },
      ][]
    )[0]?.[0];
    expect(call?.where).toEqual({ code: 'R7K3FQ9A', status: 'completed' });
    expect(call?.data).not.toHaveProperty('status');
    expect(call?.data).not.toHaveProperty('completedAt');
    // 백오피스가 보낸 최종 결제 금액을 그대로 저장한다(완료 예약은 자동 조정 없음).
    expect(call?.data).toMatchObject({ totalAmount: 300000 });
  });

  it('returns 409 when the status changed while editing', async () => {
    mock.reservation.updateMany.mockResolvedValue({ count: 0 });

    await expect(mock.service.update('R7K3FQ9A', FIELDS)).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses a deposit larger than the total', async () => {
    await expect(
      mock.service.update('R7K3FQ9A', { ...FIELDS, depositAmount: 999999 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns 404 for an unknown reservation', async () => {
    mock.reservation.findUnique.mockResolvedValue(null);

    await expect(mock.service.update('ZZZZZZZZ', FIELDS)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('inquiry content (이어진 문의의 첫 기록)', () => {
    beforeEach(() => {
      mock.reservation.findUnique.mockResolvedValue({
        ...RESERVATION,
        conceptId: CONCEPT.id,
        confirmedOn: new Date('2026-11-24T00:00:00.000Z'),
        inquiryId: 'inquiry-1',
        status: 'reserved',
      });
    });

    it('leaves the records alone when inquiryContent is not sent', async () => {
      await mock.service.update('R7K3FQ9A', FIELDS);

      expect(mock.record.findFirst).not.toHaveBeenCalled();
    });

    it('edits the first record of the linked inquiry', async () => {
      mock.record.findFirst.mockResolvedValue({ content: '처음 내용', id: 'record-1' });

      await mock.service.update('R7K3FQ9A', { ...FIELDS, inquiryContent: '고친 내용' });

      expect(mock.record.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { inquiryId: 'inquiry-1' } }),
      );
      expect(mock.record.update).toHaveBeenCalledWith({
        data: { content: '고친 내용' },
        where: { id: 'record-1' },
      });
    });

    it('adds a first record dated on the confirmed day when there is none', async () => {
      await mock.service.update('R7K3FQ9A', { ...FIELDS, inquiryContent: '새 내용' });

      expect(mock.record.create).toHaveBeenCalledWith({
        data: {
          content: '새 내용',
          inquiryId: 'inquiry-1',
          recordedOn: new Date('2026-11-24T00:00:00.000Z'),
        },
      });
    });

    it('removes the first record when the content is cleared', async () => {
      mock.record.findFirst.mockResolvedValue({ content: '처음 내용', id: 'record-1' });

      await mock.service.update('R7K3FQ9A', { ...FIELDS, inquiryContent: null });

      expect(mock.record.delete).toHaveBeenCalledWith({ where: { id: 'record-1' } });
    });
  });
});

describe('ChoidolsangReservationsService expenses (ADR-0029)', () => {
  const { inquiryCode: _inquiryCode, ...FIELDS } = INPUT;
  const EXPENSE_A = '33333333-3333-4333-8333-333333333333';
  const EXPENSE_B = '44444444-4444-4444-8444-444444444444';
  const STORED = [
    { amount: 10000, category: 'rice_cake' as const, id: EXPENSE_A, position: 0 },
    { amount: 20000, category: 'rice_cake' as const, id: EXPENSE_B, position: 1 },
  ];
  const riceCake = (amount: number, id?: string) => ({
    amount,
    category: 'rice_cake' as const,
    ...(id ? { id } : {}),
  });
  let mock: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    mock = createPrismaMock();
    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'reserved' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates the expense lines in order with the reservation', async () => {
    await mock.service.create({ ...INPUT, expenses: [riceCake(30000), riceCake(0)] });

    expect(mock.reservation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        expenses: {
          create: [
            { amount: 30000, category: 'rice_cake', position: 0 },
            // 0원도 저장한다(2026-12-09 사용자 결정).
            { amount: 0, category: 'rice_cake', position: 1 },
          ],
        },
      }),
    });
  });

  it('creates no expense lines when expenses are not sent', async () => {
    await mock.service.createDirect(FIELDS);

    expect(mock.reservation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ expenses: { create: [] } }),
    });
  });

  it('refuses an expense id or expenses over the total when creating, before writing', async () => {
    await expect(
      mock.service.create({ ...INPUT, expenses: [riceCake(1000, EXPENSE_A)] }),
    ).rejects.toThrow('Expense id is not allowed when creating');
    await expect(
      mock.service.createDirect({ ...FIELDS, expenses: [riceCake(300001)] }),
    ).rejects.toThrow('expenses must not exceed totalAmount');
    expect(mock.reservation.create).not.toHaveBeenCalled();
    expect(mock.inquiry.create).not.toHaveBeenCalled();
  });

  // 백오피스 수정과 단델리온 C13~C15가 동시에 돌아도 지출 합계 검사가 낡은 지출로 되지 않게,
  // 지출을 읽기 전에 문의 → 예약 행을 잠근다(C13~C15와 같은 순서).
  it('locks the inquiry and the reservation before reading the expenses', async () => {
    const order: string[] = [];
    mock.tx.$executeRaw.mockImplementation(((parts: TemplateStringsArray) => {
      const sql = parts.join('');
      order.push(sql.includes('"inquiries"') ? 'lock inquiry' : 'lock reservation');
      expect(sql).toContain('FOR UPDATE');
      return Promise.resolve(1);
    }) as never);
    mock.expense.findMany.mockImplementation(() => {
      order.push('read expenses');
      return Promise.resolve(STORED);
    });
    mock.reservation.updateMany.mockImplementation(() => {
      order.push('write reservation');
      return Promise.resolve({ count: 1 });
    });

    await mock.service.update('R7K3FQ9A', FIELDS);

    expect(order).toEqual([
      'lock inquiry',
      'lock reservation',
      'read expenses',
      'write reservation',
    ]);
    expect(mock.tx.$executeRaw.mock.calls[0]).toContain(RESERVATION.inquiryId);
    expect(mock.tx.$executeRaw.mock.calls[1]).toContain(RESERVATION.id);
  });

  it('keeps ids, edits changed lines, appends new lines and removes missing ones', async () => {
    mock.expense.findMany.mockResolvedValue(STORED);

    await mock.service.update('R7K3FQ9A', {
      ...FIELDS,
      expenses: [riceCake(15000, EXPENSE_A), riceCake(5000)],
    });

    expect(mock.expense.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [EXPENSE_B] }, reservationId: 'reservation-1' },
    });
    expect(mock.expense.update).toHaveBeenCalledWith({
      data: { amount: 15000, category: 'rice_cake' },
      where: { id: EXPENSE_A },
    });
    expect(mock.expense.createMany).toHaveBeenCalledWith({
      data: [{ amount: 5000, category: 'rice_cake', position: 2, reservationId: 'reservation-1' }],
    });
    // 지출만 바뀌어도 예약 행을 함께 갱신해 updatedAt이 바뀐다.
    expect(mock.reservation.updateMany).toHaveBeenCalled();
  });

  it('removes every line for an empty list and keeps them for a missing or null list', async () => {
    mock.expense.findMany.mockResolvedValue(STORED);

    await mock.service.update('R7K3FQ9A', { ...FIELDS, expenses: null });
    await mock.service.update('R7K3FQ9A', FIELDS);
    expect(mock.expense.deleteMany).not.toHaveBeenCalled();
    expect(mock.expense.createMany).not.toHaveBeenCalled();

    await mock.service.update('R7K3FQ9A', { ...FIELDS, expenses: [] });
    expect(mock.expense.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [EXPENSE_A, EXPENSE_B] }, reservationId: 'reservation-1' },
    });
  });

  it('checks the stored expenses when the list is not sent', async () => {
    mock.expense.findMany.mockResolvedValue(STORED);

    await expect(
      mock.service.update('R7K3FQ9A', { ...FIELDS, depositAmount: 0, totalAmount: 29999 }),
    ).rejects.toThrow('expenses must not exceed totalAmount');
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('refuses sent expenses over the total before reading', async () => {
    await expect(
      mock.service.update('R7K3FQ9A', {
        ...FIELDS,
        expenses: [riceCake(200000), riceCake(100001)],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mock.reservation.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['another reservation', ['55555555-5555-4555-8555-555555555555']],
    ['the same id twice', [EXPENSE_A, EXPENSE_A]],
  ])('refuses an expense id of %s', async (_case, ids) => {
    mock.expense.findMany.mockResolvedValue(STORED);

    await expect(
      mock.service.update('R7K3FQ9A', {
        ...FIELDS,
        expenses: ids.map((id) => riceCake(1000, id)),
      }),
    ).rejects.toThrow('Unknown expense');
    expect(mock.reservation.updateMany).not.toHaveBeenCalled();
  });

  it('shows the expenses, their sum, the income and whether it can be edited', async () => {
    mock.reservation.findUnique.mockResolvedValue({
      ...RESERVATION,
      expenses: [riceCake(30000, EXPENSE_A), riceCake(20000, EXPENSE_B)],
      status: 'completed',
      totalAmount: 350000,
    });

    await expect(mock.service.findByCode('R7K3FQ9A')).resolves.toMatchObject({
      balanceAmount: 300000,
      expenseAmount: 50000,
      expenses: [
        { amount: 30000, category: 'rice_cake', id: EXPENSE_A },
        { amount: 20000, category: 'rice_cake', id: EXPENSE_B },
      ],
      incomeAmount: 300000,
      isEditable: true,
      totalAmount: 350000,
    });

    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'cancelled' });
    await expect(mock.service.findByCode('R7K3FQ9A')).resolves.toMatchObject({
      expenseAmount: 0,
      expenses: [],
      incomeAmount: 300000,
      isEditable: false,
    });
  });

  // 되돌린 뒤(EDITABLE_RESERVATION_STATUSES = ['reserved'])와 같은 동작
  it('refuses completed reservations once the temporary edit is turned back', async () => {
    jest
      .spyOn(editPolicy, 'isEditableReservationStatus')
      .mockImplementation((status) => status === 'reserved');
    mock.reservation.findUnique.mockResolvedValue({ ...RESERVATION, status: 'completed' });

    await expect(mock.service.update('R7K3FQ9A', FIELDS)).rejects.toBeInstanceOf(ConflictException);
    await expect(mock.service.findByCode('R7K3FQ9A')).resolves.toMatchObject({
      isEditable: false,
    });
  });
});

describe('planExpenseChanges', () => {
  it('leaves unchanged lines alone and numbers new lines after the largest position', () => {
    expect(
      planExpenseChanges(
        [
          { amount: 1000, category: 'rice_cake', id: 'a', position: 3 },
          { amount: 2000, category: 'rice_cake', id: 'b', position: 1 },
        ],
        [
          { amount: 2000, category: 'rice_cake', id: 'b' },
          { amount: 0, category: 'rice_cake' },
          { amount: 500, category: 'rice_cake' },
        ],
      ),
    ).toEqual({
      create: [
        { amount: 0, category: 'rice_cake', position: 4 },
        { amount: 500, category: 'rice_cake', position: 5 },
      ],
      remove: ['a'],
      update: [],
    });
  });
});

describe('ChoidolsangReservationsService list', () => {
  const NOW = new Date('2026-11-29T03:00:00.000Z');
  const OVERDUE = { eventAt: { lt: NOW }, status: 'reserved' };

  function createListMock(counts: {
    total: number;
    overdue: number;
    upcoming?: number;
    past?: number;
  }) {
    const mock = createPrismaMock();
    const prisma = {
      $transaction: jest.fn(
        (operations: unknown[]): Promise<unknown[]> =>
          Promise.resolve(
            operations.length === 5
              ? [
                  counts.total,
                  counts.overdue,
                  counts.overdue,
                  counts.upcoming ?? 0,
                  counts.past ?? 0,
                ]
              : [counts.total, [], counts.overdue],
          ),
      ),
      ...mock.tx,
    };
    mock.reservation.findMany.mockImplementation((args: { where: unknown }) => {
      const where = JSON.stringify(args.where);

      if (where.includes('"gte"')) {
        return Promise.resolve([
          { ...RESERVATION, eventAt: new Date('2026-12-05T02:00:00.000Z'), id: 'upcoming' },
        ]);
      }

      return Promise.resolve(
        where.includes('"NOT"')
          ? [
              {
                ...RESERVATION,
                eventAt: new Date('2026-11-20T02:00:00.000Z'),
                id: 'past',
                status: 'completed',
              },
            ]
          : [{ ...RESERVATION, eventAt: new Date('2026-11-20T02:00:00.000Z'), id: 'overdue' }],
      );
    });

    return {
      ...mock,
      prisma,
      service: new ChoidolsangReservationsService(prisma as unknown as PrismaService),
    };
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('combines the search, the assignee filter and the status filter', async () => {
    const mock = createListMock({ overdue: 0, total: 0 });

    await mock.service.list({ assignee: 'choi_gilwoo', status: 'reserved' });

    expect(mock.reservation.count).toHaveBeenCalledWith({
      where: {
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        AND: [{}, { assignees: { has: 'choi_gilwoo' } }, { status: 'reserved' }, {}],
      },
    });
  });

  it('puts overdue reservations first, then upcoming events nearest first, then past ones', async () => {
    const mock = createListMock({ overdue: 1, past: 1, total: 3, upcoming: 1 });

    const result = await mock.service.list({});

    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        orderBy: [{ eventAt: 'asc' }, { createdAt: 'asc' }],
        skip: 0,
        take: 1,
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        where: { AND: [expect.anything(), OVERDUE] },
      }),
    );
    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        orderBy: [{ eventAt: 'asc' }, { createdAt: 'asc' }],
        skip: 0,
        take: 1,
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        where: { AND: [expect.anything(), { NOT: OVERDUE }, { eventAt: { gte: NOW } }] },
      }),
    );
    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        orderBy: [{ eventAt: 'desc' }, { createdAt: 'desc' }],
        skip: 0,
        take: 1,
        // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
        where: { AND: [expect.anything(), { NOT: OVERDUE }, { eventAt: { lt: NOW } }] },
      }),
    );
    expect(result.items.map((item) => [item.id, item.needsCompletion])).toEqual([
      ['overdue', true],
      ['upcoming', false],
      ['past', false],
    ]);
    expect(result.needsCompletionCount).toBe(1);
  });

  it('pages across the overdue, upcoming and past blocks', async () => {
    const mock = createListMock({ overdue: 25, past: 30, total: 65, upcoming: 10 });

    await mock.service.list({ page: 2, size: 20 });

    expect(mock.reservation.findMany).toHaveBeenCalledTimes(3);
    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ skip: 20, take: 5 }),
    );
    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 0, take: 10 }),
    );
    expect(mock.reservation.findMany).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ skip: 0, take: 5 }),
    );

    mock.reservation.findMany.mockClear();
    await mock.service.list({ page: 3, size: 20 });

    expect(mock.reservation.findMany).toHaveBeenCalledTimes(1);
    expect(mock.reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 5, take: 20 }),
    );
  });

  it('follows a chosen sort without pinning but still marks overdue reservations', async () => {
    const mock = createListMock({ overdue: 1, total: 1 });
    mock.prisma.$transaction.mockResolvedValue([
      1,
      [{ ...RESERVATION, eventAt: new Date('2026-11-20T02:00:00.000Z') }],
      1,
    ]);

    const result = await mock.service.list({ order: 'asc', sort: 'customerName' });

    expect(mock.reservation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ customerName: 'asc' }, { eventAt: 'desc' }, { createdAt: 'desc' }],
      }),
    );
    expect(result.items[0]?.needsCompletion).toBe(true);
  });

  it('filters only reservations that need completion', async () => {
    const mock = createListMock({ overdue: 0, total: 0 });

    await mock.service.list({ needs: 'completion' });

    expect(mock.reservation.count).toHaveBeenCalledWith({
      // biome-ignore lint/style/useNamingConvention: Prisma filter operator.
      where: { AND: [{}, {}, {}, OVERDUE] },
    });
  });

  it('does not mark completed reservations or upcoming ones', async () => {
    const mock = createListMock({ overdue: 0, total: 1 });
    mock.prisma.$transaction.mockResolvedValue([
      2,
      [
        { ...RESERVATION, eventAt: new Date('2026-11-20T02:00:00.000Z'), status: 'completed' },
        { ...RESERVATION, eventAt: new Date('2026-12-20T02:00:00.000Z') },
      ],
      0,
    ]);

    const result = await mock.service.list({ sort: 'eventAt' });

    expect(result.items.map((item) => item.needsCompletion)).toEqual([false, false]);
  });
});

describe('buildAssigneeWhere', () => {
  it('finds reservations of one assignee, including ones shared with the other', () => {
    expect(buildAssigneeWhere('jo_yura')).toEqual({ assignees: { has: 'jo_yura' } });
  });

  it('finds reservations without an assignee for none', () => {
    expect(buildAssigneeWhere('none')).toEqual({ assignees: { isEmpty: true } });
  });

  it('does not filter without an assignee', () => {
    expect(buildAssigneeWhere()).toEqual({});
  });
});

describe('buildReservationWhere', () => {
  it('searches only the chosen field', () => {
    expect(buildReservationWhere('babyName', '하준')).toEqual({
      babyName: { contains: '하준', mode: 'insensitive' },
    });
    expect(buildReservationWhere('customerPhone', '010-1234')).toEqual({
      customerPhone: { contains: '0101234' },
    });
  });

  it('returns nothing when the query cannot match the chosen field', () => {
    expect(buildReservationWhere('customerPhone', '김')).toEqual({ id: { in: [] } });
  });

  it('searches every usable field for all', () => {
    const where = buildReservationWhere('all', '한복');

    expect(where.OR).toContainEqual({
      concept: { name: { contains: '한복', mode: 'insensitive' } },
    });
    expect(where.OR).not.toContainEqual(
      expect.objectContaining({ customerPhone: expect.anything() }),
    );
  });
});
