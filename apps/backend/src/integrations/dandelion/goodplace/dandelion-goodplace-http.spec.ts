// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// 굿플레이스 G1~G16 HTTP 흐름 시험(가짜 Prisma, 업무 동작은 가짜). 서비스 키 구분, actor, DTO 검증(키 필수),
// 빈 본문 DELETE, 감사 로그 동작 이름이 실제로 이어지는지 본다. 업무 동작은 dandelion-goodplace.actions.spec.ts,
// 실제 DB 동작(잠금, 롤백)은 dandelion-goodplace.integration.spec.ts가 본다.
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppValidationPipe } from '../../../common/validation-pipe';
import { PrismaService } from '../../../prisma/prisma.service';
import { DandelionModule } from '../dandelion.module';
import { DandelionError } from '../dandelion-errors';
import { loadDandelionKeyConfig } from '../dandelion-keys';
import { formatSignatureHeader, sha256Hex } from '../dandelion-signature';
import { DandelionRateLimiter } from '../dandelion-rate-limiter';
import { DANDELION_KEY_CONFIG, DANDELION_RATE_LIMITER } from '../dandelion-signature.guard';
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

// 가짜 비밀(hex 64자)
const CHOIDOLSANG_SECRET = '5'.repeat(64);
const GOODPLACE_SECRET = '6'.repeat(64);
const GOODPLACE_ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHOIDOLSANG_ADMIN_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const RUN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTION_REQUEST_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const LISTING_ID = '22222222-2222-4222-8222-222222222222';
const MEETING_ID = '33333333-3333-4333-8333-333333333333';
const CONTRACT_ID = '44444444-4444-4444-8444-444444444444';
const RECORD_ID = '55555555-5555-4555-8555-555555555555';
const SCHEDULE_ID = '66666666-6666-4666-8666-666666666666';
const UPDATED_AT = '2026-12-01T01:02:03.123Z';
const V1 = '/integrations/dandelion/v1';
const GOODPLACE_KEY = { keyId: 'dnd-goodplace-01', secret: GOODPLACE_SECRET };
const CHOIDOLSANG_KEY = { keyId: 'dnd-choidolsang-01', secret: CHOIDOLSANG_SECRET };

const LISTING_FIELDS = {
  address: '서울 마포구',
  areaM2: 33.06,
  clientName: '이의뢰',
  clientPhone: '010-9876-5432',
  deposit: 3000,
  floor: '1층',
  name: '합정 1층',
  premium: 5000,
  rent: 200,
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

function createFakePrisma() {
  const tx = {
    $queryRaw: jest.fn(() => Promise.resolve([{ locked: true }])),
    dandelionAuditLog: { create: jest.fn(() => Promise.resolve({})) },
    dandelionIdempotencyRecord: {
      create: jest.fn(() => Promise.resolve({})),
      findUnique: jest.fn(() => Promise.resolve(null)),
    },
  };

  return {
    $executeRaw: jest.fn(() => Promise.resolve(0)),
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    // 굿플레이스 권한은 GOODPLACE_ADMIN_ID만, CHOIDOLSANG_ADMIN_ID는 초이돌상 권한만 있다.
    adminServiceAccess: {
      findUnique: jest.fn(
        ({ where }: { where: { adminId_service: { adminId: string; service: string } } }) => {
          const { adminId, service } = where.adminId_service;
          const allowed =
            (adminId === GOODPLACE_ADMIN_ID && service === 'goodplace') ||
            (adminId === CHOIDOLSANG_ADMIN_ID && service === 'choidolsang');
          return Promise.resolve(allowed ? { admin: { name: '김굿플' } } : null);
        },
      ),
    },
    dandelionAuditLog: { create: jest.fn(() => Promise.resolve({})) },
    dandelionIdempotencyRecord: { createMany: jest.fn(() => Promise.resolve({ count: 1 })) },
    tx,
  };
}

const prisma = createFakePrisma();

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

const ok = (data: Record<string, unknown>, targetId?: string) => () =>
  Promise.resolve({ data, targetId });

const actions = {
  addMeetingListing: jest.fn(ok({ added: true })),
  addMeetingRecord: jest.fn(ok({ recordId: RECORD_ID })),
  changeContractStatus: jest.fn(ok({ contractId: CONTRACT_ID })),
  createContract: jest.fn(ok({ contractId: CONTRACT_ID }, CONTRACT_ID)),
  createCustomer: jest.fn(
    ok({ code: 'C7K3FQ9A', customerId: CUSTOMER_ID, updatedAt: UPDATED_AT }, CUSTOMER_ID),
  ),
  createListing: jest.fn(ok({ listingId: LISTING_ID }, LISTING_ID)),
  createMeeting: jest.fn(ok({ meetingId: MEETING_ID }, MEETING_ID)),
  removeMeetingListing: jest.fn(ok({ listingId: LISTING_ID, listingStatus: 'available' })),
  resumeMeeting: jest.fn(ok({ meetingId: MEETING_ID })),
  stopMeeting: jest.fn(ok({ meetingId: MEETING_ID })),
  updateContract: jest.fn(ok({ contractId: CONTRACT_ID })),
  updateCustomer: jest.fn(ok({ customerId: CUSTOMER_ID })),
  updateListing: jest.fn(ok({ listingId: LISTING_ID })),
  updateMeeting: jest.fn(ok({ meetingId: MEETING_ID })),
  updateMeetingRecord: jest.fn(ok({ recordId: RECORD_ID })),
  addMeetingSchedule: jest.fn(ok({ meetingId: MEETING_ID, scheduleId: SCHEDULE_ID })),
  updateMeetingSchedule: jest.fn(ok({ meetingId: MEETING_ID, scheduleId: SCHEDULE_ID })),
};

let sequence = 0;

function signed(method: string, path: string, body = '', key = GOODPLACE_KEY) {
  sequence += 1;
  const idempotencyKey = `gp-key-${String(sequence).padStart(4, '0')}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = {
    'Idempotency-Key': idempotencyKey,
    'X-Dandelion-Key-Id': key.keyId,
    'X-Dandelion-Signature': formatSignatureHeader(key.secret, {
      bodySha256: sha256Hex(body),
      idempotencyKey,
      method,
      pathWithQuery: path,
      timestamp,
    }),
    'X-Dandelion-Timestamp': timestamp,
  };

  if (body) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}

type Method = 'post' | 'put' | 'delete';

/** G1~G18 경로와 형식이 맞는 본문 (G17·G18은 뒤에 붙여 앞 번호가 그대로다) */
const ROUTES: [string, Method, string, Record<string, unknown> | null][] = [
  ['G1', 'post', '/goodplace/customers', { name: '김고객', phone: '010-1234-5678' }],
  [
    'G2',
    'put',
    `/goodplace/customers/${CUSTOMER_ID}`,
    { expectedUpdatedAt: UPDATED_AT, memo: null, name: '김고객', phone: '01012345678' },
  ],
  ['G3', 'post', '/goodplace/listings', LISTING_FIELDS],
  [
    'G4',
    'put',
    `/goodplace/listings/${LISTING_ID}`,
    {
      ...LISTING_FIELDS,
      expectedUpdatedAt: UPDATED_AT,
      features: null,
      hasParking: null,
      restroomCount: null,
    },
  ],
  [
    'G5',
    'post',
    '/goodplace/meetings',
    {
      content: '첫 미팅',
      customerId: CUSTOMER_ID,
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
      title: '합정 카페',
    },
  ],
  [
    'G6',
    'put',
    `/goodplace/meetings/${MEETING_ID}`,
    {
      desiredBusiness: '카페',
      desiredFloor: '1층',
      desiredPyeongMax: 20,
      desiredPyeongMin: 10,
      desiredRent: 200,
      expectedUpdatedAt: UPDATED_AT,
      inflowSource: 'other',
      inflowSourceDetail: '지인 소개',
      interestArea: '합정',
      maxDeposit: 3000,
      maxPremium: 5000,
      meetAt: '2026-12-01T10:00:00+09:00',
      title: '합정 카페',
    },
  ],
  [
    'G7',
    'post',
    `/goodplace/meetings/${MEETING_ID}/records`,
    { content: '메모', recordedOn: '2026-12-01' },
  ],
  [
    'G8',
    'put',
    `/goodplace/meetings/${MEETING_ID}/records/${RECORD_ID}`,
    { content: '메모', expectedUpdatedAt: UPDATED_AT, listingId: null, recordedOn: '2026-12-01' },
  ],
  ['G9', 'post', `/goodplace/meetings/${MEETING_ID}/listings`, { listingId: LISTING_ID }],
  ['G10', 'delete', `/goodplace/meetings/${MEETING_ID}/listings/${LISTING_ID}`, null],
  [
    'G11',
    'post',
    `/goodplace/meetings/${MEETING_ID}/stop`,
    { expectedStatus: 'meeting', reason: '연락 두절' },
  ],
  [
    'G12',
    'post',
    `/goodplace/meetings/${MEETING_ID}/resume`,
    { expectedStatus: 'stopped', reason: '다시 연락' },
  ],
  [
    'G13',
    'post',
    '/goodplace/contracts',
    {
      ...CONTRACT_FIELDS,
      expectedMeetingStatus: 'meeting',
      listingId: LISTING_ID,
      meetingId: MEETING_ID,
    },
  ],
  [
    'G14',
    'put',
    `/goodplace/contracts/${CONTRACT_ID}`,
    { ...CONTRACT_FIELDS, expectedUpdatedAt: UPDATED_AT },
  ],
  [
    'G15',
    'post',
    `/goodplace/contracts/${CONTRACT_ID}/status`,
    { expectedStatus: 'contracting', status: 'completed' },
  ],
  [
    'G16',
    'post',
    `/goodplace/contracts/${CONTRACT_ID}/status`,
    { expectedStatus: 'completed', reason: '임차인 사정', status: 'cancelled' },
  ],
  [
    'G17',
    'post',
    `/goodplace/meetings/${MEETING_ID}/schedules`,
    { meetAt: '2026-12-09T14:00:00+09:00', memo: null },
  ],
  [
    'G18',
    'put',
    `/goodplace/meetings/${MEETING_ID}/schedules/${SCHEDULE_ID}`,
    { expectedUpdatedAt: UPDATED_AT, meetAt: '2026-12-09T14:00:00+09:00', memo: '연남동 2곳' },
  ],
];

describe('dandelion goodplace HTTP flow (ADR-0022)', () => {
  let app: INestApplication;
  let write: jest.SpyInstance;

  function send(method: Method, path: string, body: string, key = GOODPLACE_KEY) {
    const full = `${V1}${path}`;
    const call = request(app.getHttpServer())
      [method](full)
      .set(signed(method.toUpperCase(), full, body, key));

    return body ? call.send(body) : call;
  }

  beforeAll(async () => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const moduleRef = await Test.createTestingModule({
      imports: [FakePrismaModule, DandelionModule],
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
      .useValue(
        loadDandelionKeyConfig({
          DANDELION_HMAC_DND_CHOIDOLSANG_01: CHOIDOLSANG_SECRET,
          DANDELION_HMAC_DND_GOODPLACE_01: GOODPLACE_SECRET,
        }),
      )
      // 이 시험은 한 키로 수십 건을 보내므로 키별 한도(한 번에 20건)를 넉넉히 둔다. 한도 자체는 따로 시험한다.
      .overrideProvider(DANDELION_RATE_LIMITER)
      .useValue(new DandelionRateLimiter(Date.now, 6000, 1000))
      .overrideProvider(DandelionGoodplaceActions)
      .useValue(actions)
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    write.mockRestore();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each(
    ROUTES,
  )('%s answers 403 service_not_allowed to a choidolsang key', async (_g, method, path, body) => {
    const response = await send(
      method,
      path,
      body ? JSON.stringify(body) : '',
      CHOIDOLSANG_KEY,
    ).expect(403);

    expect(response.body.error).toEqual({
      code: 'FORBIDDEN',
      details: { reason: 'service_not_allowed' },
      message: '이 작업을 할 권한이 없습니다.',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    for (const run of Object.values(actions)) {
      expect(run).not.toHaveBeenCalled();
    }
  });

  it.each(
    ROUTES,
  )('%s passes a valid body from a goodplace key to the action', async (_g, method, path, body) => {
    const response = await send(method, path, body ? JSON.stringify(body) : '');

    expect([200, 201]).toContain(response.status);
    expect(response.body).toEqual({ data: expect.any(Object) });
    expect(prisma.tx.dandelionIdempotencyRecord.create).toHaveBeenCalledTimes(1);
    expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ keyId: 'dnd-goodplace-01', service: 'goodplace' }),
    });
  });

  it('G1 creates with 201 and audits service, action, target and the soine actor name', async () => {
    const body = JSON.stringify({
      actor: { id: GOODPLACE_ADMIN_ID, name: '본문 이름' },
      context: { action_request_id: ACTION_REQUEST_ID, run_id: RUN_ID },
      name: '김고객',
      phone: '010-1234-5678',
    });
    const response = await send('post', '/goodplace/customers', body).expect(201);

    expect(response.body).toEqual({
      data: { code: 'C7K3FQ9A', customerId: CUSTOMER_ID, updatedAt: UPDATED_AT },
    });
    // actor·context는 업무 동작에 넘어가지 않고, 연락처는 숫자만 남는다.
    expect(actions.createCustomer).toHaveBeenCalledWith(expect.anything(), {
      name: '김고객',
      phone: '01012345678',
    });
    expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'customer.create',
        actionRequestId: ACTION_REQUEST_ID,
        actorId: GOODPLACE_ADMIN_ID,
        actorName: '김굿플',
        outcome: 'succeeded',
        runId: RUN_ID,
        service: 'goodplace',
        targetId: CUSTOMER_ID,
        targetType: 'customer',
      }),
    });
  });

  it('answers 403 actor_not_allowed for an admin with only choidolsang access', async () => {
    const body = JSON.stringify({
      actor: { id: CHOIDOLSANG_ADMIN_ID },
      name: '김고객',
      phone: '01012345678',
    });
    const response = await send('post', '/goodplace/customers', body).expect(403);

    expect(response.body.error.details).toEqual({ reason: 'actor_not_allowed' });
    expect(actions.createCustomer).not.toHaveBeenCalled();
  });

  it.each([
    ['G2 memo', 'put', `/goodplace/customers/${CUSTOMER_ID}`, 1, ['memo']],
    [
      'G4 optional listing fields',
      'put',
      `/goodplace/listings/${LISTING_ID}`,
      3,
      ['features', 'hasParking', 'restroomCount'],
    ],
    [
      'G8 listingId',
      'put',
      `/goodplace/meetings/${MEETING_ID}/records/${RECORD_ID}`,
      7,
      ['listingId'],
    ],
  ] as const)('answers 400 when the %s key is missing (ADR-0022 G-7)', async (_label, method, path, index, missing) => {
    const body = { ...(ROUTES[index]![3] as Record<string, unknown>) };

    for (const name of missing) {
      delete body[name];
    }

    const response = await send(method, path, JSON.stringify(body)).expect(400);

    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect([...response.body.error.details.fields].sort()).toEqual([...missing]);
  });

  // ADR-0026 9절: G5는 선택 항목 키를 뺄 수 있고, G6은 키를 모두 보내야 한다(값 null 허용).
  it('G5 accepts the required fields only and passes no optional value', async () => {
    const body = {
      customerId: CUSTOMER_ID,
      meetAt: '2026-12-05T14:00:00+09:00',
      title: '합정 카페',
    };
    await send('post', '/goodplace/meetings', JSON.stringify(body)).expect(201);

    expect(actions.createMeeting).toHaveBeenCalledWith(expect.anything(), body);
  });

  it('G6 accepts null optional values and clears empty text to null', async () => {
    const body = {
      desiredBusiness: '  ',
      desiredFloor: null,
      desiredPyeongMax: null,
      desiredPyeongMin: 10,
      desiredRent: null,
      expectedUpdatedAt: UPDATED_AT,
      inflowSource: null,
      inflowSourceDetail: null,
      interestArea: null,
      maxDeposit: null,
      maxPremium: null,
      meetAt: '2026-12-01T10:00:00+09:00',
      title: '합정 카페',
    };
    await send('put', `/goodplace/meetings/${MEETING_ID}`, JSON.stringify(body)).expect(200);

    expect(actions.updateMeeting).toHaveBeenCalledWith(
      expect.anything(),
      MEETING_ID,
      expect.objectContaining({ desiredBusiness: null, desiredPyeongMin: 10, inflowSource: null }),
    );
  });

  it('G6 answers 400 when an optional key is missing', async () => {
    const {
      interestArea: _area,
      maxPremium: _premium,
      ...body
    } = ROUTES[5]![3] as Record<string, unknown>;
    const response = await send('put', `/goodplace/meetings/${MEETING_ID}`, JSON.stringify(body));

    expect(response.status).toBe(400);
    expect([...response.body.error.details.fields].sort()).toEqual(['interestArea', 'maxPremium']);
  });

  it('G6 still requires the other inflow detail when the source is other', async () => {
    const body = { ...(ROUTES[5]![3] as Record<string, unknown>), inflowSourceDetail: null };
    const response = await send('put', `/goodplace/meetings/${MEETING_ID}`, JSON.stringify(body));

    expect(response.status).toBe(400);
    expect(response.body.error.details).toEqual({ fields: ['inflowSourceDetail'] });
  });

  it('G17 requires the memo key and G18 requires expectedUpdatedAt', async () => {
    const added = await send(
      'post',
      `/goodplace/meetings/${MEETING_ID}/schedules`,
      JSON.stringify({ meetAt: '2026-12-09T14:00:00+09:00' }),
    ).expect(400);
    const updated = await send(
      'put',
      `/goodplace/meetings/${MEETING_ID}/schedules/${SCHEDULE_ID}`,
      JSON.stringify({ meetAt: '2026-12-09T14:00:00+09:00', memo: null }),
    ).expect(400);

    expect(added.body.error.details).toEqual({ fields: ['memo'] });
    expect(updated.body.error.details).toEqual({ fields: ['expectedUpdatedAt'] });
  });

  it('G18 audits meeting.schedule.update on the meeting', async () => {
    await send('put', ROUTES[17]![2], JSON.stringify(ROUTES[17]![3])).expect(200);

    expect(actions.updateMeetingSchedule).toHaveBeenCalledWith(
      expect.anything(),
      MEETING_ID,
      SCHEDULE_ID,
      { expectedUpdatedAt: UPDATED_AT, meetAt: '2026-12-09T14:00:00+09:00', memo: '연남동 2곳' },
    );
    expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'meeting.schedule.update',
        targetId: MEETING_ID,
        targetType: 'meeting',
      }),
    });
  });

  it('G13 requires expectedMeetingStatus', async () => {
    const { expectedMeetingStatus: _status, ...body } = ROUTES[12]![3] as Record<string, unknown>;
    const response = await send('post', '/goodplace/contracts', JSON.stringify(body)).expect(400);

    expect(response.body.error.details).toEqual({ fields: ['expectedMeetingStatus'] });
  });

  it('G10 accepts an actor-only body and rejects any other key', async () => {
    const path = `/goodplace/meetings/${MEETING_ID}/listings/${LISTING_ID}`;
    await send('delete', path, JSON.stringify({ actor: { id: GOODPLACE_ADMIN_ID } })).expect(200);

    expect(actions.removeMeetingListing).toHaveBeenCalledWith(
      expect.anything(),
      MEETING_ID,
      LISTING_ID,
    );
    expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'meeting.listing.remove',
        actorId: GOODPLACE_ADMIN_ID,
        targetId: MEETING_ID,
        targetType: 'meeting',
      }),
    });

    const rejected = await send('delete', path, JSON.stringify({ force: true })).expect(400);
    expect(rejected.body.error.details).toEqual({ fields: ['force'] });
  });

  it.each([
    ['G15', ROUTES[14]![3], 'contract.complete'],
    ['G16', ROUTES[15]![3], 'contract.cancel'],
  ])('%s audits the action by the target status', async (_g, body, action) => {
    await send('post', `/goodplace/contracts/${CONTRACT_ID}/status`, JSON.stringify(body)).expect(
      200,
    );

    expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action, targetId: CONTRACT_ID, targetType: 'contract' }),
    });
  });

  it('G15 rejects a reason and G16 requires one', async () => {
    const path = `/goodplace/contracts/${CONTRACT_ID}/status`;
    const complete = await send(
      'post',
      path,
      JSON.stringify({ expectedStatus: 'contracting', reason: 'x', status: 'completed' }),
    ).expect(400);
    const cancel = await send(
      'post',
      path,
      JSON.stringify({ expectedStatus: 'contracting', status: 'cancelled' }),
    ).expect(400);

    expect(complete.body.error.details).toEqual({ fields: ['reason'] });
    expect(cancel.body.error.details).toEqual({ fields: ['reason'] });
  });

  it('stores a business rule failure as the idempotent answer (409 ALREADY_EXISTS)', async () => {
    actions.createCustomer.mockImplementationOnce(() =>
      Promise.reject(new DandelionError('ALREADY_EXISTS', { customerId: CUSTOMER_ID })),
    );
    const response = await send(
      'post',
      '/goodplace/customers',
      JSON.stringify({ name: '김고객', phone: '01012345678' }),
    ).expect(409);

    expect(response.body.error).toEqual({
      code: 'ALREADY_EXISTS',
      details: { customerId: CUSTOMER_ID },
      message: '이미 등록되어 있습니다.',
    });
    expect(prisma.dandelionIdempotencyRecord.createMany).toHaveBeenCalled();
  });
});
