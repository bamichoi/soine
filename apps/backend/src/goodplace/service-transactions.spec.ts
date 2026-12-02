// ADR-0022 4-1: 굿플레이스 서비스는 선택 인자 tx를 받는다(ADR-0020 4-4와 같은 방법). tx를 넘기면 새 트랜잭션을 열지 않고
// 그 클라이언트로만 읽고 쓰며, 무작위 코드 충돌을 다시 시도하지 않는다. tx를 넘기지 않는 화면 동작은 각 서비스 시험이 그대로 지킨다.

import { ConflictException } from '@nestjs/common';
import type { Transaction } from '../common/transaction';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { GoodplaceContractsService } from './contracts/contracts.service';
import { GoodplaceCustomersService } from './customers/customers.service';
import { GoodplaceListingsService } from './listings/listings.service';
import { GoodplaceMeetingsService } from './meetings/meetings.service';

const NOW = new Date('2026-12-01T01:00:00.000Z');
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const LISTING_ID = '22222222-2222-4222-8222-222222222222';
const MEETING_ID = '33333333-3333-4333-8333-333333333333';
const CONTRACT_ID = '44444444-4444-4444-8444-444444444444';
const RECORD_ID = '55555555-5555-4555-8555-555555555555';
const SCHEDULE_ID = '66666666-6666-4666-8666-666666666666';
const SCHEDULE = {
  createdAt: NOW,
  id: SCHEDULE_ID,
  meetAt: NOW,
  meetingId: MEETING_ID,
  memo: null,
  updatedAt: NOW,
};

const CUSTOMER = {
  code: 'C7K3FQ9A',
  createdAt: NOW,
  id: CUSTOMER_ID,
  meetings: [],
  memo: null,
  name: '김고객',
  phone: '01012345678',
  updatedAt: NOW,
};

const LISTING = {
  address: '서울 마포구',
  areaM2: new Prisma.Decimal(33.06),
  clientName: '이의뢰',
  clientPhone: '01098765432',
  code: 'P7K3FQ9A',
  createdAt: NOW,
  deposit: 3000,
  features: null,
  floor: '1층',
  hasParking: null,
  id: LISTING_ID,
  name: '합정 1층',
  premium: 5000,
  rent: 200,
  restroomCount: null,
  status: 'available',
  updatedAt: NOW,
};

const MEETING = {
  code: 'M7K3FQ9A',
  contracts: [],
  createdAt: NOW,
  customer: CUSTOMER,
  customerId: CUSTOMER_ID,
  desiredBusiness: '카페',
  desiredFloor: '1층',
  desiredPyeongMax: new Prisma.Decimal(20),
  desiredPyeongMin: new Prisma.Decimal(10),
  desiredRent: 200,
  id: MEETING_ID,
  inflowSource: 'naver_land',
  inflowSourceDetail: null,
  interestArea: '합정',
  listings: [],
  maxDeposit: 3000,
  maxPremium: 5000,
  meetAt: NOW,
  records: [],
  schedules: [SCHEDULE],
  status: 'meeting',
  stoppedAt: null,
  title: '합정 카페',
  updatedAt: NOW,
};

const CONTRACT = {
  balance: 2700,
  balanceDueOn: new Date('2026-12-20T00:00:00.000Z'),
  cancelReason: null,
  cancelledAt: null,
  commission: 300,
  completedAt: null,
  contractedOn: new Date('2026-12-01T00:00:00.000Z'),
  createdAt: NOW,
  deposit: 3000,
  downPayment: 300,
  id: CONTRACT_ID,
  isMyClient: true,
  isMyListing: true,
  landlordName: '이의뢰',
  landlordPhone: '01098765432',
  leaseEndOn: new Date('2028-12-01T00:00:00.000Z'),
  leaseStartOn: new Date('2026-12-20T00:00:00.000Z'),
  listing: LISTING,
  listingId: LISTING_ID,
  meeting: { ...MEETING, records: [] },
  meetingId: MEETING_ID,
  premium: 5000,
  rent: 200,
  specialTerms: null,
  status: 'contracting',
  updatedAt: NOW,
};

const CONTRACT_FIELDS = {
  balance: 2700,
  balanceDueOn: '2026-12-20',
  commission: 300,
  contractedOn: '2026-12-01',
  deposit: 3000,
  downPayment: 300,
  isMyClient: true,
  isMyListing: true,
  landlordSameAsClient: true,
  leaseEndOn: '2028-12-01',
  leaseStartOn: '2026-12-20',
  premium: 5000,
  rent: 200,
};

const LISTING_INPUT = {
  address: '서울 마포구',
  areaM2: 33.06,
  clientName: '이의뢰',
  clientPhone: '01098765432',
  deposit: 3000,
  floor: '1층',
  name: '합정 1층',
  premium: 5000,
  rent: 200,
};

const MEETING_FIELDS = {
  desiredBusiness: '카페',
  desiredFloor: '1층',
  desiredPyeongMax: 20,
  desiredPyeongMin: 10,
  desiredRent: 200,
  inflowSource: 'naver_land' as const,
  interestArea: '합정',
  maxDeposit: 3000,
  maxPremium: 5000,
  meetAt: '2026-12-01T10:00:00+09:00',
  title: '합정 카페',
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
    $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
    goodplaceContract: {
      count: jest.fn(() => Promise.resolve(0)),
      create: jest.fn(() => Promise.resolve({ id: CONTRACT_ID })),
      findMany: jest.fn(() => Promise.resolve([])),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(CONTRACT)),
      findUniqueOrThrow: jest.fn((): Promise<unknown> => Promise.resolve(CONTRACT)),
      update: jest.fn(() => Promise.resolve(CONTRACT)),
    },
    goodplaceCustomer: {
      create: jest.fn((): Promise<unknown> => Promise.resolve(CUSTOMER)),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(CUSTOMER)),
      updateMany: jest.fn((): Promise<unknown> => Promise.resolve({ count: 1 })),
    },
    goodplaceListing: {
      create: jest.fn((): Promise<unknown> => Promise.resolve(LISTING)),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(LISTING)),
      findUniqueOrThrow: jest.fn((): Promise<unknown> => Promise.resolve(LISTING)),
      update: jest.fn(() => Promise.resolve(LISTING)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    goodplaceMeeting: {
      create: jest.fn((): Promise<unknown> => Promise.resolve(MEETING)),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(MEETING)),
      findUniqueOrThrow: jest.fn(
        (): Promise<unknown> =>
          Promise.resolve({ contracts: [], meetAt: NOW, status: 'meeting', stoppedAt: null }),
      ),
      update: jest.fn(() => Promise.resolve(MEETING)),
    },
    goodplaceMeetingSchedule: {
      count: jest.fn(() => Promise.resolve(2)),
      create: jest.fn(() => Promise.resolve(SCHEDULE)),
      delete: jest.fn(() => Promise.resolve(SCHEDULE)),
      // 같은 시각 일정 찾기는 없음, 첫 일정 찾기는 SCHEDULE
      findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve('meetAt' in where ? null : SCHEDULE),
      ),
      findFirstOrThrow: jest.fn(() => Promise.resolve(SCHEDULE)),
      update: jest.fn(() => Promise.resolve(SCHEDULE)),
    },
    goodplaceMeetingListing: {
      create: jest.fn(() => Promise.resolve({})),
      deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
      findMany: jest.fn(() => Promise.resolve([])),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
    },
    goodplaceMeetingRecord: {
      create: jest.fn(() => Promise.resolve({})),
      findFirst: jest.fn(() => Promise.resolve({ listingId: null })),
      update: jest.fn(() => Promise.resolve({})),
    },
  };
}

function codeCollision() {
  return new Prisma.PrismaClientKnownRequestError('dup', {
    clientVersion: '7',
    code: 'P2002',
    meta: { target: ['code'] },
  });
}

function asTx(tx: ReturnType<typeof createTx>): Transaction {
  return tx as unknown as Transaction;
}

describe('GoodplaceCustomersService with an outer transaction', () => {
  const service = new GoodplaceCustomersService(forbiddenPrisma());
  const input = { memo: null, name: '김고객', phone: '01012345678' };

  it.each([
    ['create', (tx: Transaction) => service.create(input, tx)],
    ['update', (tx: Transaction) => service.update(CUSTOMER.code, input, tx)],
    ['findByCode', (tx: Transaction) => service.findByCode(CUSTOMER.code, tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    await expect(run(asTx(createTx()))).resolves.toMatchObject({ code: CUSTOMER.code });
  });

  it('does not retry a code collision inside an outer transaction', async () => {
    const tx = createTx();
    const collision = codeCollision();
    tx.goodplaceCustomer.create.mockRejectedValueOnce(collision);

    await expect(service.create(input, asTx(tx))).rejects.toBe(collision);
    expect(tx.goodplaceCustomer.create).toHaveBeenCalledTimes(1);
  });

  it('still answers a phone collision with the conflict the integration maps to 409', async () => {
    const tx = createTx();
    tx.goodplaceCustomer.updateMany.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        clientVersion: '7',
        code: 'P2002',
        meta: { target: ['phone'] },
      }),
    );

    await expect(service.update(CUSTOMER.code, input, asTx(tx))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('GoodplaceListingsService with an outer transaction', () => {
  const service = new GoodplaceListingsService(forbiddenPrisma());

  it.each([
    ['create', (tx: Transaction) => service.create(LISTING_INPUT, tx)],
    ['update', (tx: Transaction) => service.update(LISTING.code, LISTING_INPUT, tx)],
    ['findByCode', (tx: Transaction) => service.findByCode(LISTING.code, tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    await expect(run(asTx(createTx()))).resolves.toMatchObject({ code: LISTING.code });
  });

  it('does not retry a code collision inside an outer transaction', async () => {
    const tx = createTx();
    const collision = codeCollision();
    tx.goodplaceListing.create.mockRejectedValueOnce(collision);

    await expect(service.create(LISTING_INPUT, asTx(tx))).rejects.toBe(collision);
    expect(tx.goodplaceListing.create).toHaveBeenCalledTimes(1);
  });
});

describe('GoodplaceMeetingsService with an outer transaction', () => {
  const service = new GoodplaceMeetingsService(forbiddenPrisma());
  const record = { content: '메모', listingId: null, recordedOn: '2026-12-01' };

  it.each([
    [
      'create',
      (tx: Transaction) =>
        service.create({ ...MEETING_FIELDS, content: '첫 미팅', customerCode: CUSTOMER.code }, tx),
    ],
    ['update', (tx: Transaction) => service.update(MEETING.code, MEETING_FIELDS, tx)],
    ['addRecord', (tx: Transaction) => service.addRecord(MEETING.code, record, tx)],
    [
      'updateRecord',
      (tx: Transaction) => service.updateRecord(MEETING.code, RECORD_ID, record, tx),
    ],
    ['addListing', (tx: Transaction) => service.addListing(MEETING.code, LISTING_ID, tx)],
    ['removeListing', (tx: Transaction) => service.removeListing(MEETING.code, LISTING_ID, tx)],
    ['stop', (tx: Transaction) => service.stop(MEETING.code, '중단 사유', tx)],
    ['findByCode', (tx: Transaction) => service.findByCode(MEETING.code, tx)],
    [
      'updateWithFirstMeetAt',
      (tx: Transaction) =>
        service.updateWithFirstMeetAt(
          MEETING.code,
          { ...MEETING_FIELDS, meetAt: '2026-12-02T10:00:00+09:00' },
          tx,
        ),
    ],
    [
      'addSchedule',
      (tx: Transaction) =>
        service.addSchedule(MEETING.code, { meetAt: '2026-12-09T14:00:00+09:00' }, tx),
    ],
    [
      'updateSchedule',
      (tx: Transaction) =>
        service.updateSchedule(
          MEETING.code,
          SCHEDULE_ID,
          { meetAt: '2026-12-09T14:00:00+09:00', memo: null },
          tx,
        ),
    ],
    ['removeSchedule', (tx: Transaction) => service.removeSchedule(MEETING.code, SCHEDULE_ID, tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    await expect(run(asTx(createTx()))).resolves.toMatchObject({ code: MEETING.code });
  });

  it('resume reads and writes only through tx', async () => {
    const tx = createTx();
    tx.goodplaceMeeting.findUniqueOrThrow.mockResolvedValueOnce({ status: 'stopped' });

    await expect(service.resume(MEETING.code, '재개 사유', asTx(tx))).resolves.toMatchObject({
      code: MEETING.code,
    });
    expect(tx.goodplaceMeetingRecord.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ content: '재개 사유', kind: 'resumed' }),
    });
  });

  it('updateWithFirstMeetAt leaves the schedules alone when meetAt is the same', async () => {
    const tx = createTx();
    await service.updateWithFirstMeetAt(
      MEETING.code,
      { ...MEETING_FIELDS, meetAt: NOW.toISOString() },
      asTx(tx),
    );

    expect(tx.goodplaceMeetingSchedule.update).not.toHaveBeenCalled();
    expect(tx.goodplaceMeeting.update).toHaveBeenCalledTimes(1);
  });

  it('updateWithFirstMeetAt moves the first schedule when meetAt differs', async () => {
    const tx = createTx();
    await service.updateWithFirstMeetAt(
      MEETING.code,
      { ...MEETING_FIELDS, meetAt: '2026-12-02T10:00:00+09:00' },
      asTx(tx),
    );

    expect(tx.goodplaceMeetingSchedule.update).toHaveBeenCalledWith({
      data: { meetAt: new Date('2026-12-02T01:00:00.000Z') },
      where: { id: SCHEDULE_ID },
    });
  });

  it('removeListing deletes only the link row through tx', async () => {
    const tx = createTx();
    await service.removeListing(MEETING.code, LISTING_ID, asTx(tx));

    expect(tx.goodplaceMeetingListing.deleteMany).toHaveBeenCalledWith({
      where: { listingId: LISTING_ID, meetingId: MEETING_ID },
    });
  });

  it('does not retry a code collision inside an outer transaction', async () => {
    const tx = createTx();
    const collision = codeCollision();
    tx.goodplaceMeeting.create.mockRejectedValueOnce(collision);

    await expect(
      service.create(
        { ...MEETING_FIELDS, content: '첫 미팅', customerCode: CUSTOMER.code },
        asTx(tx),
      ),
    ).rejects.toBe(collision);
    expect(tx.goodplaceMeeting.create).toHaveBeenCalledTimes(1);
  });
});

describe('GoodplaceContractsService with an outer transaction', () => {
  const service = new GoodplaceContractsService(forbiddenPrisma());

  it.each([
    [
      'create',
      (tx: Transaction) =>
        service.create(
          { ...CONTRACT_FIELDS, listingId: LISTING_ID, meetingCode: MEETING.code },
          tx,
        ),
    ],
    ['update', (tx: Transaction) => service.update(CONTRACT_ID, CONTRACT_FIELDS, tx)],
    ['complete', (tx: Transaction) => service.complete(CONTRACT_ID, tx)],
    ['cancel', (tx: Transaction) => service.cancel(CONTRACT_ID, '취소 사유', tx)],
    ['findById', (tx: Transaction) => service.findById(CONTRACT_ID, tx)],
  ])('%s reads and writes only through tx', async (_name, run) => {
    await expect(run(asTx(createTx()))).resolves.toMatchObject({ id: CONTRACT_ID });
  });

  it('cancel after completion still prefixes the meeting log (ADR-0019)', async () => {
    const tx = createTx();
    tx.goodplaceContract.findUniqueOrThrow.mockResolvedValueOnce({
      ...CONTRACT,
      status: 'completed',
    });

    await service.cancel(CONTRACT_ID, '임차인 사정', asTx(tx));

    expect(tx.goodplaceMeetingRecord.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        content: '[계약완료 뒤 취소] 임차인 사정',
        kind: 'contract_cancelled',
      }),
    });
  });
});
