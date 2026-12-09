// ADR-0020 4-4: 서비스는 선택 인자 tx를 받는다. tx를 넘기면 새 트랜잭션을 열지 않고 그 클라이언트로만 읽고 쓰며,
// 무작위 코드 충돌을 다시 시도하지 않는다. tx를 넘기지 않는 화면 동작은 각 서비스 시험이 그대로 지킨다.

import { runInTransaction, type Transaction } from '../common/transaction';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { ChoidolsangConceptsService } from './concepts/concepts.service';
import { ChoidolsangInquiriesService } from './inquiries/inquiries.service';
import { ChoidolsangReservationsService } from './reservations/reservations.service';

const CONCEPT = {
  components: [],
  createdAt: new Date('2026-11-01T00:00:00.000Z'),
  deletedAt: null,
  id: '11111111-1111-4111-8111-111111111111',
  name: '한복 클래식',
  price: 250000,
  updatedAt: new Date('2026-11-01T00:00:00.000Z'),
};

const INQUIRY = {
  code: '7K3FQ9AM',
  createdAt: new Date('2026-11-20T01:00:00.000Z'),
  deletedAt: null,
  desiredConcept: null,
  desiredConceptId: null,
  desiredReservationAt: null,
  id: 'inquiry-1',
  inquiredOn: new Date('2026-11-20T00:00:00.000Z'),
  location: null,
  records: [
    {
      content: '문의',
      createdAt: new Date('2026-11-20T01:00:00.000Z'),
      id: 'record-1',
      inquiryId: 'inquiry-1',
      recordedOn: new Date('2026-11-20T00:00:00.000Z'),
    },
  ],
  rejectionReason: null,
  reservation: null,
  status: 'pending',
  updatedAt: new Date('2026-11-21T01:00:00.000Z'),
};

const RESERVATION = {
  assignees: ['jo_yura'],
  babyGender: 'girl',
  babyName: '서윤',
  cancelRevenue: null,
  cancelledAt: null,
  code: '7K3FQ9AM',
  completedAt: null,
  concept: CONCEPT,
  conceptId: CONCEPT.id,
  confirmedOn: new Date('2026-11-24T00:00:00.000Z'),
  createdAt: new Date('2026-11-24T01:00:00.000Z'),
  customerName: '김고객',
  customerPhone: '01012345678',
  depositAmount: 50000,
  eventAt: new Date('2026-12-20T02:00:00.000Z'),
  eventLocation: '서울',
  expenses: [],
  extraComponents: [],
  guestCount: 10,
  hasSnap: false,
  id: 'reservation-1',
  inquiry: { code: '7K3FQ9AM', records: [] },
  inquiryId: 'inquiry-1',
  refundAmount: null,
  requests: null,
  status: 'reserved',
  totalAmount: 300000,
  updatedAt: new Date('2026-11-24T01:00:00.000Z'),
};

/** tx를 넘겼는데 기본 클라이언트를 쓰면 바로 실패하도록, 기본 클라이언트는 어떤 속성을 읽어도 던진다. */
function forbiddenPrisma(): PrismaService {
  return new Proxy(
    {},
    {
      get(_target, property) {
        throw new Error(`default client used: ${String(property)}`);
      },
    },
  ) as PrismaService;
}

function createTx() {
  return {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    choidolsangConcept: {
      create: jest.fn(() => Promise.resolve(CONCEPT)),
      findFirst: jest.fn(() => Promise.resolve(CONCEPT)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    choidolsangInquiry: {
      create: jest.fn((): Promise<unknown> => Promise.resolve(INQUIRY)),
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve(INQUIRY)),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ code: '7K3FQ9AM', id: 'inquiry-1', status: 'pending' }),
      ),
      update: jest.fn(() => Promise.resolve(INQUIRY)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    choidolsangInquiryRecord: {
      create: jest.fn(() => Promise.resolve({})),
      findFirst: jest.fn(() => Promise.resolve(INQUIRY.records[0])),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    choidolsangReservation: {
      create: jest.fn(() => Promise.resolve({ code: '7K3FQ9AM' })),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(RESERVATION)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    choidolsangReservationExpense: {
      findMany: jest.fn(() => Promise.resolve([])),
    },
  };
}

const RESERVATION_INPUT = {
  assignees: ['jo_yura' as const],
  babyGender: 'girl' as const,
  babyName: '서윤',
  conceptId: CONCEPT.id,
  confirmedOn: '2026-11-24',
  customerName: '김고객',
  customerPhone: '01012345678',
  eventAt: '2026-12-20T11:00:00+09:00',
  eventLocation: '서울',
  guestCount: 10,
  hasSnap: false,
  totalAmount: 300000,
};

describe('runInTransaction', () => {
  it('uses the given transaction without opening a new one', async () => {
    const prisma = { $transaction: jest.fn() } as unknown as PrismaService;
    const tx = {} as Transaction;

    await expect(runInTransaction(prisma, tx, (client) => Promise.resolve(client))).resolves.toBe(
      tx,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('opens a new transaction when none is given', async () => {
    const prisma = {
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn('new-tx')),
    } as unknown as PrismaService;

    await expect(
      runInTransaction(prisma, undefined, (client) => Promise.resolve(client)),
    ).resolves.toBe('new-tx');
  });
});

describe('ChoidolsangInquiriesService with an outer transaction', () => {
  const service = new ChoidolsangInquiriesService(forbiddenPrisma());

  it.each([
    [
      'create',
      (tx: Transaction) =>
        service.create({ content: '문의', inquiredOn: '2026-11-20', kakaoNickname: '하늘맘' }, tx),
    ],
    [
      'update',
      (tx: Transaction) =>
        service.update(
          '7K3FQ9AM',
          {
            desiredConceptId: null,
            desiredReservationAt: null,
            kakaoNickname: '하늘맘',
            location: null,
          },
          tx,
        ),
    ],
    [
      'addRecord',
      (tx: Transaction) =>
        service.addRecord('7K3FQ9AM', { content: '추가', recordedOn: '2026-11-21' }, tx),
    ],
    [
      'updateRecord',
      (tx: Transaction) =>
        service.updateRecord(
          '7K3FQ9AM',
          'record-1',
          { content: 'x', recordedOn: '2026-11-21' },
          tx,
        ),
    ],
    [
      'reject',
      (tx: Transaction) => service.reject('7K3FQ9AM', { category: 'price', reason: '사유' }, tx),
    ],
    ['reopen', (tx: Transaction) => service.reopen('7K3FQ9AM', tx)],
    ['findByCode', (tx: Transaction) => service.findByCode('7K3FQ9AM', tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    const tx = createTx();

    await expect(run(tx as unknown as Transaction)).resolves.toMatchObject({ code: '7K3FQ9AM' });
  });

  it('does not retry a code collision inside an outer transaction', async () => {
    const tx = createTx();
    const collision = new Prisma.PrismaClientKnownRequestError('dup', {
      clientVersion: '7',
      code: 'P2002',
      meta: { target: ['code'] },
    });
    tx.choidolsangInquiry.create.mockRejectedValueOnce(collision);

    await expect(
      service.create(
        { content: '문의', inquiredOn: '2026-11-20', kakaoNickname: '하늘맘' },
        tx as unknown as Transaction,
      ),
    ).rejects.toBe(collision);
    expect(tx.choidolsangInquiry.create).toHaveBeenCalledTimes(1);
  });
});

describe('ChoidolsangReservationsService with an outer transaction', () => {
  const service = new ChoidolsangReservationsService(forbiddenPrisma());

  it.each([
    [
      'create',
      (tx: Transaction) => service.create({ ...RESERVATION_INPUT, inquiryCode: '7K3FQ9AM' }, tx),
    ],
    ['update', (tx: Transaction) => service.update('7K3FQ9AM', RESERVATION_INPUT, tx)],
    ['cancel', (tx: Transaction) => service.cancel('7K3FQ9AM', { refundAmount: 0 }, tx)],
    ['complete', (tx: Transaction) => service.complete('7K3FQ9AM', tx)],
    ['findByCode', (tx: Transaction) => service.findByCode('7K3FQ9AM', tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    const tx = createTx();

    await expect(run(tx as unknown as Transaction)).resolves.toMatchObject({ code: '7K3FQ9AM' });
  });

  it('cancel stores the requested refund and its cancel revenue', async () => {
    const tx = createTx();
    await service.cancel('7K3FQ9AM', { refundAmount: 20000 }, tx as unknown as Transaction);

    expect(tx.choidolsangReservation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ cancelRevenue: 30000, refundAmount: 20000 }),
      }),
    );
    expect(tx.choidolsangInquiry.update).toHaveBeenCalledWith({
      data: { status: 'cancelled' },
      where: { id: 'inquiry-1' },
    });
  });
});

describe('ChoidolsangConceptsService with an outer transaction', () => {
  const service = new ChoidolsangConceptsService(forbiddenPrisma());

  it.each([
    ['create', (tx: Transaction) => service.create({ name: '한복', price: 1 }, tx)],
    ['update', (tx: Transaction) => service.update(CONCEPT.id, { name: '한복', price: 1 }, tx)],
    ['findById', (tx: Transaction) => service.findById(CONCEPT.id, tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    const tx = createTx();

    await expect(run(tx as unknown as Transaction)).resolves.toMatchObject({ id: CONCEPT.id });
  });

  it('remove soft-deletes through tx', async () => {
    const tx = createTx();
    await service.remove(CONCEPT.id, tx as unknown as Transaction);

    expect(tx.choidolsangConcept.updateMany).toHaveBeenCalledWith({
      data: { deletedAt: expect.any(Date) },
      where: { deletedAt: null, id: CONCEPT.id },
    });
  });
});
