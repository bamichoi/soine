// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// HTTP 전체 흐름 시험(가짜 Prisma). 본문 파서 → 가드 → 파이프 → 멱등 처리 → 오류 필터가 실제로 이어지는지 본다.
// 실제 DB 동작(잠금, 롤백)은 이 시험으로 확인되지 않는다(ADR-0020 단점 7).
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import { DandelionModule } from './dandelion.module';
import { loadDandelionKeyConfig } from './dandelion-keys';
import { DandelionRateLimiter } from './dandelion-rate-limiter';
import { formatSignatureHeader, sha256Hex } from './dandelion-signature';
import { DANDELION_KEY_CONFIG, DANDELION_RATE_LIMITER } from './dandelion-signature.guard';

// 가짜 비밀(hex 64자)
const CHOIDOLSANG_SECRET = '5'.repeat(64);
const GOODPLACE_SECRET = '6'.repeat(64);
const CONCEPT_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RUN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTION_REQUEST_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const RESERVATION_ID = '55555555-5555-4555-8555-555555555555';
const EXPENSE_ID = '66666666-6666-4666-8666-666666666666';
const EXPENSE_UPDATED_AT = new Date('2026-12-09T01:02:03.456Z');

function createFakePrisma() {
  const concept = {
    components: [],
    createdAt: new Date('2026-11-30T00:00:00.000Z'),
    deletedAt: null,
    id: CONCEPT_ID,
    name: '한복',
    price: 1000,
    updatedAt: new Date('2026-11-30T00:00:00.000Z'),
  };
  // 예약중 예약(최종 결제 금액 300,000원, 지출 없음)에 떡값 30,000원을 더하는 흐름에 쓰는 값.
  // 잠금(lockReservation)과 서비스가 같은 메서드로 다른 열을 읽으므로 한 행에 함께 둔다.
  const reservation = {
    code: '7K3FQ9AM',
    depositAmount: 50000,
    expenses: [
      { amount: 30000, category: 'rice_cake', id: EXPENSE_ID, updatedAt: EXPENSE_UPDATED_AT },
    ],
    id: RESERVATION_ID,
    inquiryId: '44444444-4444-4444-8444-444444444444',
    status: 'reserved',
    totalAmount: 300000,
    updatedAt: new Date('2026-12-09T01:02:04.000Z'),
  };
  const tx = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    $queryRaw: jest.fn(() => Promise.resolve([{ locked: true }])),
    choidolsangConcept: { create: jest.fn(() => Promise.resolve(concept)) },
    choidolsangInquiry: { findUnique: jest.fn(() => Promise.resolve({ deletedAt: null })) },
    choidolsangReservation: {
      findUnique: jest.fn(() => Promise.resolve(reservation)),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ ...reservation, totalAmount: 330000 })),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
    choidolsangReservationExpense: {
      create: jest.fn(() => Promise.resolve({ id: EXPENSE_ID })),
      delete: jest.fn(() => Promise.resolve({})),
      findFirst: jest.fn(() => Promise.resolve({ updatedAt: EXPENSE_UPDATED_AT })),
      findMany: jest.fn(() => Promise.resolve([] as unknown[])),
    },
    dandelionAuditLog: { create: jest.fn(() => Promise.resolve({})) },
    dandelionIdempotencyRecord: {
      create: jest.fn(() => Promise.resolve({})),
      findUnique: jest.fn(() => Promise.resolve(null)),
    },
  };

  return {
    $executeRaw: jest.fn(() => Promise.resolve(0)),
    // 초이돌상 권한이 있는 직원은 ADMIN_ID 한 명
    adminServiceAccess: {
      findUnique: jest.fn(
        ({ where }: { where: { adminId_service: { adminId: string; service: string } } }) =>
          Promise.resolve(
            where.adminId_service.adminId === ADMIN_ID &&
              where.adminId_service.service === 'choidolsang'
              ? { admin: { name: '홍길동' } }
              : null,
          ),
      ),
    },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    dandelionAuditLog: { create: jest.fn(() => Promise.resolve({})) },
    dandelionIdempotencyRecord: { createMany: jest.fn(() => Promise.resolve({ count: 1 })) },
    tx,
  };
}

const prisma = createFakePrisma();

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

function signed(
  method: string,
  path: string,
  body = '',
  {
    keyId = 'dnd-choidolsang-01',
    secret = CHOIDOLSANG_SECRET,
    idempotencyKey = 'key-0001-abcdef',
  } = {},
) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = {
    'Idempotency-Key': idempotencyKey,
    'X-Dandelion-Key-Id': keyId,
    'X-Dandelion-Signature': formatSignatureHeader(secret, {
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

describe('dandelion HTTP flow', () => {
  let app: INestApplication;
  let write: jest.SpyInstance;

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
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    write.mockRestore();
  });

  it('P1 ping returns the key, service, server time and secret slot', async () => {
    const path = '/integrations/dandelion/v1/ping';
    const response = await request(app.getHttpServer())
      .post(path)
      .set(signed('POST', path))
      .expect(200);

    expect(response.body).toEqual({
      data: {
        keyId: 'dnd-choidolsang-01',
        secretSlot: 0,
        serverTime: expect.any(String),
        service: 'choidolsang',
      },
    });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('P1 ping accepts the goodplace key, which is forbidden elsewhere', async () => {
    const ping = '/integrations/dandelion/v1/ping';
    const concepts = '/integrations/dandelion/v1/choidolsang/concepts';
    const body = '{"name":"x","price":1}';
    const goodplace = { keyId: 'dnd-goodplace-01', secret: GOODPLACE_SECRET };

    const pong = await request(app.getHttpServer())
      .post(ping)
      .set(signed('POST', ping, '', goodplace))
      .expect(200);
    const forbidden = await request(app.getHttpServer())
      .post(concepts)
      .set(signed('POST', concepts, body, goodplace))
      .send(body)
      .expect(403);

    expect(pong.body.data.service).toBe('goodplace');
    expect(forbidden.body).toEqual({
      error: {
        code: 'FORBIDDEN',
        details: { reason: 'service_not_allowed' },
        message: '이 작업을 할 권한이 없습니다.',
      },
    });
  });

  it('answers 404 route for an old path even with a valid signature', async () => {
    const path = '/integrations/dandelion/v1/concepts';
    const body = '{"name":"x","price":1}';
    const before = prisma.tx.dandelionIdempotencyRecord.create.mock.calls.length;
    const response = await request(app.getHttpServer())
      .post(path)
      .set(signed('POST', path, body))
      .send(body)
      .expect(404);

    expect(response.body.error.details).toEqual({ resource: 'route' });
    expect(prisma.tx.dandelionIdempotencyRecord.create.mock.calls.length).toBe(before);
  });

  it('C10 creates a concept with 201 using the raw body signature', async () => {
    const path = '/integrations/dandelion/v1/choidolsang/concepts';
    // 공백·키 순서가 그대로 서명된다(다시 직렬화하지 않는다).
    const body = '{ "price": 1000, "name": "한복" }';
    const response = await request(app.getHttpServer())
      .post(path)
      .set(signed('POST', path, body))
      .send(body)
      .expect(201);

    expect(response.body).toEqual({
      data: { conceptId: CONCEPT_ID, updatedAt: '2026-11-30T00:00:00.000Z' },
    });
    expect(prisma.tx.dandelionIdempotencyRecord.create).toHaveBeenCalled();
  });

  it('answers 401 for a missing signature header', async () => {
    const response = await request(app.getHttpServer())
      .post('/integrations/dandelion/v1/ping')
      .expect(401);

    expect(response.body.error).toEqual({
      code: 'UNAUTHORIZED',
      details: { reason: 'missing_headers' },
      message: '인증에 실패했습니다.',
    });
  });

  it('answers 400 with field names for a DTO validation error', async () => {
    const path = '/integrations/dandelion/v1/choidolsang/concepts';
    const body = '{"name":"x","price":-1,"extra":true}';
    const response = await request(app.getHttpServer())
      .post(path)
      .set(signed('POST', path, body))
      .send(body)
      .expect(400);

    expect(response.body.error).toEqual({
      code: 'INVALID_REQUEST',
      details: { fields: ['extra', 'price'] },
      message: '요청 형식이 올바르지 않습니다.',
    });
  });

  // ADR-0029 결정 3: 지출은 백오피스 DTO에만 있다. C6·C7에 보내면 400(서비스까지 가지 않는다).
  it.each([
    [
      'C6',
      'POST',
      '/integrations/dandelion/v1/choidolsang/reservations',
      { expectedInquiryStatus: 'pending', inquiryId: '44444444-4444-4444-8444-444444444444' },
    ],
    [
      'C7',
      'PUT',
      '/integrations/dandelion/v1/choidolsang/reservations/55555555-5555-4555-8555-555555555555',
      { expectedUpdatedAt: '2026-11-30T00:00:00.000Z' },
    ],
  ])('%s answers 400 when expenses are sent', async (_name, method, path, extra) => {
    const body = JSON.stringify({
      ...extra,
      assignees: ['jo_yura'],
      babyGender: 'girl',
      babyName: '서윤',
      conceptId: CONCEPT_ID,
      confirmedOn: '2026-11-24',
      customerName: '김고객',
      customerPhone: '01012345678',
      eventAt: '2026-12-20T11:00:00+09:00',
      eventLocation: '서울',
      expenses: [{ amount: 30000, category: 'rice_cake' }],
      guestCount: 10,
      hasSnap: false,
      totalAmount: 330000,
    });
    const call = request(app.getHttpServer());
    const response = await (method === 'POST' ? call.post(path) : call.put(path))
      .set(signed(method, path, body))
      .send(body)
      .expect(400);

    expect(response.body.error).toEqual({
      code: 'INVALID_REQUEST',
      details: { fields: ['expenses'] },
      message: '요청 형식이 올바르지 않습니다.',
    });
  });

  it('answers 400 for broken JSON before authentication', async () => {
    const response = await request(app.getHttpServer())
      .post('/integrations/dandelion/v1/choidolsang/concepts')
      .set('Content-Type', 'application/json')
      .send('{broken')
      .expect(400);

    expect(response.body.error.code).toBe('INVALID_REQUEST');
    expect(JSON.stringify(response.body)).not.toContain('JSON at position');
  });

  it('answers 400 for a non-UUID path id', async () => {
    const path = '/integrations/dandelion/v1/choidolsang/concepts/not-a-uuid';
    const body = '{"name":"x","price":1,"expectedUpdatedAt":"2026-11-30T00:00:00.000Z"}';
    const response = await request(app.getHttpServer())
      .put(path)
      .set(signed('PUT', path, body))
      .send(body)
      .expect(400);

    expect(response.body.error.details).toEqual({ fields: ['conceptId'] });
  });

  it.each([
    ['POST', '/integrations/dandelion/v1/customers'],
    ['GET', '/integrations/dandelion/v1/ping'],
    ['POST', '/integrations/dandelion/v2/ping'],
    ['POST', '/integrations/dandelion/v1/choidolsang/ping'],
    ['POST', '/integrations/dandelion/v1/goodplace/concepts'],
    // 서비스별로 나누기 전 경로(Issue #57). 호환 경로를 두지 않는다.
    ['POST', '/integrations/dandelion/v1/concepts'],
    ['POST', '/integrations/dandelion/v1/inquiries'],
    ['POST', '/integrations/dandelion/v1/reservations'],
    ['GET', '/integrations/dandelion/v1/openapi.json'],
  ])('answers 404 route for %s %s without redirecting', async (method, path) => {
    const response = await request(app.getHttpServer())
      [method.toLowerCase() as 'get' | 'post'](path)
      .expect(404);

    expect(response.body.error).toEqual({
      code: 'NOT_FOUND',
      details: { resource: 'route' },
      message: '대상을 찾을 수 없습니다.',
    });
  });

  describe('actor and context (ADR-0021 7)', () => {
    const path = '/integrations/dandelion/v1/choidolsang/concepts';

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('C10 accepts actor and context without an unknown-field 400 and audits the soine name', async () => {
      const body = JSON.stringify({
        actor: { id: ADMIN_ID, name: '본문 이름' },
        context: { action_request_id: ACTION_REQUEST_ID, run_id: RUN_ID },
        name: '한복',
        price: 1000,
      });

      await request(app.getHttpServer())
        .post(path)
        .set(signed('POST', path, body, { idempotencyKey: 'key-actor-0001' }))
        .send(body)
        .expect(201);

      expect(prisma.tx.choidolsangConcept.create).toHaveBeenCalled();
      expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actionRequestId: ACTION_REQUEST_ID,
          actorId: ADMIN_ID,
          actorName: '홍길동',
          outcome: 'succeeded',
          runId: RUN_ID,
        }),
      });
    });

    it('replays the same result for the same key and body, actor included', async () => {
      const body = JSON.stringify({ actor: { id: ADMIN_ID }, name: '한복', price: 1000 });
      const headers = signed('POST', path, body, { idempotencyKey: 'key-actor-0002' });
      const first = await request(app.getHttpServer())
        .post(path)
        .set(headers)
        .send(body)
        .expect(201);
      const stored = (
        prisma.tx.dandelionIdempotencyRecord.create.mock.calls as unknown as [
          { data: Record<string, unknown> },
        ][]
      )[0]![0].data;
      prisma.tx.dandelionIdempotencyRecord.findUnique.mockImplementationOnce(() =>
        Promise.resolve({ ...stored, expiresAt: new Date(Date.now() + 60_000) } as never),
      );
      const second = await request(app.getHttpServer())
        .post(path)
        .set(headers)
        .send(body)
        .expect(201);

      expect(second.body).toEqual(first.body);
      expect(second.headers['idempotent-replayed']).toBe('true');
      expect(prisma.tx.choidolsangConcept.create).toHaveBeenCalledTimes(1);
      expect(prisma.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ actorId: ADMIN_ID, outcome: 'replayed' }),
      });
    });

    it('answers 422 when the same key is reused with a different actor', async () => {
      const body = JSON.stringify({ actor: { id: ADMIN_ID }, name: '한복', price: 1000 });
      await request(app.getHttpServer())
        .post(path)
        .set(signed('POST', path, body, { idempotencyKey: 'key-actor-0003' }))
        .send(body)
        .expect(201);
      const stored = (
        prisma.tx.dandelionIdempotencyRecord.create.mock.calls as unknown as [
          { data: Record<string, unknown> },
        ][]
      )[0]![0].data;
      prisma.tx.dandelionIdempotencyRecord.findUnique.mockImplementationOnce(() =>
        Promise.resolve({ ...stored, expiresAt: new Date(Date.now() + 60_000) } as never),
      );
      const changed = JSON.stringify({
        actor: { id: ADMIN_ID, name: '홍길동' },
        name: '한복',
        price: 1000,
      });

      const response = await request(app.getHttpServer())
        .post(path)
        .set(signed('POST', path, changed, { idempotencyKey: 'key-actor-0003' }))
        .send(changed)
        .expect(422);

      expect(response.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
    });

    it('answers 403 actor_not_allowed for an admin without the service and audits the id', async () => {
      const otherId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      const body = JSON.stringify({ actor: { id: otherId }, name: '한복', price: 1000 });
      const response = await request(app.getHttpServer())
        .post(path)
        .set(signed('POST', path, body))
        .send(body)
        .expect(403);

      expect(response.body.error).toEqual({
        code: 'FORBIDDEN',
        details: { reason: 'actor_not_allowed' },
        message: '이 작업을 할 권한이 없습니다.',
      });
      expect(prisma.tx.choidolsangConcept.create).not.toHaveBeenCalled();
      expect(prisma.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ actorId: otherId, actorName: null, outcome: 'rejected' }),
      });
    });

    it('answers 400 for a malformed actor before the DTO and leaves actor_id empty', async () => {
      const body = JSON.stringify({ actor: { id: 'admin-1' }, name: '한복', price: 1000 });
      const response = await request(app.getHttpServer())
        .post(path)
        .set(signed('POST', path, body))
        .send(body)
        .expect(400);

      expect(response.body.error.details).toEqual({ fields: ['actor.id'] });
      expect(prisma.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ actorId: null, statusCode: 400 }),
      });
    });

    it('P1 ping accepts an actor and audits it', async () => {
      const ping = '/integrations/dandelion/v1/ping';
      const body = JSON.stringify({ actor: { id: ADMIN_ID } });

      await request(app.getHttpServer())
        .post(ping)
        .set(signed('POST', ping, body))
        .send(body)
        .expect(200);

      expect(prisma.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ actorId: ADMIN_ID, actorName: '홍길동', action: 'ping' }),
      });
    });
  });

  // ADR-0029 결정 7-2: 예약 지출 한 줄 웹훅(C13~C15)
  describe('reservation expenses (C13~C15)', () => {
    const expenses = `/integrations/dandelion/v1/choidolsang/reservations/${RESERVATION_ID}/expenses`;
    const line = `${expenses}/${EXPENSE_ID}`;

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('C13 adds a line with 201 and audits reservation.expense.add on the reservation', async () => {
      const body = JSON.stringify({
        actor: { id: ADMIN_ID },
        amount: 30000,
        category: 'rice_cake',
        expectedStatus: 'reserved',
      });
      const response = await request(app.getHttpServer())
        .post(expenses)
        .set(signed('POST', expenses, body, { idempotencyKey: 'key-expense-0001' }))
        .send(body)
        .expect(201);

      expect(response.body).toEqual({
        data: {
          amount: 30000,
          category: 'rice_cake',
          expenseAmount: 30000,
          expenseId: EXPENSE_ID,
          expenseUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
          incomeAmount: 300000,
          reservationId: RESERVATION_ID,
          reservationStatus: 'reserved',
          reservationUpdatedAt: '2026-12-09T01:02:04.000Z',
          totalAmount: 330000,
        },
      });
      // 예약중이라 최종 결제 금액이 지출만큼 함께 는다.
      expect(prisma.tx.choidolsangReservation.updateMany).toHaveBeenCalledWith({
        data: { totalAmount: 330000, updatedAt: expect.any(Date) },
        where: { id: RESERVATION_ID, status: 'reserved', totalAmount: 300000 },
      });
      expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'reservation.expense.add',
          actorId: ADMIN_ID,
          outcome: 'succeeded',
          statusCode: 201,
          targetId: RESERVATION_ID,
          targetType: 'reservation',
        }),
      });
    });

    it('C13 replays the first result for the same key without adding again', async () => {
      const body = JSON.stringify({
        amount: 30000,
        category: 'rice_cake',
        expectedStatus: 'reserved',
      });
      const headers = signed('POST', expenses, body, { idempotencyKey: 'key-expense-0002' });
      const first = await request(app.getHttpServer())
        .post(expenses)
        .set(headers)
        .send(body)
        .expect(201);
      const stored = (
        prisma.tx.dandelionIdempotencyRecord.create.mock.calls as unknown as [
          { data: Record<string, unknown> },
        ][]
      )[0]![0].data;
      prisma.tx.dandelionIdempotencyRecord.findUnique.mockImplementationOnce(() =>
        Promise.resolve({ ...stored, expiresAt: new Date(Date.now() + 60_000) } as never),
      );
      const second = await request(app.getHttpServer())
        .post(expenses)
        .set(headers)
        .send(body)
        .expect(201);

      expect(second.body).toEqual(first.body);
      expect(second.headers['idempotent-replayed']).toBe('true');
      expect(prisma.tx.choidolsangReservationExpense.create).toHaveBeenCalledTimes(1);
    });

    it('C13 answers 401 for a body changed after signing', async () => {
      const body = JSON.stringify({
        amount: 30000,
        category: 'rice_cake',
        expectedStatus: 'reserved',
      });
      const tampered = JSON.stringify({
        amount: 1,
        category: 'rice_cake',
        expectedStatus: 'reserved',
      });

      const response = await request(app.getHttpServer())
        .post(expenses)
        .set(signed('POST', expenses, body))
        .send(tampered)
        .expect(401);

      expect(response.body.error.details).toEqual({ reason: 'invalid_signature' });
      expect(prisma.tx.choidolsangReservationExpense.create).not.toHaveBeenCalled();
    });

    it('C13 answers 400 for a negative amount, an unknown category or a missing expectedStatus', async () => {
      const body = JSON.stringify({ amount: -1, category: 'flower' });
      const response = await request(app.getHttpServer())
        .post(expenses)
        .set(signed('POST', expenses, body))
        .send(body)
        .expect(400);

      expect([...response.body.error.details.fields].sort()).toEqual([
        'amount',
        'category',
        'expectedStatus',
      ]);
    });

    it('C14 answers 400 for a non-UUID expense id', async () => {
      const path = `${expenses}/not-a-uuid`;
      const body = JSON.stringify({
        amount: 1000,
        category: 'rice_cake',
        expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
      });
      const response = await request(app.getHttpServer())
        .put(path)
        .set(signed('PUT', path, body))
        .send(body)
        .expect(400);

      expect(response.body.error.details).toEqual({ fields: ['expenseId'] });
    });

    it('C15 answers 400 without a body', async () => {
      const response = await request(app.getHttpServer())
        .delete(line)
        .set(signed('DELETE', line))
        .expect(400);

      expect(response.body.error.details).toEqual({ fields: ['expectedUpdatedAt'] });
      expect(prisma.tx.choidolsangReservationExpense.delete).not.toHaveBeenCalled();
    });

    it('C15 deletes the line and audits reservation.expense.delete', async () => {
      prisma.tx.choidolsangReservationExpense.findMany.mockResolvedValueOnce([
        { amount: 30000, category: 'rice_cake', id: EXPENSE_ID, position: 0 },
      ]);
      // 동작의 잠금 → 서비스의 잠금 → 서비스의 금액 읽기 순서로 읽는다.
      prisma.tx.choidolsangReservation.findUnique
        .mockResolvedValueOnce({ inquiryId: '44444444-4444-4444-8444-444444444444' } as never)
        .mockResolvedValueOnce({
          id: RESERVATION_ID,
          inquiryId: '44444444-4444-4444-8444-444444444444',
        } as never)
        .mockResolvedValueOnce({
          depositAmount: 50000,
          status: 'reserved',
          totalAmount: 330000,
        } as never);
      prisma.tx.choidolsangReservation.findUniqueOrThrow
        .mockResolvedValueOnce({
          code: '7K3FQ9AM',
          id: RESERVATION_ID,
          inquiryId: '44444444-4444-4444-8444-444444444444',
          status: 'reserved',
          updatedAt: new Date('2026-12-09T01:00:00.000Z'),
        } as never)
        .mockResolvedValueOnce({
          expenses: [],
          id: RESERVATION_ID,
          status: 'reserved',
          totalAmount: 300000,
          updatedAt: new Date('2026-12-09T01:02:05.000Z'),
        } as never);
      const body = JSON.stringify({ expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString() });

      const response = await request(app.getHttpServer())
        .delete(line)
        .set(signed('DELETE', line, body))
        .send(body)
        .expect(200);

      expect(response.body.data).toEqual({
        deleted: true,
        expenseAmount: 0,
        expenseId: EXPENSE_ID,
        incomeAmount: 300000,
        reservationId: RESERVATION_ID,
        reservationStatus: 'reserved',
        reservationUpdatedAt: '2026-12-09T01:02:05.000Z',
        totalAmount: 300000,
      });
      expect(prisma.tx.choidolsangReservationExpense.delete).toHaveBeenCalledWith({
        where: { id: EXPENSE_ID },
      });
      expect(prisma.tx.choidolsangReservation.updateMany).toHaveBeenCalledWith({
        data: { totalAmount: 300000, updatedAt: expect.any(Date) },
        where: { id: RESERVATION_ID, status: 'reserved', totalAmount: 330000 },
      });
      expect(prisma.tx.dandelionAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'reservation.expense.delete',
          outcome: 'succeeded',
          targetId: RESERVATION_ID,
        }),
      });
    });
  });

  it('keeps the default error format outside the integration prefix', async () => {
    const response = await request(app.getHttpServer()).get('/admin/unknown').expect(404);

    expect(response.body).toEqual({
      error: 'Not Found',
      message: 'Cannot GET /admin/unknown',
      statusCode: 404,
    });
  });
});
