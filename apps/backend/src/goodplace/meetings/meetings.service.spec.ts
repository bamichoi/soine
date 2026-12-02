import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import {
  createFakeGoodplaceDb,
  type FakeContract,
  type FakeLink,
  type FakeListing,
  type FakeRecord,
  type FakeSchedule,
} from '../common/fake-goodplace-db.helper-spec';
import { pickScheduleTimes } from '../common/meeting-schedules';
import {
  buildMeetingSearch,
  GoodplaceMeetingsService,
  toBudget,
  toMeetingSchedules,
} from './meetings.service';

const CODE = 'K7K3FQ9A';

const FIELDS = {
  desiredBusiness: '카페',
  desiredFloor: '1층',
  desiredPyeongMax: 20,
  desiredPyeongMin: 15,
  desiredRent: 250,
  inflowSource: 'naver_land' as const,
  interestArea: '연남동',
  maxDeposit: 3000,
  maxPremium: 5000,
  meetAt: '2026-11-28T14:30:00+09:00',
  title: '연남동 카페 자리',
};

function listing(id: string, status = 'available'): FakeListing {
  return { clientName: '의뢰인', clientPhone: '01011112222', id, status };
}

function setup({
  meetingStatus = 'meeting',
  stoppedAt = null,
  listings = [listing('listing-a', 'meeting'), listing('listing-b')],
  links = [{ listingId: 'listing-a', meetingId: 'meeting-1' }],
  contracts = [],
  records = [],
  schedules = [],
}: {
  meetingStatus?: string;
  stoppedAt?: Date | null;
  listings?: FakeListing[];
  links?: FakeLink[];
  contracts?: FakeContract[];
  records?: FakeRecord[];
  schedules?: FakeSchedule[];
} = {}) {
  const fake = createFakeGoodplaceDb({
    contracts,
    links,
    listings,
    records,
    schedules,
    meetings: [
      {
        code: CODE,
        id: 'meeting-1',
        meetAt: schedules[0]?.meetAt,
        status: meetingStatus,
        stoppedAt,
      },
    ],
  });
  const service = new GoodplaceMeetingsService(fake.prisma);
  jest.spyOn(service, 'findByCode').mockResolvedValue({} as never);

  return { ...fake, service };
}

describe('buildMeetingSearch', () => {
  it('searches every field or only the chosen one', () => {
    expect(buildMeetingSearch('')).toEqual({});
    expect(buildMeetingSearch('연남', 'title')).toEqual({
      title: { contains: '연남', mode: 'insensitive' },
    });
    // 이름 검색어는 연락처 항목으로 찾을 수 없으므로 아무것도 맞지 않는다.
    expect(buildMeetingSearch('김', 'phone')).toEqual({ id: { in: [] } });
  });
});

describe('GoodplaceMeetingsService.create', () => {
  function createService(customer: unknown = { id: 'customer-1' }) {
    const meeting = { create: jest.fn(() => Promise.resolve({ code: CODE })) };
    const prisma = {
      goodplaceCustomer: { findUnique: jest.fn(() => Promise.resolve(customer)) },
      goodplaceMeeting: meeting,
    };
    const service = new GoodplaceMeetingsService(prisma as never);
    jest.spyOn(service, 'findByCode').mockResolvedValue({} as never);

    return { meeting, service };
  }

  it('creates a meeting with its first schedule and its first log on the Seoul date of the meeting', async () => {
    const { meeting, service } = createService();

    await service.create({
      ...FIELDS,
      content: '첫 미팅',
      customerCode: 'c7k3fq9a',
      meetAt: '2026-11-28T23:30:00+09:00',
    });

    expect(meeting.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{8}$/),
        customerId: 'customer-1',
        meetAt: new Date('2026-11-28T14:30:00.000Z'),
        records: {
          create: [
            { content: '첫 미팅', kind: 'note', recordedOn: new Date('2026-11-28T00:00:00.000Z') },
          ],
        },
        schedules: { create: [{ meetAt: new Date('2026-11-28T14:30:00.000Z') }] },
      }),
    });
  });

  it('creates a meeting from the required fields only, without a first record', async () => {
    const { meeting, service } = createService();

    await service.create({
      customerCode: 'C7K3FQ9A',
      meetAt: '2026-12-05T14:00:00+09:00',
      title: '연남동 카페 자리',
    });

    const { data } = (
      meeting.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0];
    expect(data).not.toHaveProperty('records');
    expect(data).toEqual(
      expect.objectContaining({
        desiredBusiness: null,
        desiredPyeongMax: null,
        desiredPyeongMin: null,
        inflowSource: null,
        inflowSourceDetail: null,
        interestArea: null,
        maxDeposit: null,
        schedules: { create: [{ meetAt: new Date('2026-12-05T05:00:00.000Z') }] },
        title: '연남동 카페 자리',
      }),
    );
  });

  it('accepts one side of the pyeong range', async () => {
    const { meeting, service } = createService();

    await service.create({
      customerCode: 'C7K3FQ9A',
      desiredPyeongMin: 15,
      meetAt: FIELDS.meetAt,
      title: '연남동',
    });

    const { data } = (
      meeting.create.mock.calls[0] as unknown as [{ data: Record<string, unknown> }]
    )[0];
    expect(String(data.desiredPyeongMin)).toBe('15');
    expect(data.desiredPyeongMax).toBeNull();
  });

  it('refuses an unknown customer and a reversed pyeong range', async () => {
    await expect(
      createService(null).service.create({ ...FIELDS, content: '내용', customerCode: 'ZZZZZZZZ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      createService().service.create({
        ...FIELDS,
        content: '내용',
        customerCode: 'C7K3FQ9A',
        desiredPyeongMin: 30,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('GoodplaceMeetingsService listings', () => {
  it('adds a listing and makes it meeting', async () => {
    const { db, listing: listingOf, service } = setup();

    await service.addListing('k7k3fq9a', 'listing-b');

    expect(db.links).toContainEqual({ listingId: 'listing-b', meetingId: 'meeting-1' });
    expect(listingOf('listing-b')?.status).toBe('meeting');
    expect(db.locks).toEqual(['meetings:meeting-1', 'listings:listing-b']);
  });

  it('refuses a listing that another customer is contracting', async () => {
    const {
      db,
      listing: listingOf,
      service,
    } = setup({
      contracts: [
        { id: 'other', listingId: 'listing-b', meetingId: 'meeting-2', status: 'contracting' },
      ],
      listings: [listing('listing-b', 'contracting')],
      links: [],
    });

    await expect(service.addListing(CODE, 'listing-b')).rejects.toBeInstanceOf(ConflictException);
    expect(db.links).not.toContainEqual({ listingId: 'listing-b', meetingId: 'meeting-1' });
    expect(listingOf('listing-b')?.status).toBe('contracting');
  });

  it('keeps an already added listing as is even when it is contracting', async () => {
    const { db, service } = setup({
      contracts: [
        { id: 'mine', listingId: 'listing-b', meetingId: 'meeting-1', status: 'contracting' },
      ],
      listings: [listing('listing-b', 'contracting')],
      links: [{ listingId: 'listing-b', meetingId: 'meeting-1' }],
    });

    await service.addListing(CODE, 'listing-b');

    expect(db.links.filter((link) => link.listingId === 'listing-b')).toHaveLength(1);
  });

  it('refuses a contracted or unknown listing', async () => {
    await expect(
      setup({ listings: [listing('listing-b', 'contracted')] }).service.addListing(
        CODE,
        'listing-b',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(setup().service.addListing(CODE, 'missing')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('removes only the link and makes the listing available again', async () => {
    const { db, listing: listingOf, service } = setup();

    await service.removeListing(CODE, 'listing-a');

    expect(db.links).toEqual([]);
    expect(listingOf('listing-a')?.status).toBe('available');
  });

  it('refuses to remove a listing with a contract in this meeting', async () => {
    const { db, service } = setup({
      contracts: [
        { id: 'contract-1', listingId: 'listing-a', meetingId: 'meeting-1', status: 'cancelled' },
      ],
    });

    await expect(service.removeListing(CODE, 'listing-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.links).toHaveLength(1);
  });

  it('returns 404 when the listing is not in the meeting or the meeting is unknown', async () => {
    await expect(setup().service.removeListing(CODE, 'listing-b')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(setup().service.removeListing('ZZZZZZZZ', 'listing-a')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('GoodplaceMeetingsService records', () => {
  const RECORD = { content: '현장 확인', recordedOn: '2026-11-28' };

  function withRecord(listingId: string | null) {
    return setup({
      records: [{ content: '처음 내용', id: 'record-1', listingId, meetingId: 'meeting-1' }],
    });
  }

  it('adds a record with or without a related meeting listing', async () => {
    const { db, service } = setup();

    await service.addRecord(CODE, { ...RECORD, listingId: 'listing-a' });
    await service.addRecord(CODE, RECORD);

    expect(db.records).toEqual([
      expect.objectContaining({ content: '현장 확인', kind: 'note', listingId: 'listing-a' }),
      expect.objectContaining({ content: '현장 확인', kind: 'note', listingId: null }),
    ]);
  });

  it('refuses a related listing that is not a meeting listing', async () => {
    const { db, service } = setup();

    await expect(
      service.addRecord(CODE, { ...RECORD, listingId: 'listing-b' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.records).toHaveLength(0);

    const edit = withRecord(null);
    await expect(
      edit.service.updateRecord(CODE, 'record-1', { ...RECORD, listingId: 'listing-b' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(edit.db.records[0]).toEqual(
      expect.objectContaining({ content: '처음 내용', listingId: null }),
    );
  });

  it('sets, keeps and clears the related listing when editing', async () => {
    const { db, service } = withRecord(null);

    await service.updateRecord(CODE, 'record-1', { ...RECORD, listingId: 'listing-a' });
    expect(db.records[0]).toEqual(
      expect.objectContaining({ content: '현장 확인', listingId: 'listing-a' }),
    );

    await service.updateRecord(CODE, 'record-1', { ...RECORD, content: '내용만 고침' });
    expect(db.records[0]).toEqual(
      expect.objectContaining({ content: '내용만 고침', listingId: 'listing-a' }),
    );

    await service.updateRecord(CODE, 'record-1', { ...RECORD, listingId: null });
    expect(db.records[0]).toEqual(expect.objectContaining({ listingId: null }));
  });

  it('keeps a related listing that was later removed from the meeting', async () => {
    const { db, service } = setup({
      records: [
        { content: '처음 내용', id: 'record-1', listingId: 'listing-b', meetingId: 'meeting-1' },
      ],
    });

    await service.updateRecord(CODE, 'record-1', { ...RECORD, listingId: 'listing-b' });

    expect(db.records[0]).toEqual(expect.objectContaining({ listingId: 'listing-b' }));
  });

  it('keeps record links when the listing is removed from the meeting', async () => {
    const { db, service } = withRecord('listing-a');

    await service.removeListing(CODE, 'listing-a');

    expect(db.links).toEqual([]);
    expect(db.records[0]).toEqual(expect.objectContaining({ listingId: 'listing-a' }));
  });

  it('returns 404 for a record of another meeting', async () => {
    await expect(setup().service.updateRecord(CODE, 'missing', RECORD)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('GoodplaceMeetingsService stop and resume', () => {
  it('stops a meeting with a reason and frees its listings', async () => {
    const { db, listing: listingOf, meeting, service } = setup();

    await service.stop(CODE, '고객 보류');

    expect(meeting('meeting-1')).toEqual(
      expect.objectContaining({ status: 'stopped', stoppedAt: expect.any(Date) }),
    );
    expect(db.records).toEqual([
      expect.objectContaining({ content: '고객 보류', kind: 'stopped', meetingId: 'meeting-1' }),
    ]);
    expect(listingOf('listing-a')?.status).toBe('available');
  });

  it('can stop after a cancelled contract', async () => {
    const { meeting, service } = setup({
      contracts: [
        { id: 'contract-1', listingId: 'listing-a', meetingId: 'meeting-1', status: 'cancelled' },
      ],
      meetingStatus: 'contract_cancelled',
    });

    await service.stop(CODE, '다른 곳 계약');

    expect(meeting('meeting-1')?.status).toBe('stopped');
  });

  it.each([
    'contracting',
    'contracted',
    'stopped',
  ])('refuses to stop a meeting in status %s', async (meetingStatus) => {
    const { db, service } = setup({ meetingStatus });

    await expect(service.stop(CODE, '사유')).rejects.toBeInstanceOf(ConflictException);
    expect(db.records).toHaveLength(0);
  });

  it('resumes a stopped meeting back to its contract status', async () => {
    const {
      db,
      listing: listingOf,
      meeting,
      service,
    } = setup({
      contracts: [
        { id: 'contract-1', listingId: 'listing-a', meetingId: 'meeting-1', status: 'cancelled' },
      ],
      listings: [listing('listing-a', 'available')],
      meetingStatus: 'stopped',
      stoppedAt: new Date('2026-11-20T00:00:00.000Z'),
    });

    await service.resume(CODE, '다시 찾기로 함');

    expect(meeting('meeting-1')).toEqual(
      expect.objectContaining({ status: 'contract_cancelled', stoppedAt: null }),
    );
    expect(db.records).toEqual([expect.objectContaining({ kind: 'resumed' })]);
    expect(listingOf('listing-a')?.status).toBe('meeting');
  });

  it('refuses to resume a meeting that is not stopped', async () => {
    await expect(setup().service.resume(CODE, '사유')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('meeting summary values', () => {
  it('computes the budget only when both deposit and premium are known', () => {
    expect(toBudget(3000, 5000)).toBe(8000);
    expect(toBudget(3000, 0)).toBe(3000);
    expect(toBudget(3000, null)).toBeNull();
    expect(toBudget(null, 5000)).toBeNull();
  });

  it('picks the next and the last meeting time around now', () => {
    const now = new Date('2026-12-05T05:00:00.000Z');
    const times = [
      new Date('2026-11-20T05:00:00.000Z'),
      new Date('2026-12-01T05:00:00.000Z'),
      // 지금과 같은 시각은 다음 미팅이다.
      new Date('2026-12-05T05:00:00.000Z'),
      new Date('2026-12-09T05:00:00.000Z'),
    ];

    expect(pickScheduleTimes(times, now)).toEqual({
      lastMeetAt: new Date('2026-12-01T05:00:00.000Z'),
      nextMeetAt: new Date('2026-12-05T05:00:00.000Z'),
    });
    expect(pickScheduleTimes([times[0]], now)).toEqual({
      lastMeetAt: times[0],
      nextMeetAt: null,
    });
  });

  it('numbers schedules in order', () => {
    const at = (iso: string) => ({
      id: iso,
      meetAt: new Date(iso),
      memo: null,
      updatedAt: new Date(iso),
    });

    expect(
      toMeetingSchedules([at('2026-11-20T05:00:00.000Z'), at('2026-12-09T05:00:00.000Z')]).map(
        (schedule) => schedule.sequence,
      ),
    ).toEqual([1, 2]);
  });
});

describe('GoodplaceMeetingsService.list', () => {
  function listService() {
    const findMany = jest.fn(() => Promise.resolve([]));
    const prisma = {
      $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
      goodplaceMeeting: { count: jest.fn(() => Promise.resolve(0)), findMany },
      goodplaceMeetingSchedule: { findMany: jest.fn(() => Promise.resolve([])) },
    };

    return { findMany, service: new GoodplaceMeetingsService(prisma as never) };
  }

  it.each(['asc', 'desc'] as const)('puts empty values last when sorting %s', async (order) => {
    const { findMany, service } = listService();

    await service.list({ order, sort: 'interestArea' });
    await service.list({ order, sort: 'desiredBusiness' });

    const orderBys = (findMany.mock.calls as unknown as [{ orderBy: unknown[] }][]).map(
      ([args]) => args.orderBy[0],
    );
    expect(orderBys).toEqual([
      { interestArea: { nulls: 'last', sort: order } },
      { desiredBusiness: { nulls: 'last', sort: order } },
    ]);
  });
});

describe('GoodplaceMeetingsService schedules', () => {
  const FIRST: FakeSchedule = {
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    id: 'schedule-1',
    meetAt: new Date('2026-11-28T05:30:00.000Z'),
    meetingId: 'meeting-1',
    memo: null,
  };
  const SECOND: FakeSchedule = {
    createdAt: new Date('2026-11-02T00:00:00.000Z'),
    id: 'schedule-2',
    meetAt: new Date('2026-12-09T05:00:00.000Z'),
    meetingId: 'meeting-1',
    memo: '연남동 매물 2곳',
  };

  it('adds a schedule and moves the first meeting time when it is earlier', async () => {
    const { db, meeting, service } = setup({ schedules: [FIRST] });

    await service.addSchedule(CODE, { meetAt: '2026-12-09T14:00:00+09:00', memo: '다음 미팅' });
    expect(meeting('meeting-1')?.meetAt).toEqual(FIRST.meetAt);

    await service.addSchedule(CODE, { meetAt: '2026-11-20T10:00:00+09:00' });
    expect(meeting('meeting-1')?.meetAt).toEqual(new Date('2026-11-20T01:00:00.000Z'));
    expect(db.schedules).toHaveLength(3);
    expect(db.schedules[1]).toEqual(expect.objectContaining({ memo: '다음 미팅' }));
    expect(db.locks).toEqual(['meetings:meeting-1', 'meetings:meeting-1']);
  });

  it('refuses a second schedule at the same time in the same meeting', async () => {
    const { db, service } = setup({ schedules: [FIRST] });

    await expect(
      service.addSchedule(CODE, { meetAt: '2026-11-28T14:30:00+09:00' }),
    ).rejects.toThrow('Meeting already has a schedule at this time');
    expect(db.schedules).toHaveLength(1);
  });

  it('refuses to add, update or remove schedules of a stopped meeting', async () => {
    const { db, service } = setup({ meetingStatus: 'stopped', schedules: [FIRST, SECOND] });

    await expect(
      service.addSchedule(CODE, { meetAt: '2026-12-20T14:00:00+09:00' }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.updateSchedule(CODE, 'schedule-2', { meetAt: '2026-12-20T14:00:00+09:00' }),
    ).rejects.toThrow('Meeting is stopped');
    await expect(service.removeSchedule(CODE, 'schedule-2')).rejects.toThrow('Meeting is stopped');
    expect(db.schedules).toHaveLength(2);
  });

  it('updates a schedule and keeps meetAt as the earliest schedule', async () => {
    const { db, meeting, service } = setup({ schedules: [FIRST, SECOND] });

    // 첫 일정을 두 번째보다 뒤로 옮기면 두 번째 일정이 첫 미팅이 된다.
    await service.updateSchedule(CODE, 'schedule-1', {
      meetAt: '2026-12-20T14:00:00+09:00',
      memo: null,
    });

    expect(meeting('meeting-1')?.meetAt).toEqual(SECOND.meetAt);
    expect(db.schedules[0]).toEqual(
      expect.objectContaining({ meetAt: new Date('2026-12-20T05:00:00.000Z'), memo: null }),
    );
  });

  it('allows moving a schedule to its own time and refuses another schedule time', async () => {
    const { service } = setup({ schedules: [FIRST, SECOND] });

    await expect(
      service.updateSchedule(CODE, 'schedule-2', { meetAt: '2026-12-09T14:00:00+09:00' }),
    ).resolves.toBeDefined();
    await expect(
      service.updateSchedule(CODE, 'schedule-2', { meetAt: '2026-11-28T14:30:00+09:00' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('removes any schedule but the last one and re-syncs the first meeting time', async () => {
    const { db, meeting, service } = setup({ schedules: [FIRST, SECOND] });

    await service.removeSchedule(CODE, 'schedule-1');

    expect(db.schedules.map((schedule) => schedule.id)).toEqual(['schedule-2']);
    expect(meeting('meeting-1')?.meetAt).toEqual(SECOND.meetAt);

    await expect(service.removeSchedule(CODE, 'schedule-2')).rejects.toThrow(
      'Cannot remove the only schedule',
    );
    expect(db.schedules).toHaveLength(1);
  });

  it('returns 404 for a schedule of another meeting', async () => {
    const { service } = setup({ schedules: [FIRST, { ...SECOND, meetingId: 'meeting-2' }] });

    await expect(service.removeSchedule(CODE, 'schedule-2')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.updateSchedule(CODE, 'schedule-2', { meetAt: '2026-12-20T14:00:00+09:00' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
