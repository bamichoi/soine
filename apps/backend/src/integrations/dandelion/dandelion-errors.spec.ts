import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ChoidolsangConceptsService } from '../../choidolsang/concepts/concepts.service';
import { ChoidolsangInquiriesService } from '../../choidolsang/inquiries/inquiries.service';
import { ChoidolsangReservationsService } from '../../choidolsang/reservations/reservations.service';
import { Prisma } from '../../generated/prisma/client';
import { GoodplaceContractsService } from '../../goodplace/contracts/contracts.service';
import { GoodplaceCustomersService } from '../../goodplace/customers/customers.service';
import { GoodplaceListingsService } from '../../goodplace/listings/listings.service';
import { GoodplaceMeetingsService } from '../../goodplace/meetings/meetings.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { DANDELION_ERRORS, DandelionError, toDandelionError } from './dandelion-errors';

/** 서비스가 실제로 던지는 예외를 받아 대응표가 메시지 변경으로 틀어지지 않았는지 본다. */
async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }

  throw new Error('expected the service to throw');
}

const RESERVATION_INPUT = {
  assignees: ['jo_yura' as const],
  babyGender: 'boy' as const,
  babyName: '도윤',
  conceptId: '11111111-1111-4111-8111-111111111111',
  confirmedOn: '2026-11-24',
  customerName: '김고객',
  customerPhone: '01012345678',
  eventAt: '2026-12-05T11:00:00+09:00',
  eventLocation: '서울',
  guestCount: 10,
  hasSnap: false,
  inquiryCode: '7K3FQ9AM',
  totalAmount: 300000,
};

describe('toDandelionError: service exceptions (ADR-0020 1-6)', () => {
  it('maps a missing concept to 404 concept', async () => {
    const prisma = {
      choidolsangConcept: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    } as unknown as PrismaService;
    const error = toDandelionError(
      await thrownBy(() =>
        new ChoidolsangConceptsService(prisma).update('id', { name: 'x', price: 1 }),
      ),
    );

    expect(error.toBody().error).toEqual({
      code: 'NOT_FOUND',
      details: { resource: 'concept' },
      message: '대상을 찾을 수 없습니다.',
    });
  });

  it('maps a missing inquiry and inquiry record to their resources', async () => {
    const inquiryPrisma = {
      choidolsangInquiry: { findFirst: jest.fn(() => Promise.resolve(null)) },
    } as unknown as PrismaService;
    const missingInquiry = await thrownBy(() =>
      new ChoidolsangInquiriesService(inquiryPrisma).findByCode('7K3FQ9AM'),
    );
    // tx를 넘기면 서비스는 그 트랜잭션으로만 읽고 쓴다.
    const tx = {
      $executeRaw: jest.fn(() => Promise.resolve(1)),
      choidolsangInquiry: {
        findFirst: jest.fn(() => Promise.resolve({ id: 'inquiry-1', records: [] })),
      },
      choidolsangInquiryRecord: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    };
    const missingRecord = await thrownBy(() =>
      new ChoidolsangInquiriesService({} as PrismaService).updateRecord(
        '7K3FQ9AM',
        'record-1',
        { content: 'x', recordedOn: '2026-11-20' },
        tx as never,
      ),
    );

    expect(toDandelionError(missingInquiry).details).toEqual({ resource: 'inquiry' });
    expect(toDandelionError(missingRecord).details).toEqual({ resource: 'inquiryRecord' });
  });

  it('maps reservation business rule violations to 422 with a rule name', async () => {
    const service = new ChoidolsangReservationsService({} as PrismaService);
    const deposit = await thrownBy(() =>
      service.create({ ...RESERVATION_INPUT, depositAmount: 400000 }),
    );

    expect(toDandelionError(deposit).toBody().error).toEqual({
      code: 'BUSINESS_RULE_VIOLATION',
      details: { rule: 'deposit_exceeds_total' },
      message: '입력값이 업무 규칙에 맞지 않습니다.',
    });
  });

  it('maps the refund range check and an unknown concept to rule names', async () => {
    const tx = {
      choidolsangConcept: { findFirst: jest.fn(() => Promise.resolve(null)) },
      choidolsangReservation: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            depositAmount: 50000,
            eventAt: new Date('2026-12-05T02:00:00.000Z'),
            inquiryId: 'inquiry-1',
            status: 'reserved',
          }),
        ),
      },
    };
    const service = new ChoidolsangReservationsService({} as PrismaService);
    const refund = await thrownBy(() =>
      service.cancel('7K3FQ9AM', { refundAmount: 60000 }, tx as never),
    );
    const concept = await thrownBy(() =>
      service.update('7K3FQ9AM', RESERVATION_INPUT, {
        ...tx,
        $executeRaw: jest.fn(() => Promise.resolve(1)),
        choidolsangReservation: {
          findUnique: jest.fn(() =>
            Promise.resolve({
              conceptId: 'other',
              id: 'r-1',
              inquiryId: 'inquiry-1',
              status: 'reserved',
            }),
          ),
        },
      } as never),
    );

    expect(toDandelionError(refund).details).toEqual({ rule: 'refund_out_of_range' });
    expect(toDandelionError(concept).details).toEqual({ rule: 'concept_not_selectable' });
  });

  // ADR-0029 결정 7-1: C7은 지출을 유지하고, 지출 합계보다 작은 최종 결제 금액은 422
  it('maps a total below the stored expenses to expenses_exceed_total', async () => {
    const tx = {
      $executeRaw: jest.fn(() => Promise.resolve(1)),
      choidolsangReservation: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            conceptId: RESERVATION_INPUT.conceptId,
            id: 'r-1',
            inquiryId: 'inquiry-1',
            status: 'reserved',
          }),
        ),
        updateMany: jest.fn(),
      },
      choidolsangReservationExpense: {
        findMany: jest.fn(() =>
          Promise.resolve([{ amount: 30000, category: 'rice_cake', id: 'e-1', position: 0 }]),
        ),
      },
    };
    const service = new ChoidolsangReservationsService({} as PrismaService);
    const error = await thrownBy(() =>
      service.update(
        '7K3FQ9AM',
        { ...RESERVATION_INPUT, depositAmount: 0, totalAmount: 20000 },
        tx as never,
      ),
    );

    expect(toDandelionError(error).toBody().error).toMatchObject({
      code: 'BUSINESS_RULE_VIOLATION',
      details: { rule: 'expenses_exceed_total' },
    });
    expect(tx.choidolsangReservation.updateMany).not.toHaveBeenCalled();
  });

  // ADR-0029 결정 7-2: C13~C15 지출 한 줄 변경이 서비스에서 던지는 오류
  it('maps the expense line rules and a missing line to their codes', async () => {
    const reservationId = '22222222-2222-4222-8222-222222222222';
    const serviceWith = (reservation: Record<string, unknown>, lines: unknown[]) => {
      const tx = {
        $executeRaw: jest.fn(() => Promise.resolve(1)),
        choidolsangReservation: {
          findUnique: jest.fn(() => Promise.resolve(reservation)),
          updateMany: jest.fn(),
        },
        choidolsangReservationExpense: { findMany: jest.fn(() => Promise.resolve(lines)) },
      };
      return { service: new ChoidolsangReservationsService({} as PrismaService), tx };
    };
    const reserved = {
      depositAmount: 0,
      id: reservationId,
      inquiryId: 'inquiry-1',
      status: 'reserved',
      totalAmount: 99_990_000,
    };
    const twenty = Array.from({ length: 20 }, (_, index) => ({
      amount: 0,
      category: 'rice_cake',
      id: `e-${index}`,
      position: index,
    }));
    const tooLarge = serviceWith(reserved, []);
    const tooMany = serviceWith(reserved, twenty);
    const missing = serviceWith(reserved, []);
    const line = { amount: 20000, category: 'rice_cake' as const };

    const errors = await Promise.all([
      thrownBy(() => tooLarge.service.addExpense(reservationId, line, tooLarge.tx as never)),
      thrownBy(() => tooMany.service.addExpense(reservationId, line, tooMany.tx as never)),
      thrownBy(() =>
        missing.service.updateExpense(reservationId, 'e-x', line, missing.tx as never),
      ),
    ]);

    expect(errors.map((error) => toDandelionError(error).toBody().error)).toEqual([
      expect.objectContaining({
        code: 'BUSINESS_RULE_VIOLATION',
        details: { rule: 'total_amount_too_large' },
      }),
      expect.objectContaining({
        code: 'BUSINESS_RULE_VIOLATION',
        details: { rule: 'expense_limit_reached' },
      }),
      expect.objectContaining({ code: 'NOT_FOUND', details: { resource: 'expense' } }),
    ]);
  });

  it('maps the reservation uniqueness conflict to ALREADY_EXISTS, other conflicts to STATE_CHANGED', () => {
    expect(toDandelionError(new ConflictException('Inquiry already has a reservation')).code).toBe(
      'ALREADY_EXISTS',
    );
    expect(toDandelionError(new ConflictException('Inquiry changed while editing')).code).toBe(
      'STATE_CHANGED',
    );
  });

  it('never exposes the service message', () => {
    const error = toDandelionError(new BadRequestException('internal english detail'));

    expect(JSON.stringify(error.toBody())).not.toContain('internal english detail');
    expect(error.details).toEqual({ rule: 'unknown' });
  });

  it('maps unknown 404 messages to resource unknown', () => {
    expect(toDandelionError(new NotFoundException('Something else')).details).toEqual({
      resource: 'unknown',
    });
  });
});

describe('toDandelionError: goodplace service exceptions (ADR-0022 4-2)', () => {
  const MEETING = { code: 'M7K3FQ9A', id: 'meeting-1' };
  const MEETING_FIELDS = {
    desiredBusiness: '카페',
    desiredFloor: '1층',
    desiredPyeongMax: 10,
    desiredPyeongMin: 20,
    desiredRent: 200,
    inflowSource: 'naver_land' as const,
    interestArea: '합정',
    maxDeposit: 3000,
    maxPremium: 5000,
    meetAt: '2026-12-01T10:00:00+09:00',
    title: '합정 카페',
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
  const noPrisma = {} as PrismaService;

  it('maps missing customer, listing, meeting, record and contract to their resources', async () => {
    const tx = {
      $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
      goodplaceContract: { findUnique: jest.fn(() => Promise.resolve(null)) },
      goodplaceCustomer: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
      goodplaceListing: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
      goodplaceMeeting: { findUnique: jest.fn(() => Promise.resolve(null)) },
    } as never;
    const withMeeting = {
      goodplaceMeeting: { findUnique: jest.fn(() => Promise.resolve(MEETING)) },
      goodplaceMeetingRecord: { findFirst: jest.fn(() => Promise.resolve(null)) },
    } as never;
    const customer = new GoodplaceCustomersService(noPrisma);
    const listing = new GoodplaceListingsService(noPrisma);
    const meetings = new GoodplaceMeetingsService(noPrisma);
    const contracts = new GoodplaceContractsService(noPrisma);
    const record = { content: 'x', recordedOn: '2026-12-01' };

    const resources = await Promise.all(
      [
        () => customer.update('C7K3FQ9A', { name: 'x', phone: '01012345678' }, tx),
        () =>
          listing.update(
            'P7K3FQ9A',
            {
              address: 'x',
              areaM2: 1,
              clientName: 'x',
              clientPhone: '01012345678',
              deposit: 0,
              floor: '1층',
              name: 'x',
              premium: 0,
              rent: 0,
            },
            tx,
          ),
        () => meetings.stop('M7K3FQ9A', '사유', tx),
        () => meetings.updateRecord('M7K3FQ9A', 'record-1', record, withMeeting),
        () => contracts.complete('contract-1', tx),
      ].map(async (run) => toDandelionError(await thrownBy(run)).details),
    );

    expect(resources).toEqual([
      { resource: 'customer' },
      { resource: 'listing' },
      { resource: 'meeting' },
      { resource: 'record' },
      { resource: 'contract' },
    ]);
  });

  it('maps "not in this meeting" to 404 when removing and to 422 for a record listing', async () => {
    const tx = {
      $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
      goodplaceContract: { count: jest.fn(() => Promise.resolve(0)) },
      goodplaceMeeting: { findUnique: jest.fn(() => Promise.resolve(MEETING)) },
      goodplaceMeetingListing: {
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        findUnique: jest.fn(() => Promise.resolve(null)),
      },
    } as never;
    const meetings = new GoodplaceMeetingsService(noPrisma);

    const removed = toDandelionError(
      await thrownBy(() => meetings.removeListing('M7K3FQ9A', 'listing-1', tx)),
    );
    const recorded = toDandelionError(
      await thrownBy(() =>
        meetings.addRecord(
          'M7K3FQ9A',
          { content: 'x', listingId: 'listing-1', recordedOn: '2026-12-01' },
          tx,
        ),
      ),
    );

    expect([removed.status, removed.details]).toEqual([404, { resource: 'meetingListing' }]);
    expect([recorded.status, recorded.details]).toEqual([422, { rule: 'listing_not_in_meeting' }]);
  });

  it('maps the goodplace business rules to rule names', async () => {
    const tx = {
      $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
      goodplaceContract: {
        findUnique: jest.fn(() => Promise.resolve({ meetingId: 'meeting-1' })),
        findUniqueOrThrow: jest.fn(() =>
          Promise.resolve({
            listing: { clientName: 'x', clientPhone: '01012345678' },
            status: 'contracting',
          }),
        ),
      },
      goodplaceMeeting: { findUnique: jest.fn(() => Promise.resolve(MEETING)) },
    } as never;
    const meetings = new GoodplaceMeetingsService(noPrisma);
    const contracts = new GoodplaceContractsService(noPrisma);

    const rules = await Promise.all(
      [
        () => meetings.update('M7K3FQ9A', MEETING_FIELDS, tx),
        () => contracts.update('contract-1', { ...CONTRACT_FIELDS, leaseEndOn: '2026-01-01' }, tx),
        () =>
          contracts.update('contract-1', { ...CONTRACT_FIELDS, balanceDueOn: '2026-11-01' }, tx),
      ].map(async (run) => toDandelionError(await thrownBy(run)).details),
    );

    expect(rules).toEqual([
      { rule: 'pyeong_range_invalid' },
      { rule: 'lease_end_before_start' },
      { rule: 'balance_due_before_contract' },
    ]);
  });

  it('maps a duplicate phone and an active contract to ALREADY_EXISTS', async () => {
    const phoneTx = {
      goodplaceCustomer: {
        create: jest.fn(() =>
          Promise.reject(
            new Prisma.PrismaClientKnownRequestError('dup', {
              clientVersion: '7',
              code: 'P2002',
              meta: { target: ['phone'] },
            }),
          ),
        ),
      },
    } as never;
    const contractTx = {
      $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
      goodplaceContract: { count: jest.fn(() => Promise.resolve(1)) },
      goodplaceMeeting: {
        findUnique: jest.fn(() => Promise.resolve({ id: 'meeting-1' })),
        findUniqueOrThrow: jest.fn(() => Promise.resolve({ status: 'meeting' })),
      },
    } as never;

    const phone = toDandelionError(
      await thrownBy(() =>
        new GoodplaceCustomersService(noPrisma).create(
          { name: 'x', phone: '01012345678' },
          phoneTx,
        ),
      ),
    );
    const contract = toDandelionError(
      await thrownBy(() =>
        new GoodplaceContractsService(noPrisma).create(
          { ...CONTRACT_FIELDS, listingId: 'listing-1', meetingCode: 'M7K3FQ9A' },
          contractTx,
        ),
      ),
    );

    expect(phone.code).toBe('ALREADY_EXISTS');
    expect(contract.code).toBe('ALREADY_EXISTS');
  });

  it('maps other goodplace conflicts (contracted or contracting listing, contract in the meeting) to STATE_CHANGED', async () => {
    const tx = {
      $executeRawUnsafe: jest.fn(() => Promise.resolve(1)),
      goodplaceContract: { count: jest.fn(() => Promise.resolve(1)) },
      goodplaceListing: {
        findUnique: jest.fn(() => Promise.resolve({ id: 'listing-1' })),
        findUniqueOrThrow: jest.fn(() => Promise.resolve({ status: 'contracted' })),
      },
      goodplaceMeeting: { findUnique: jest.fn(() => Promise.resolve(MEETING)) },
    } as never;
    const meetings = new GoodplaceMeetingsService(noPrisma);

    const addTx = {
      ...(tx as object),
      goodplaceMeetingListing: { findUnique: jest.fn(() => Promise.resolve(null)) },
    } as never;
    const added = toDandelionError(
      await thrownBy(() => meetings.addListing('M7K3FQ9A', 'listing-1', addTx)),
    );
    const removed = toDandelionError(
      await thrownBy(() => meetings.removeListing('M7K3FQ9A', 'listing-1', tx)),
    );

    expect(added.code).toBe('STATE_CHANGED');
    expect(removed.code).toBe('STATE_CHANGED');
  });
});

describe('toDandelionError: other errors', () => {
  it('turns a code collision or transaction timeout into 503 so the same key can be retried', () => {
    for (const code of ['P2002', 'P2028']) {
      const error = toDandelionError(
        new Prisma.PrismaClientKnownRequestError('x', { clientVersion: '7', code }),
      );

      expect(error.code).toBe('SERVICE_UNAVAILABLE');
      expect(error.retryAfterSeconds).toBe(1);
    }
  });

  it('turns a refused connection into 503', () => {
    expect(toDandelionError(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })).code).toBe(
      'SERVICE_UNAVAILABLE',
    );
  });

  it('turns anything else into 500 without details', () => {
    const error = toDandelionError(new Error('SELECT * FROM secret'));

    expect(error.toBody()).toEqual({
      error: { code: 'INTERNAL_ERROR', details: {}, message: '일시적인 오류가 발생했습니다.' },
    });
  });

  it('stores only business rule failures (D-13 A)', () => {
    const storable = (Object.keys(DANDELION_ERRORS) as (keyof typeof DANDELION_ERRORS)[]).filter(
      (code) => new DandelionError(code).storable,
    );

    expect(storable.sort()).toEqual([
      'ALREADY_EXISTS',
      'BUSINESS_RULE_VIOLATION',
      'INVALID_TRANSITION',
      'NOT_FOUND',
      'STATE_CHANGED',
    ]);
  });

  it('has a Korean message for every code', () => {
    for (const { message } of Object.values(DANDELION_ERRORS)) {
      expect(message).toMatch(/[가-힣]/);
    }
  });
});
