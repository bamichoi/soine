// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// 굿플레이스 G 작업 실제 DB 통합 시험 (ADR-0022 완화 전략 4, ADR-0020 D-17 A).
// 실제 PostgreSQL에서 잠금·한 트랜잭션·멱등 저장·롤백이 이어지는지 본다(가짜 Prisma 시험으로는 확인되지 않는다).
//
// DANDELION_INTEGRATION_DATABASE_URL이 있을 때만 돈다(없으면 건너뛴다). 마이그레이션을 적용한 버리는 DB를 가리켜야 한다
// (CI는 DB 마이그레이션 작업의 일회용 DB, 로컬은 따로 만든 DB). 시험은 무작위 연락처로 행을 만들고 끝나면 만든 업무 행을 지운다.
// 멱등·감사 로그 행은 남는다(무작위 멱등 키라 다음 실행과 겹치지 않는다).
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppValidationPipe } from '../../../common/validation-pipe';
import { GoodplaceMeetingsService } from '../../../goodplace/meetings/meetings.service';
import { PrismaModule } from '../../../prisma/prisma.module';
import { PrismaService } from '../../../prisma/prisma.service';
import { DandelionModule } from '../dandelion.module';
import { loadDandelionKeyConfig } from '../dandelion-keys';
import { DandelionRateLimiter } from '../dandelion-rate-limiter';
import { formatSignatureHeader, sha256Hex } from '../dandelion-signature';
import { DANDELION_KEY_CONFIG, DANDELION_RATE_LIMITER } from '../dandelion-signature.guard';

const DATABASE_URL = process.env.DANDELION_INTEGRATION_DATABASE_URL;
const describeWithDatabase = DATABASE_URL ? describe : describe.skip;

// 가짜 비밀(hex 64자). 이 시험 안에서만 쓴다.
const GOODPLACE_SECRET = '7'.repeat(64);
const V1 = '/integrations/dandelion/v1';

function randomPhone(): string {
  return `010${String(randomBytes(4).readUInt32BE() % 100_000_000).padStart(8, '0')}`;
}

function newKey(): string {
  return `it-${randomUUID()}`;
}

function headers(method: string, path: string, body: string, idempotencyKey: string) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const result: Record<string, string> = {
    'Idempotency-Key': idempotencyKey,
    'X-Dandelion-Key-Id': 'dnd-goodplace-01',
    'X-Dandelion-Signature': formatSignatureHeader(GOODPLACE_SECRET, {
      bodySha256: sha256Hex(body),
      idempotencyKey,
      method,
      pathWithQuery: path,
      timestamp,
    }),
    'X-Dandelion-Timestamp': timestamp,
  };

  if (body) {
    result['Content-Type'] = 'application/json';
  }

  return result;
}

const LISTING_FIELDS = {
  address: '서울 마포구 통합시험',
  areaM2: 33.06,
  clientName: '이의뢰',
  deposit: 3000,
  floor: '1층',
  premium: 5000,
  rent: 200,
};

const MEETING_FIELDS = {
  desiredBusiness: '카페',
  desiredFloor: '1층',
  desiredPyeongMax: 20,
  desiredPyeongMin: 10,
  desiredRent: 200,
  inflowSource: 'naver_land',
  interestArea: '합정',
  maxDeposit: 3000,
  maxPremium: 5000,
  meetAt: '2026-12-01T10:00:00+09:00',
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

describeWithDatabase('dandelion goodplace with a real database (ADR-0022)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let write: jest.SpyInstance;
  let previousDatabaseUrl: string | undefined;
  const adminId = randomUUID();
  const created = {
    contracts: [] as string[],
    customers: [] as string[],
    listings: [] as string[],
    meetings: [] as string[],
  };

  function send(
    method: 'post' | 'put' | 'delete',
    path: string,
    payload: Record<string, unknown> | null,
    idempotencyKey = newKey(),
  ) {
    const full = `${V1}${path}`;
    const body = payload ? JSON.stringify({ actor: { id: adminId }, ...payload }) : '';
    const call = request(app.getHttpServer())
      [method](full)
      .set(headers(method.toUpperCase(), full, body, idempotencyKey));

    return body ? call.send(body) : call;
  }

  async function createCustomer() {
    const response = await send('post', '/goodplace/customers', {
      name: '통합시험 고객',
      phone: randomPhone(),
    }).expect(201);
    created.customers.push(response.body.data.customerId);
    return response.body.data as { customerId: string; code: string; updatedAt: string };
  }

  async function createListing() {
    const response = await send('post', '/goodplace/listings', {
      ...LISTING_FIELDS,
      clientPhone: randomPhone(),
      name: `통합시험 매물 ${randomUUID().slice(0, 8)}`,
    }).expect(201);
    created.listings.push(response.body.data.listingId);
    return response.body.data as { listingId: string; status: string };
  }

  async function createMeeting(customerId: string) {
    const response = await send('post', '/goodplace/meetings', {
      ...MEETING_FIELDS,
      content: '첫 미팅 메모',
      customerId,
      title: '통합시험 미팅',
    }).expect(201);
    created.meetings.push(response.body.data.meetingId);
    return response.body.data as {
      meetingId: string;
      recordId: string;
      scheduleId: string;
      status: string;
      updatedAt: string;
    };
  }

  beforeAll(async () => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = DATABASE_URL;

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, DandelionModule],
      providers: [
        {
          provide: APP_PIPE,
          useValue: new AppValidationPipe({
            forbidNonWhitelisted: true,
            transform: true,
            whitelist: true,
          }),
        },
      ],
    })
      .overrideProvider(DANDELION_KEY_CONFIG)
      .useValue(loadDandelionKeyConfig({ DANDELION_HMAC_DND_GOODPLACE_01: GOODPLACE_SECRET }))
      .overrideProvider(DANDELION_RATE_LIMITER)
      .useValue(new DandelionRateLimiter(Date.now, 6000, 1000))
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
    prisma = app.get(PrismaService);

    // 실행자(actor): 굿플레이스 권한이 있는 시험용 직원
    await prisma.admin.create({
      data: {
        email: `dandelion-it-${adminId}@example.invalid`,
        id: adminId,
        name: '통합시험 직원',
        passwordHash: 'not-a-real-hash',
        services: { create: [{ service: 'goodplace' }] },
      },
    });
  });

  afterAll(async () => {
    if (prisma) {
      // 시험이 만든 업무 행만 지운다(계약 → 미팅의 기록·일정·미팅 매물 → 미팅 → 매물 → 고객 → 직원).
      const meetingIds = created.meetings;
      await prisma.goodplaceContract.deleteMany({ where: { meetingId: { in: meetingIds } } });
      await prisma.goodplaceMeetingRecord.deleteMany({ where: { meetingId: { in: meetingIds } } });
      await prisma.goodplaceMeetingSchedule.deleteMany({
        where: { meetingId: { in: meetingIds } },
      });
      await prisma.goodplaceMeetingListing.deleteMany({ where: { meetingId: { in: meetingIds } } });
      await prisma.goodplaceMeeting.deleteMany({ where: { id: { in: meetingIds } } });
      await prisma.goodplaceListing.deleteMany({ where: { id: { in: created.listings } } });
      await prisma.goodplaceCustomer.deleteMany({ where: { id: { in: created.customers } } });
      await prisma.admin.deleteMany({ where: { id: adminId } });
    }

    await app?.close();
    process.env.DATABASE_URL = previousDatabaseUrl;
    write.mockRestore();
  });

  it('runs a customer → meeting → contract → complete → cancel case and audits every step', async () => {
    const customer = await createCustomer();
    const listing = await createListing();
    const meeting = await createMeeting(customer.customerId);

    expect(listing.status).toBe('available');
    expect(meeting.status).toBe('meeting');

    // G9 미팅 매물 더하기 → 매물은 미팅중
    const added = await send('post', `/goodplace/meetings/${meeting.meetingId}/listings`, {
      listingId: listing.listingId,
    }).expect(200);
    expect(added.body.data).toEqual({
      added: true,
      listingId: listing.listingId,
      listingStatus: 'meeting',
      meetingId: meeting.meetingId,
    });

    // G13 계약 진행
    const contract = await send('post', '/goodplace/contracts', {
      ...CONTRACT_FIELDS,
      expectedMeetingStatus: 'meeting',
      listingId: listing.listingId,
      meetingId: meeting.meetingId,
    }).expect(201);
    const contractId = contract.body.data.contractId as string;
    created.contracts.push(contractId);
    expect(contract.body.data).toEqual({
      contractId,
      listingId: listing.listingId,
      listingStatus: 'contracting',
      meetingId: meeting.meetingId,
      meetingStatus: 'contracting',
      status: 'contracting',
    });

    // 임대인은 매물 의뢰인에서 복사됐다.
    const stored = await prisma.goodplaceContract.findUniqueOrThrow({ where: { id: contractId } });
    expect(stored.landlordName).toBe('이의뢰');

    // G15 계약완료 → G16 완료 뒤 취소
    const completed = await send('post', `/goodplace/contracts/${contractId}/status`, {
      expectedStatus: 'contracting',
      status: 'completed',
    }).expect(200);
    expect(completed.body.data).toMatchObject({
      listingStatus: 'contracted',
      meetingStatus: 'contracted',
      status: 'completed',
    });

    const cancelled = await send('post', `/goodplace/contracts/${contractId}/status`, {
      expectedStatus: 'completed',
      reason: '임차인 사정',
      status: 'cancelled',
    }).expect(200);
    expect(cancelled.body.data).toMatchObject({
      meetingStatus: 'contract_cancelled',
      status: 'cancelled',
    });

    const record = await prisma.goodplaceMeetingRecord.findUniqueOrThrow({
      where: { id: cancelled.body.data.recordId },
    });
    expect(record).toMatchObject({
      content: '[계약완료 뒤 취소] 임차인 사정',
      kind: 'contract_cancelled',
    });

    const audits = await prisma.dandelionAuditLog.findMany({
      orderBy: { createdAt: 'asc' },
      where: { actorId: adminId, targetId: { in: [contractId, meeting.meetingId] } },
    });
    expect(audits.map((audit) => `${audit.action} ${audit.targetType} ${audit.service}`)).toEqual([
      'meeting.create meeting goodplace',
      'meeting.listing.add meeting goodplace',
      'contract.create contract goodplace',
      'contract.complete contract goodplace',
      'contract.cancel contract goodplace',
    ]);
    expect(audits.every((audit) => audit.actorName === '통합시험 직원')).toBe(true);
  });

  it('replays the stored answer for the same key without writing again', async () => {
    const customer = await createCustomer();
    const key = newKey();
    const path = `/goodplace/customers/${customer.customerId}`;
    const payload = {
      expectedUpdatedAt: customer.updatedAt,
      memo: '재전송 시험',
      name: '통합시험 고객',
      phone: randomPhone(),
    };

    const first = await send('put', path, payload, key).expect(200);
    const after = await prisma.goodplaceCustomer.findUniqueOrThrow({
      where: { id: customer.customerId },
    });
    const replay = await send('put', path, payload, key).expect(200);
    const again = await prisma.goodplaceCustomer.findUniqueOrThrow({
      where: { id: customer.customerId },
    });

    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(first.body);
    expect(again.updatedAt.getTime()).toBe(after.updatedAt.getTime());

    // 같은 키에 다른 본문은 422
    const mismatch = await send('put', path, { ...payload, memo: '다른 본문' }, key).expect(422);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('answers 409 ALREADY_EXISTS for a known phone and keeps a single customer', async () => {
    const phone = randomPhone();
    const first = await send('post', '/goodplace/customers', { name: '하나', phone }).expect(201);
    created.customers.push(first.body.data.customerId);

    const duplicate = await send('post', '/goodplace/customers', { name: '둘', phone }).expect(409);

    expect(duplicate.body.error).toMatchObject({
      code: 'ALREADY_EXISTS',
      details: { customerId: first.body.data.customerId },
    });
    expect(await prisma.goodplaceCustomer.count({ where: { phone } })).toBe(1);
  });

  it('rolls back a failed contract start: no link, no contract, and the failure is replayed', async () => {
    const customer = await createCustomer();
    const listing = await createListing();
    const busy = await createMeeting(customer.customerId);
    const other = await createMeeting(customer.customerId);

    // 다른 미팅에서 이 매물로 계약을 진행해 매물을 계약중으로 만든다.
    const first = await send('post', '/goodplace/contracts', {
      ...CONTRACT_FIELDS,
      expectedMeetingStatus: 'meeting',
      listingId: listing.listingId,
      meetingId: busy.meetingId,
    }).expect(201);
    created.contracts.push(first.body.data.contractId);

    const key = newKey();
    const payload = {
      ...CONTRACT_FIELDS,
      expectedMeetingStatus: 'meeting',
      listingId: listing.listingId,
      meetingId: other.meetingId,
    };
    const failed = await send('post', '/goodplace/contracts', payload, key).expect(409);
    const replayed = await send('post', '/goodplace/contracts', payload, key).expect(409);

    expect(failed.body.error.code).toBe('STATE_CHANGED');
    expect(replayed.headers['idempotent-replayed']).toBe('true');
    expect(replayed.body).toEqual(failed.body);
    expect(
      await prisma.goodplaceMeetingListing.count({ where: { meetingId: other.meetingId } }),
    ).toBe(0);
    expect(await prisma.goodplaceContract.count({ where: { meetingId: other.meetingId } })).toBe(0);
  });

  it('rolls back everything when the request fails after writing, and the same key succeeds later', async () => {
    const customer = await createCustomer();
    const meetings = app.get(GoodplaceMeetingsService);
    // 미팅 행과 첫 기록을 쓴 뒤 응답을 만들다 실패하게 한다.
    const spy = jest
      .spyOn(meetings, 'findByCode')
      .mockRejectedValueOnce(new Error('simulated failure after write'));
    const key = newKey();
    const payload = {
      ...MEETING_FIELDS,
      content: '롤백 시험',
      customerId: customer.customerId,
      title: '롤백 시험 미팅',
    };

    const failed = await send('post', '/goodplace/meetings', payload, key).expect(500);
    expect(failed.body.error.code).toBe('INTERNAL_ERROR');
    expect(spy).toHaveBeenCalled();
    expect(
      await prisma.goodplaceMeeting.count({ where: { customerId: customer.customerId } }),
    ).toBe(0);
    expect(
      await prisma.dandelionIdempotencyRecord.count({
        where: { idempotencyKey: key, keyId: 'dnd-goodplace-01' },
      }),
    ).toBe(0);

    spy.mockRestore();
    const retried = await send('post', '/goodplace/meetings', payload, key).expect(201);
    created.meetings.push(retried.body.data.meetingId);
    expect(retried.headers['idempotent-replayed']).toBeUndefined();
    expect(
      await prisma.goodplaceMeeting.count({ where: { customerId: customer.customerId } }),
    ).toBe(1);
  });

  it('G10 deletes only the link row and G9 can add it back', async () => {
    const customer = await createCustomer();
    const listing = await createListing();
    const meeting = await createMeeting(customer.customerId);
    const path = `/goodplace/meetings/${meeting.meetingId}/listings`;

    await send('post', path, { listingId: listing.listingId }).expect(200);
    const removed = await send('delete', `${path}/${listing.listingId}`, null).expect(200);
    const again = await send('delete', `${path}/${listing.listingId}`, null).expect(404);

    expect(removed.body.data).toEqual({
      listingId: listing.listingId,
      listingStatus: 'available',
      meetingId: meeting.meetingId,
    });
    expect(again.body.error.details).toEqual({ resource: 'meetingListing' });
    expect(await prisma.goodplaceListing.count({ where: { id: listing.listingId } })).toBe(1);

    const readded = await send('post', path, { listingId: listing.listingId }).expect(200);
    expect(readded.body.data.added).toBe(true);
  });

  // ADR-0026: 미팅 일정(G5 첫 일정, G17·G18, G6 호환)과 첫 미팅 일시(meetAt) 맞추기
  it('keeps meetAt as the earliest schedule through G5, G17, G18 and G6', async () => {
    const customer = await createCustomer();
    const meeting = await createMeeting(customer.customerId);
    const firstAt = new Date(MEETING_FIELDS.meetAt);
    const meetAtOf = async () =>
      (
        await prisma.goodplaceMeeting.findUniqueOrThrow({
          select: { meetAt: true },
          where: { id: meeting.meetingId },
        })
      ).meetAt.toISOString();

    expect(
      await prisma.goodplaceMeetingSchedule.findMany({
        select: { id: true, meetAt: true },
        where: { meetingId: meeting.meetingId },
      }),
    ).toEqual([{ id: meeting.scheduleId, meetAt: firstAt }]);

    // G17 다음 미팅 → 첫 미팅 일시는 그대로
    const path = `/goodplace/meetings/${meeting.meetingId}/schedules`;
    const next = await send('post', path, {
      meetAt: '2026-12-09T14:00:00+09:00',
      memo: '연남동 2곳',
    }).expect(201);
    expect(next.body.data).toMatchObject({
      meetAt: '2026-12-09T05:00:00.000Z',
      meetingId: meeting.meetingId,
    });
    expect(await meetAtOf()).toBe(firstAt.toISOString());

    // 같은 시각은 409 ALREADY_EXISTS, 일정은 늘지 않는다.
    const duplicate = await send('post', path, {
      meetAt: '2026-12-09T14:00:00+09:00',
      memo: null,
    }).expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');
    expect(
      await prisma.goodplaceMeetingSchedule.count({ where: { meetingId: meeting.meetingId } }),
    ).toBe(2);

    // G18로 두 번째 일정을 첫 일정보다 앞으로 → 첫 미팅 일시가 바뀐다. 낡은 updatedAt은 409.
    const schedulePath = `${path}/${next.body.data.scheduleId}`;
    await send('put', schedulePath, {
      expectedUpdatedAt: next.body.data.updatedAt,
      meetAt: '2026-11-25T10:00:00+09:00',
      memo: null,
    }).expect(200);
    expect(await meetAtOf()).toBe('2026-11-25T01:00:00.000Z');
    const stale = await send('put', schedulePath, {
      expectedUpdatedAt: next.body.data.updatedAt,
      meetAt: '2026-11-26T10:00:00+09:00',
      memo: null,
    }).expect(409);
    expect(stale.body.error.code).toBe('STATE_CHANGED');

    // G6: 선택 항목을 null로 비우고, 다른 meetAt이면 첫 일정 시각을 그 값으로 고친다.
    const current = await prisma.goodplaceMeeting.findUniqueOrThrow({
      select: { updatedAt: true },
      where: { id: meeting.meetingId },
    });
    await send('put', `/goodplace/meetings/${meeting.meetingId}`, {
      ...MEETING_FIELDS,
      desiredBusiness: null,
      desiredFloor: null,
      desiredPyeongMax: null,
      desiredPyeongMin: null,
      desiredRent: null,
      expectedUpdatedAt: current.updatedAt.toISOString(),
      inflowSource: null,
      inflowSourceDetail: null,
      interestArea: null,
      maxDeposit: null,
      maxPremium: null,
      meetAt: '2026-11-20T10:00:00+09:00',
      title: '통합시험 미팅',
    }).expect(200);
    const cleared = await prisma.goodplaceMeeting.findUniqueOrThrow({
      where: { id: meeting.meetingId },
    });
    expect(cleared).toMatchObject({ inflowSource: null, interestArea: null, maxDeposit: null });
    expect(cleared.meetAt.toISOString()).toBe('2026-11-20T01:00:00.000Z');
  });

  it('creates a meeting from the required fields only, with a schedule and without a record', async () => {
    const customer = await createCustomer();
    const response = await send('post', '/goodplace/meetings', {
      customerId: customer.customerId,
      meetAt: '2026-12-05T14:00:00+09:00',
      title: '필수만 넣은 미팅',
    }).expect(201);
    created.meetings.push(response.body.data.meetingId);

    expect(response.body.data.recordId).toBeNull();
    expect(
      await prisma.goodplaceMeetingRecord.count({
        where: { meetingId: response.body.data.meetingId },
      }),
    ).toBe(0);
    expect(
      await prisma.goodplaceMeetingSchedule.count({
        where: { meetingId: response.body.data.meetingId },
      }),
    ).toBe(1);
  });
});
