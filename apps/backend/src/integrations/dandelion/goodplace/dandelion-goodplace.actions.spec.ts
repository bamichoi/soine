import type { Transaction } from '../../../common/transaction';
import type { GoodplaceContractsService } from '../../../goodplace/contracts/contracts.service';
import type { GoodplaceCustomersService } from '../../../goodplace/customers/customers.service';
import type { GoodplaceListingsService } from '../../../goodplace/listings/listings.service';
import type { GoodplaceMeetingsService } from '../../../goodplace/meetings/meetings.service';
import { DandelionError } from '../dandelion-errors';
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const LISTING_ID = '22222222-2222-4222-8222-222222222222';
const MEETING_ID = '33333333-3333-4333-8333-333333333333';
const CONTRACT_ID = '44444444-4444-4444-8444-444444444444';
const RECORD_ID = '55555555-5555-4555-8555-555555555555';
const OTHER_ID = '66666666-6666-4666-8666-666666666666';
const UPDATED_AT = new Date('2026-12-01T01:02:03.123Z');
const RECORD_UPDATED_AT = new Date('2026-12-01T02:00:00.000Z');
const SCHEDULE_ID = '77777777-7777-4777-8777-777777777777';
const SCHEDULE_UPDATED_AT = new Date('2026-12-01T05:00:00.000Z');

const CUSTOMER_INPUT = { memo: null, name: '김고객', phone: '01012345678' };

const LISTING_INPUT = {
  address: '서울 마포구',
  areaM2: 33.06,
  clientName: '이의뢰',
  clientPhone: '01098765432',
  deposit: 3000,
  features: null,
  floor: '1층',
  hasParking: true,
  name: '합정 1층',
  premium: 5000,
  rent: 200,
  restroomCount: 1,
};

const MEETING_FIELDS = {
  desiredBusiness: '카페',
  desiredFloor: '1층',
  desiredPyeongMax: 20,
  desiredPyeongMin: 10,
  desiredRent: 200,
  inflowSource: 'naver_land' as const,
  inflowSourceDetail: null,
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
  landlordName: undefined,
  landlordPhone: undefined,
  landlordSameAsClient: true,
  leaseEndOn: '2028-12-01',
  leaseStartOn: '2026-12-20',
  premium: 5000,
  rent: 200,
  specialTerms: undefined,
};

const MEETING_DETAIL = {
  code: 'M7K3FQ9A',
  id: MEETING_ID,
  records: [{ id: 'record-1' }],
  schedules: [{ id: SCHEDULE_ID }],
  status: 'meeting',
  updatedAt: '2026-12-01T03:00:00.000Z',
};

const CONTRACT_ROW = {
  id: CONTRACT_ID,
  listingId: LISTING_ID,
  meetingId: MEETING_ID,
  status: 'contracting',
  updatedAt: UPDATED_AT,
};

function createTx() {
  return {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    $executeRawUnsafe: jest.fn((_sql: string, _id: string) => Promise.resolve(1)),
    goodplaceContract: {
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve({ meetingId: MEETING_ID })),
      findUniqueOrThrow: jest.fn((): Promise<unknown> => Promise.resolve(CONTRACT_ROW)),
    },
    goodplaceCustomer: {
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
      findUnique: jest.fn(
        (): Promise<unknown> =>
          Promise.resolve({ code: 'C7K3FQ9A', id: CUSTOMER_ID, updatedAt: UPDATED_AT }),
      ),
    },
    goodplaceListing: {
      findUnique: jest.fn(
        (): Promise<unknown> =>
          Promise.resolve({
            code: 'P7K3FQ9A',
            id: LISTING_ID,
            status: 'available',
            updatedAt: UPDATED_AT,
          }),
      ),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ status: 'meeting' })),
    },
    goodplaceMeeting: {
      findUnique: jest.fn(
        (): Promise<unknown> =>
          Promise.resolve({
            code: 'M7K3FQ9A',
            id: MEETING_ID,
            status: 'meeting',
            updatedAt: UPDATED_AT,
          }),
      ),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ status: 'contracting' })),
    },
    goodplaceMeetingListing: {
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
    },
    goodplaceMeetingRecord: {
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve({ updatedAt: UPDATED_AT })),
      findMany: jest.fn(() => Promise.resolve([{ id: 'record-1' }])),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ updatedAt: RECORD_UPDATED_AT })),
    },
    goodplaceMeetingSchedule: {
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve({ updatedAt: UPDATED_AT })),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({
          id: SCHEDULE_ID,
          meetAt: new Date('2026-12-09T05:00:00.000Z'),
          updatedAt: SCHEDULE_UPDATED_AT,
        }),
      ),
    },
  };
}

function setup() {
  const tx = createTx();
  const customers = {
    create: jest.fn(() =>
      Promise.resolve({ code: 'C7K3FQ9A', id: CUSTOMER_ID, updatedAt: '2026-12-01T03:00:00Z' }),
    ),
    update: jest.fn(() =>
      Promise.resolve({ code: 'C7K3FQ9A', id: CUSTOMER_ID, updatedAt: '2026-12-01T03:00:01Z' }),
    ),
  };
  const listing = {
    code: 'P7K3FQ9A',
    id: LISTING_ID,
    status: 'available',
    updatedAt: '2026-12-01T03:00:00Z',
  };
  const listings = {
    create: jest.fn(() => Promise.resolve(listing)),
    update: jest.fn(() => Promise.resolve(listing)),
  };
  const meetings = {
    addListing: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    addSchedule: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    addRecord: jest.fn(() =>
      Promise.resolve({ ...MEETING_DETAIL, records: [{ id: 'record-1' }, { id: RECORD_ID }] }),
    ),
    create: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    removeListing: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    resume: jest.fn(() =>
      Promise.resolve({ ...MEETING_DETAIL, records: [{ id: 'record-1' }, { id: RECORD_ID }] }),
    ),
    stop: jest.fn(() =>
      Promise.resolve({
        ...MEETING_DETAIL,
        records: [{ id: 'record-1' }, { id: RECORD_ID }],
        status: 'stopped',
      }),
    ),
    update: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    updateRecord: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    updateSchedule: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
    updateWithFirstMeetAt: jest.fn(() => Promise.resolve(MEETING_DETAIL)),
  };
  const contractDetail = {
    cancelledAt: null,
    completedAt: null,
    history: [{ id: 'record-1' }],
    id: CONTRACT_ID,
    status: 'contracting',
    updatedAt: '2026-12-01T03:00:00.000Z',
  };
  const contracts = {
    cancel: jest.fn(() =>
      Promise.resolve({
        ...contractDetail,
        cancelledAt: '2026-12-01T04:00:00.000Z',
        history: [{ id: 'record-1' }, { id: RECORD_ID }],
        status: 'cancelled',
      }),
    ),
    complete: jest.fn(() =>
      Promise.resolve({
        ...contractDetail,
        completedAt: '2026-12-01T04:00:00.000Z',
        status: 'completed',
      }),
    ),
    create: jest.fn(() => Promise.resolve(contractDetail)),
    update: jest.fn(() => Promise.resolve(contractDetail)),
  };
  const actions = new DandelionGoodplaceActions(
    customers as unknown as GoodplaceCustomersService,
    listings as unknown as GoodplaceListingsService,
    meetings as unknown as GoodplaceMeetingsService,
    contracts as unknown as GoodplaceContractsService,
  );

  return {
    actions,
    contracts,
    customers,
    listings,
    meetings,
    tx,
    txClient: tx as unknown as Transaction,
  };
}

async function errorOf(run: () => Promise<unknown>): Promise<DandelionError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof DandelionError) {
      return error;
    }

    throw error;
  }

  throw new Error('expected a DandelionError');
}

function lockedTables(tx: ReturnType<typeof createTx>): string[] {
  return tx.$executeRawUnsafe.mock.calls.map(
    ([sql, id]) => `${/"goodplace"\."(\w+)"/.exec(sql)?.[1]}:${id}`,
  );
}

describe('DandelionGoodplaceActions customers', () => {
  it('G1 answers 409 ALREADY_EXISTS for a known phone before writing (keeps the tx usable)', async () => {
    const { actions, customers, tx, txClient } = setup();
    tx.goodplaceCustomer.findUnique.mockResolvedValueOnce({ id: OTHER_ID });

    const error = await errorOf(() => actions.createCustomer(txClient, CUSTOMER_INPUT));

    expect(error.code).toBe('ALREADY_EXISTS');
    expect(error.details).toEqual({ customerId: OTHER_ID });
    expect(tx.goodplaceCustomer.findUnique).toHaveBeenCalledWith({
      select: { id: true },
      where: { phone: '01012345678' },
    });
    expect(customers.create).not.toHaveBeenCalled();
  });

  it('G1 creates the customer through the service with the transaction', async () => {
    const { actions, customers, tx, txClient } = setup();
    tx.goodplaceCustomer.findUnique.mockResolvedValueOnce(null);

    const result = await actions.createCustomer(txClient, CUSTOMER_INPUT);

    expect(customers.create).toHaveBeenCalledWith(CUSTOMER_INPUT, txClient);
    expect(result).toEqual({
      data: { code: 'C7K3FQ9A', customerId: CUSTOMER_ID, updatedAt: '2026-12-01T03:00:00Z' },
      targetId: CUSTOMER_ID,
    });
  });

  it('G2 locks the customer and rejects a stale expectedUpdatedAt', async () => {
    const { actions, customers, tx, txClient } = setup();
    const error = await errorOf(() =>
      actions.updateCustomer(txClient, CUSTOMER_ID, {
        ...CUSTOMER_INPUT,
        expectedUpdatedAt: '2026-12-01T01:02:03.124Z',
      }),
    );

    expect((tx.$executeRaw.mock.calls[0] as unknown[])[0]).toEqual(
      expect.arrayContaining([expect.stringContaining('"goodplace"."customers"')]),
    );
    expect(error.code).toBe('STATE_CHANGED');
    expect(error.details).toEqual({ currentUpdatedAt: UPDATED_AT.toISOString() });
    expect(customers.update).not.toHaveBeenCalled();
  });

  it('G2 answers 409 ALREADY_EXISTS when another customer has the phone', async () => {
    const { actions, customers, tx, txClient } = setup();
    tx.goodplaceCustomer.findFirst.mockResolvedValueOnce({ id: OTHER_ID });

    const error = await errorOf(() =>
      actions.updateCustomer(txClient, CUSTOMER_ID, {
        ...CUSTOMER_INPUT,
        expectedUpdatedAt: UPDATED_AT.toISOString(),
      }),
    );

    expect(error.code).toBe('ALREADY_EXISTS');
    expect(tx.goodplaceCustomer.findFirst).toHaveBeenCalledWith({
      select: { id: true },
      where: { id: { not: CUSTOMER_ID }, phone: '01012345678' },
    });
    expect(customers.update).not.toHaveBeenCalled();
  });

  it('G2 replaces every field by the customer code, without integration-only fields', async () => {
    const { actions, customers, txClient } = setup();
    await actions.updateCustomer(txClient, CUSTOMER_ID, {
      ...CUSTOMER_INPUT,
      expectedUpdatedAt: '2026-12-01T10:02:03.123+09:00',
    });

    expect(customers.update).toHaveBeenCalledWith('C7K3FQ9A', CUSTOMER_INPUT, txClient);
  });

  it('answers 404 customer for a missing customer', async () => {
    const { actions, tx, txClient } = setup();
    tx.goodplaceCustomer.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.updateCustomer(txClient, CUSTOMER_ID, {
        ...CUSTOMER_INPUT,
        expectedUpdatedAt: UPDATED_AT.toISOString(),
      }),
    );

    expect(error.details).toEqual({ resource: 'customer' });
  });
});

describe('DandelionGoodplaceActions listings', () => {
  it('G3 creates a listing and reports its status', async () => {
    const { actions, listings, txClient } = setup();
    const result = await actions.createListing(txClient, LISTING_INPUT);

    expect(listings.create).toHaveBeenCalledWith(LISTING_INPUT, txClient);
    expect(result).toEqual({
      data: {
        code: 'P7K3FQ9A',
        listingId: LISTING_ID,
        status: 'available',
        updatedAt: '2026-12-01T03:00:00Z',
      },
      targetId: LISTING_ID,
    });
  });

  it('G4 locks only the listing row and rejects a stale expectedUpdatedAt', async () => {
    const { actions, listings, tx, txClient } = setup();
    const error = await errorOf(() =>
      actions.updateListing(txClient, LISTING_ID, {
        ...LISTING_INPUT,
        expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    expect(lockedTables(tx)).toEqual([`listings:${LISTING_ID}`]);
    expect(error.code).toBe('STATE_CHANGED');
    expect(listings.update).not.toHaveBeenCalled();
  });

  it('G4 passes null optional fields as they are', async () => {
    const { actions, listings, txClient } = setup();
    await actions.updateListing(txClient, LISTING_ID, {
      ...LISTING_INPUT,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      features: null,
      hasParking: null,
      restroomCount: null,
    });

    expect(listings.update).toHaveBeenCalledWith(
      'P7K3FQ9A',
      { ...LISTING_INPUT, features: null, hasParking: null, restroomCount: null },
      txClient,
    );
  });
});

describe('DandelionGoodplaceActions meetings', () => {
  it('G5 answers 404 customer for an unknown customer id', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceCustomer.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.createMeeting(txClient, {
        ...MEETING_FIELDS,
        content: '첫 미팅',
        customerId: CUSTOMER_ID,
      }),
    );

    expect(error.details).toEqual({ resource: 'customer' });
    expect(meetings.create).not.toHaveBeenCalled();
  });

  it('G5 creates the meeting from the customer code and reports the first record and schedule', async () => {
    const { actions, meetings, txClient } = setup();
    const result = await actions.createMeeting(txClient, {
      ...MEETING_FIELDS,
      content: '첫 미팅',
      customerId: CUSTOMER_ID,
    });

    expect(meetings.create).toHaveBeenCalledWith(
      { ...MEETING_FIELDS, content: '첫 미팅', customerCode: 'C7K3FQ9A' },
      txClient,
    );
    expect(result).toEqual({
      data: {
        code: 'M7K3FQ9A',
        meetingId: MEETING_ID,
        recordId: 'record-1',
        scheduleId: SCHEDULE_ID,
        status: 'meeting',
        updatedAt: MEETING_DETAIL.updatedAt,
      },
      targetId: MEETING_ID,
    });
  });

  it('G5 creates a meeting with only the required fields and reports recordId null', async () => {
    const { actions, meetings, txClient } = setup();
    meetings.create.mockResolvedValueOnce({ ...MEETING_DETAIL, records: [] });

    const result = await actions.createMeeting(txClient, {
      customerId: CUSTOMER_ID,
      meetAt: MEETING_FIELDS.meetAt,
      title: '합정 카페',
    });

    expect(meetings.create).toHaveBeenCalledWith(
      expect.objectContaining({ content: null, customerCode: 'C7K3FQ9A', title: '합정 카페' }),
      txClient,
    );
    expect(result.data).toMatchObject({ recordId: null, scheduleId: SCHEDULE_ID });
  });

  it('G6 locks the meeting and updates by code, moving the first schedule when meetAt differs', async () => {
    const { actions, meetings, tx, txClient } = setup();
    await actions.updateMeeting(txClient, MEETING_ID, {
      ...MEETING_FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(lockedTables(tx)).toEqual([`meetings:${MEETING_ID}`]);
    expect(meetings.updateWithFirstMeetAt).toHaveBeenCalledWith(
      'M7K3FQ9A',
      MEETING_FIELDS,
      txClient,
    );
    expect(meetings.update).not.toHaveBeenCalled();
  });

  it('G17 adds a schedule by meeting code and reports the new schedule', async () => {
    const { actions, meetings, tx, txClient } = setup();
    const result = await actions.addMeetingSchedule(txClient, MEETING_ID, {
      meetAt: '2026-12-09T14:00:00+09:00',
      memo: null,
    });

    expect(lockedTables(tx)).toEqual([`meetings:${MEETING_ID}`]);
    expect(meetings.addSchedule).toHaveBeenCalledWith(
      'M7K3FQ9A',
      { meetAt: '2026-12-09T14:00:00+09:00', memo: null },
      txClient,
    );
    expect(result).toEqual({
      data: {
        meetAt: '2026-12-09T05:00:00.000Z',
        meetingId: MEETING_ID,
        scheduleId: SCHEDULE_ID,
        updatedAt: SCHEDULE_UPDATED_AT.toISOString(),
      },
    });
  });

  it('G18 answers 404 schedule for a schedule of another meeting', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceMeetingSchedule.findFirst.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.updateMeetingSchedule(txClient, MEETING_ID, OTHER_ID, {
        expectedUpdatedAt: UPDATED_AT.toISOString(),
        meetAt: '2026-12-09T14:00:00+09:00',
        memo: null,
      }),
    );

    expect(error.details).toEqual({ resource: 'schedule' });
    expect(meetings.updateSchedule).not.toHaveBeenCalled();
  });

  it('G18 locks meeting then schedule and rejects a stale expectedUpdatedAt', async () => {
    const { actions, meetings, tx, txClient } = setup();

    const error = await errorOf(() =>
      actions.updateMeetingSchedule(txClient, MEETING_ID, SCHEDULE_ID, {
        expectedUpdatedAt: '2026-11-30T00:00:00.000Z',
        meetAt: '2026-12-09T14:00:00+09:00',
        memo: '연남동 2곳',
      }),
    );

    expect(error.code).toBe('STATE_CHANGED');
    expect(lockedTables(tx)).toEqual([
      `meetings:${MEETING_ID}`,
      `meeting_schedules:${SCHEDULE_ID}`,
    ]);
    expect(meetings.updateSchedule).not.toHaveBeenCalled();
  });

  it('G18 updates the schedule by meeting code and reports its updatedAt', async () => {
    const { actions, meetings, txClient } = setup();
    const result = await actions.updateMeetingSchedule(txClient, MEETING_ID, SCHEDULE_ID, {
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      meetAt: '2026-12-09T14:00:00+09:00',
      memo: '연남동 2곳',
    });

    expect(meetings.updateSchedule).toHaveBeenCalledWith(
      'M7K3FQ9A',
      SCHEDULE_ID,
      { meetAt: '2026-12-09T14:00:00+09:00', memo: '연남동 2곳' },
      txClient,
    );
    expect(result.data).toEqual({
      meetAt: '2026-12-09T05:00:00.000Z',
      meetingId: MEETING_ID,
      scheduleId: SCHEDULE_ID,
      updatedAt: SCHEDULE_UPDATED_AT.toISOString(),
    });
  });

  it('answers 404 meeting for a missing meeting', async () => {
    const { actions, tx, txClient } = setup();
    tx.goodplaceMeeting.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.stopMeeting(txClient, MEETING_ID, { expectedStatus: 'meeting', reason: '사유' }),
    );

    expect(error.details).toEqual({ resource: 'meeting' });
  });

  it('G7 reports the id and updatedAt of the record it added', async () => {
    const { actions, meetings, txClient } = setup();
    const result = await actions.addMeetingRecord(txClient, MEETING_ID, {
      content: '메모',
      listingId: LISTING_ID,
      recordedOn: '2026-12-01',
    });

    expect(meetings.addRecord).toHaveBeenCalledWith(
      'M7K3FQ9A',
      { content: '메모', listingId: LISTING_ID, recordedOn: '2026-12-01' },
      txClient,
    );
    expect(result.data).toEqual({
      meetingId: MEETING_ID,
      recordId: RECORD_ID,
      updatedAt: RECORD_UPDATED_AT.toISOString(),
    });
  });

  it('G8 answers 404 record for a record of another meeting', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceMeetingRecord.findFirst.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.updateMeetingRecord(txClient, MEETING_ID, RECORD_ID, {
        content: 'x',
        expectedUpdatedAt: UPDATED_AT.toISOString(),
        listingId: null,
        recordedOn: '2026-12-01',
      }),
    );

    expect(error.details).toEqual({ resource: 'record' });
    expect(tx.goodplaceMeetingRecord.findFirst).toHaveBeenCalledWith({
      select: { updatedAt: true },
      where: { id: RECORD_ID, meetingId: MEETING_ID },
    });
    expect(meetings.updateRecord).not.toHaveBeenCalled();
  });

  it('G8 compares the record updatedAt and passes listingId null to unlink', async () => {
    const { actions, meetings, txClient } = setup();
    const stale = await errorOf(() =>
      actions.updateMeetingRecord(txClient, MEETING_ID, RECORD_ID, {
        content: 'x',
        expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
        listingId: null,
        recordedOn: '2026-12-01',
      }),
    );
    const result = await actions.updateMeetingRecord(txClient, MEETING_ID, RECORD_ID, {
      content: 'x',
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      listingId: null,
      recordedOn: '2026-12-01',
    });

    expect(stale.code).toBe('STATE_CHANGED');
    expect(meetings.updateRecord).toHaveBeenCalledTimes(1);
    expect(meetings.updateRecord).toHaveBeenCalledWith(
      'M7K3FQ9A',
      RECORD_ID,
      { content: 'x', listingId: null, recordedOn: '2026-12-01' },
      txClient,
    );
    expect(result.data).toEqual({
      meetingId: MEETING_ID,
      recordId: RECORD_ID,
      updatedAt: RECORD_UPDATED_AT.toISOString(),
    });
  });

  it('G9 answers 404 listing for an unknown listing', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceListing.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.addMeetingListing(txClient, MEETING_ID, { listingId: LISTING_ID }),
    );

    expect(error.details).toEqual({ resource: 'listing' });
    expect(meetings.addListing).not.toHaveBeenCalled();
  });

  it('G9 reports added false for a listing already in the meeting', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceMeetingListing.findUnique.mockResolvedValueOnce({ listingId: LISTING_ID });

    const result = await actions.addMeetingListing(txClient, MEETING_ID, {
      listingId: LISTING_ID,
    });

    expect(meetings.addListing).toHaveBeenCalledWith('M7K3FQ9A', LISTING_ID, txClient);
    expect(result.data).toEqual({
      added: false,
      listingId: LISTING_ID,
      listingStatus: 'meeting',
      meetingId: MEETING_ID,
    });
  });

  it('G9 reports added true for a new link', async () => {
    const { actions, txClient } = setup();
    const result = await actions.addMeetingListing(txClient, MEETING_ID, {
      listingId: LISTING_ID,
    });

    expect(result.data.added).toBe(true);
  });

  it('G10 removes the link by meeting code and reports the listing status', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceListing.findUniqueOrThrow.mockResolvedValueOnce({ status: 'available' });

    const result = await actions.removeMeetingListing(txClient, MEETING_ID, LISTING_ID);

    expect(lockedTables(tx)[0]).toBe(`meetings:${MEETING_ID}`);
    expect(meetings.removeListing).toHaveBeenCalledWith('M7K3FQ9A', LISTING_ID, txClient);
    expect(result.data).toEqual({
      listingId: LISTING_ID,
      listingStatus: 'available',
      meetingId: MEETING_ID,
    });
  });

  it('G11 answers 409 with currentStatus when expectedStatus differs', async () => {
    const { actions, meetings, txClient } = setup();
    const error = await errorOf(() =>
      actions.stopMeeting(txClient, MEETING_ID, {
        expectedStatus: 'contract_cancelled',
        reason: '사유',
      }),
    );

    expect(error.code).toBe('STATE_CHANGED');
    expect(error.details).toEqual({ currentStatus: 'meeting' });
    expect(meetings.stop).not.toHaveBeenCalled();
  });

  it('G11 stops with the reason and reports the record it left', async () => {
    const { actions, meetings, txClient } = setup();
    const result = await actions.stopMeeting(txClient, MEETING_ID, {
      expectedStatus: 'meeting',
      reason: '고객 연락 두절',
    });

    expect(meetings.stop).toHaveBeenCalledWith('M7K3FQ9A', '고객 연락 두절', txClient);
    expect(result.data).toEqual({
      code: 'M7K3FQ9A',
      meetingId: MEETING_ID,
      recordId: RECORD_ID,
      status: 'stopped',
    });
  });

  it('G12 resumes a stopped meeting', async () => {
    const { actions, meetings, tx, txClient } = setup();
    tx.goodplaceMeeting.findUnique.mockResolvedValueOnce({
      code: 'M7K3FQ9A',
      id: MEETING_ID,
      status: 'stopped',
      updatedAt: UPDATED_AT,
    });

    const result = await actions.resumeMeeting(txClient, MEETING_ID, {
      expectedStatus: 'stopped',
      reason: '다시 연락 옴',
    });

    expect(meetings.resume).toHaveBeenCalledWith('M7K3FQ9A', '다시 연락 옴', txClient);
    expect(result.data).toMatchObject({ recordId: RECORD_ID, status: 'meeting' });
  });
});

describe('DandelionGoodplaceActions contracts', () => {
  const createInput = {
    ...CONTRACT_FIELDS,
    expectedMeetingStatus: 'meeting' as const,
    listingId: LISTING_ID,
    meetingId: MEETING_ID,
  };

  it('G13 answers 409 ALREADY_EXISTS when the meeting has an active contract', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceContract.findFirst.mockResolvedValueOnce({ id: CONTRACT_ID });

    const error = await errorOf(() => actions.createContract(txClient, createInput));

    expect(error.code).toBe('ALREADY_EXISTS');
    expect(error.details).toEqual({ contractId: CONTRACT_ID });
    expect(tx.goodplaceContract.findFirst).toHaveBeenCalledWith({
      select: { id: true },
      where: { meetingId: MEETING_ID, status: { in: ['contracting', 'completed'] } },
    });
    expect(contracts.create).not.toHaveBeenCalled();
  });

  it('G13 answers 409 STATE_CHANGED when expectedMeetingStatus differs', async () => {
    const { actions, contracts, txClient } = setup();
    const error = await errorOf(() =>
      actions.createContract(txClient, {
        ...createInput,
        expectedMeetingStatus: 'contract_cancelled',
      }),
    );

    expect(error.details).toEqual({ currentStatus: 'meeting' });
    expect(contracts.create).not.toHaveBeenCalled();
  });

  it('G13 answers 404 listing for an unknown listing', async () => {
    const { actions, tx, txClient } = setup();
    tx.goodplaceListing.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() => actions.createContract(txClient, createInput));

    expect(error.details).toEqual({ resource: 'listing' });
  });

  it('G13 creates the contract from the meeting code and reports the new statuses', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceListing.findUniqueOrThrow.mockResolvedValueOnce({ status: 'contracting' });

    const result = await actions.createContract(txClient, createInput);

    expect(lockedTables(tx)).toEqual([`meetings:${MEETING_ID}`]);
    expect(contracts.create).toHaveBeenCalledWith(
      { ...CONTRACT_FIELDS, listingId: LISTING_ID, meetingCode: 'M7K3FQ9A' },
      txClient,
    );
    expect(result).toEqual({
      data: {
        contractId: CONTRACT_ID,
        listingId: LISTING_ID,
        listingStatus: 'contracting',
        meetingId: MEETING_ID,
        meetingStatus: 'contracting',
        status: 'contracting',
      },
      targetId: CONTRACT_ID,
    });
  });

  it('locks the meeting before the contract (lock order)', async () => {
    const { actions, tx, txClient } = setup();
    await actions.updateContract(txClient, CONTRACT_ID, {
      ...CONTRACT_FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(lockedTables(tx)).toEqual([`meetings:${MEETING_ID}`, `contracts:${CONTRACT_ID}`]);
  });

  it('answers 404 contract for a missing contract', async () => {
    const { actions, tx, txClient } = setup();
    tx.goodplaceContract.findUnique.mockResolvedValueOnce(null);

    const error = await errorOf(() =>
      actions.changeContractStatus(txClient, CONTRACT_ID, {
        expectedStatus: 'contracting',
        status: 'completed',
      }),
    );

    expect(error.details).toEqual({ resource: 'contract' });
  });

  it('G14 answers 409 STATE_CHANGED with currentStatus for a contract that is not contracting', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceContract.findUniqueOrThrow.mockResolvedValueOnce({
      ...CONTRACT_ROW,
      status: 'completed',
    });

    const error = await errorOf(() =>
      actions.updateContract(txClient, CONTRACT_ID, {
        ...CONTRACT_FIELDS,
        expectedUpdatedAt: UPDATED_AT.toISOString(),
      }),
    );

    expect(error.code).toBe('STATE_CHANGED');
    expect(error.details).toEqual({ currentStatus: 'completed' });
    expect(contracts.update).not.toHaveBeenCalled();
  });

  it('G14 rejects a stale expectedUpdatedAt and passes only contract fields', async () => {
    const { actions, contracts, txClient } = setup();
    const stale = await errorOf(() =>
      actions.updateContract(txClient, CONTRACT_ID, {
        ...CONTRACT_FIELDS,
        expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    const result = await actions.updateContract(txClient, CONTRACT_ID, {
      ...CONTRACT_FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(stale.code).toBe('STATE_CHANGED');
    expect(contracts.update).toHaveBeenCalledWith(CONTRACT_ID, CONTRACT_FIELDS, txClient);
    expect(result.data).toEqual({
      contractId: CONTRACT_ID,
      status: 'contracting',
      updatedAt: '2026-12-01T03:00:00.000Z',
    });
  });

  it('G15 completes a contracting contract and reports completedAt', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceListing.findUniqueOrThrow.mockResolvedValueOnce({ status: 'contracted' });
    tx.goodplaceMeeting.findUniqueOrThrow.mockResolvedValueOnce({ status: 'contracted' });

    const result = await actions.changeContractStatus(txClient, CONTRACT_ID, {
      expectedStatus: 'contracting',
      status: 'completed',
    });

    expect(contracts.complete).toHaveBeenCalledWith(CONTRACT_ID, txClient);
    expect(result.data).toEqual({
      completedAt: '2026-12-01T04:00:00.000Z',
      contractId: CONTRACT_ID,
      listingId: LISTING_ID,
      listingStatus: 'contracted',
      meetingId: MEETING_ID,
      meetingStatus: 'contracted',
      status: 'completed',
    });
  });

  it('G15 answers 422 INVALID_TRANSITION for a completed contract', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceContract.findUniqueOrThrow.mockResolvedValueOnce({
      ...CONTRACT_ROW,
      status: 'completed',
    });

    const error = await errorOf(() =>
      actions.changeContractStatus(txClient, CONTRACT_ID, {
        expectedStatus: 'completed',
        status: 'completed',
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
    expect(error.details).toEqual({ currentStatus: 'completed' });
    expect(contracts.complete).not.toHaveBeenCalled();
  });

  it('G16 cancels a completed contract with the reason and reports the record', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceContract.findUniqueOrThrow.mockResolvedValueOnce({
      ...CONTRACT_ROW,
      status: 'completed',
    });

    const result = await actions.changeContractStatus(txClient, CONTRACT_ID, {
      expectedStatus: 'completed',
      reason: '임차인 사정',
      status: 'cancelled',
    });

    expect(contracts.cancel).toHaveBeenCalledWith(CONTRACT_ID, '임차인 사정', txClient);
    expect(result.data).toMatchObject({
      cancelledAt: '2026-12-01T04:00:00.000Z',
      recordId: RECORD_ID,
      status: 'cancelled',
    });
  });

  it('G16 answers 422 for an already cancelled contract and 409 for a wrong expectedStatus', async () => {
    const { actions, contracts, tx, txClient } = setup();
    tx.goodplaceContract.findUniqueOrThrow
      .mockResolvedValueOnce({ ...CONTRACT_ROW, status: 'cancelled' })
      .mockResolvedValueOnce({ ...CONTRACT_ROW, status: 'cancelled' });

    const invalid = await errorOf(() =>
      actions.changeContractStatus(txClient, CONTRACT_ID, {
        expectedStatus: 'cancelled',
        reason: 'x',
        status: 'cancelled',
      }),
    );
    const changed = await errorOf(() =>
      actions.changeContractStatus(txClient, CONTRACT_ID, {
        expectedStatus: 'contracting',
        reason: 'x',
        status: 'cancelled',
      }),
    );

    expect(invalid.code).toBe('INVALID_TRANSITION');
    expect(changed.code).toBe('STATE_CHANGED');
    expect(changed.details).toEqual({ currentStatus: 'cancelled' });
    expect(contracts.cancel).not.toHaveBeenCalled();
  });
});
