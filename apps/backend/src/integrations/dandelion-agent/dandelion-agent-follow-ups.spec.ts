// biome-ignore-all lint/style/useNamingConvention: HTTP 헤더 이름과 단델리온 요청·응답 필드(snake_case)를 그대로 쓴다.
// 후속 평가 시작 F1~F5 HTTP 흐름 시험 (ADR-0023). 가짜 Prisma, 가짜 단델리온 fetch.
// 세션 가드 → 본문 검사 → 서비스 → 본문 변환 → 오류 대응이 이어지는지 본다. 실제 단델리온은 부르지 않는다.
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import request from 'supertest';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import {
  type AgentFetch,
  DANDELION_AGENT_CONFIG,
  DANDELION_AGENT_FETCH,
  DANDELION_AGENT_SLEEP,
} from './dandelion-agent.client';
import { DandelionAgentModule } from './dandelion-agent.module';

const KEY_CURRENT = `dek_curcurcurcur_${'C'.repeat(43)}`;
const BASE_URL = 'https://agent.example.test/external/v1';
const ADMIN_C = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ADMIN_G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTION_LOG_ID = '44444444-4444-4444-8444-444444444444';
const OBJECT_ID = '55555555-5555-4555-8555-555555555555';
const FOLLOW_UP_ID = '66666666-6666-4666-8666-666666666666';
const IDEMPOTENCY_KEY = '2b0c6c4e-3c1f-4c55-9f58-5f2d7f0f6a10';
const SECRET_GOAL = '주말 예약을 다시 늘린다';

const ADMINS: Record<string, { name: string; services: string[] }> = {
  [ADMIN_C]: { name: '홍길동', services: ['choidolsang'] },
  [ADMIN_G]: { name: '김굿플', services: ['goodplace'] },
};

type FindArgs = {
  where: { id: string };
  select: { services?: { where?: { service: string } }; name?: boolean };
};

const prisma = {
  $executeRaw: jest.fn(() => Promise.resolve(0)),
  admin: {
    findUnique: jest.fn(({ where, select }: FindArgs) => {
      const admin = ADMINS[where.id];

      if (!admin) {
        return Promise.resolve(null);
      }

      if (select.services) {
        const wanted = select.services.where?.service;
        return Promise.resolve({
          services: admin.services
            .filter((service) => !wanted || service === wanted)
            .map((service) => ({ service })),
        });
      }

      return Promise.resolve({ id: where.id, name: admin.name });
    }),
  },
  dandelionAgentDecision: { create: jest.fn(() => Promise.resolve({})) },
};

@Global()
@Module({ exports: [PrismaService], providers: [{ provide: PrismaService, useValue: prisma }] })
class FakePrismaModule {}

type Recorded = { url: string; method: string; headers: Record<string, string>; body?: string };

const calls: Recorded[] = [];
let responses: (() => Response)[] = [];

const fakeFetch: AgentFetch = (url, init) => {
  calls.push({
    body: init.body as string | undefined,
    headers: { ...(init.headers as Record<string, string>) },
    method: String(init.method),
    url,
  });
  const next = responses.shift();
  return next ? Promise.resolve(next()) : Promise.reject(new Error('no fake response'));
};

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return () =>
    new Response(JSON.stringify(body), {
      headers: { 'content-type': 'application/json', ...headers },
      status,
    });
}

function validMetric(overrides: Record<string, unknown> = {}) {
  return {
    aggregation: 'count',
    compareBefore: true,
    filters: [{ property: 'weekday_kind', value: '주말' }],
    label: '  주말 예약 건수 ',
    objectTypeId: OBJECT_ID.toUpperCase(),
    timeProperty: 'reserved_on',
    ...overrides,
  };
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    actionLogId: ACTION_LOG_ID,
    background: '11월 주말 예약이 줄어 주말 가격을 내렸다',
    goal: `  ${SECRET_GOAL}  `,
    metric: validMetric(),
    observationDays: 30,
    observationInterval: 'weekly',
    targetValue: 120,
    ...overrides,
  };
}

const target = {
  action_log_id: ACTION_LOG_ID,
  baseline: 80,
  goal: SECRET_GOAL,
  id: FOLLOW_UP_ID,
  metric: { label: '주말 예약 건수', object: '예약' },
  observation_days: 30,
  observation_interval: 'weekly',
  status: 'observing',
};

describe('follow-up start HTTP flow (ADR-0023)', () => {
  let app: INestApplication;
  let write: jest.SpyInstance;
  let output = '';

  beforeAll(async () => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });
    const moduleRef = await Test.createTestingModule({
      imports: [FakePrismaModule, DandelionAgentModule],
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
      .overrideProvider(DANDELION_AGENT_CONFIG)
      .useValue({ baseUrl: BASE_URL, keys: { choidolsang: [KEY_CURRENT] } })
      .overrideProvider(DANDELION_AGENT_FETCH)
      .useValue(fakeFetch)
      .overrideProvider(DANDELION_AGENT_SLEEP)
      .useValue(jest.fn(() => Promise.resolve()))
      .compile();

    app = moduleRef.createNestApplication();
    app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
      const adminId = req.headers['x-test-admin'];
      (req as unknown as { session: { adminId?: string } }).session =
        typeof adminId === 'string' ? { adminId } : {};
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    write.mockRestore();
  });

  beforeEach(() => {
    calls.length = 0;
    responses = [];
    output = '';
    prisma.$executeRaw.mockClear();
    prisma.dandelionAgentDecision.create.mockClear();
  });

  afterEach(() => {
    // soine DB에 아무것도 쓰지 않는다(시작 기록 표 없음, 결정 6 R-A).
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    expect(prisma.dandelionAgentDecision.create).not.toHaveBeenCalled();
    // 키·목표 글은 로그에 남지 않는다.
    expect(output).not.toContain(KEY_CURRENT);
    expect(output).not.toContain(SECRET_GOAL);
  });

  const path = (suffix = '') => `/admin/choidolsang/follow-ups${suffix}`;
  const server = () => request(app.getHttpServer());

  it.each([
    ['get', '/candidates'],
    ['get', '/metric-objects'],
    ['post', ''],
    ['post', `/${FOLLOW_UP_ID}/start`],
    ['post', '/metric-suggestion'],
  ] as const)('answers 503 agent_unavailable for %s %s without a key', async (method, suffix) => {
    const response = await server()
      [method](`/admin/goodplace/follow-ups${suffix}`)
      .set('x-test-admin', ADMIN_G)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(
        suffix === ''
          ? validBody()
          : suffix === '/metric-suggestion'
            ? { actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표' }
            : undefined,
      );

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('agent_unavailable');
    expect(calls).toHaveLength(0);
  });

  it('refuses the write endpoints to an admin without the service', async () => {
    const response = await server()
      .post('/admin/goodplace/follow-ups')
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(validBody());

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('service_forbidden');
    expect(calls).toHaveLength(0);
  });

  it('lists candidates on the fixed path before :followUpId with session actor headers only', async () => {
    responses.push(
      json(200, {
        items: [
          {
            action_log_id: ACTION_LOG_ID,
            action_type: 'lower_price',
            executed_at: '2026-12-01T05:40:00Z',
            summary: '가격 내림',
          },
        ],
      }),
    );

    const response = await server()
      .get(path('/candidates'))
      .set('x-test-admin', ADMIN_C)
      .set('X-Dandelion-Actor-Id', 'evil')
      .set('Authorization', 'Bearer dek_browser');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      items: [
        {
          actionLabel: null,
          actionLogId: ACTION_LOG_ID,
          actionType: 'lower_price',
          executedAt: '2026-12-01T05:40:00Z',
          summary: '가격 내림',
        },
      ],
    });
    expect(calls[0].url).toBe(`${BASE_URL}/follow-ups/candidates`);
    expect(calls[0].headers).toEqual({
      accept: 'application/json',
      authorization: `Bearer ${KEY_CURRENT}`,
      'X-Dandelion-Actor-Id': ADMIN_C,
      'X-Dandelion-Actor-Name': encodeURIComponent('홍길동'),
    });
    expect(output).toContain('"op":"follow_ups.candidates"');
  });

  it('lists metric objects', async () => {
    responses.push(json(200, { object_types: [{ id: OBJECT_ID, label: '예약', properties: [] }] }));

    const response = await server().get(path('/metric-objects')).set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      objectTypes: [{ id: OBJECT_ID, label: '예약', properties: [] }],
    });
    expect(calls[0].url).toBe(`${BASE_URL}/follow-ups/metric-objects`);
  });

  it('maps 403 scope_denied to follow_up_write_disabled', async () => {
    responses.push(json(403, { error: { code: 'scope_denied', message: 'x' } }));

    const response = await server().get(path('/candidates')).set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('follow_up_write_disabled');
  });

  it('starts a follow-up with exactly the FollowUpInput fields and the browser key', async () => {
    responses.push(json(201, { target }));

    const response = await server()
      .post(path())
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(validBody());

    expect(response.status).toBe(201);
    expect(response.body.target).toMatchObject({ id: FOLLOW_UP_ID, status: 'observing' });
    expect(JSON.stringify(response.body)).not.toContain(ACTION_LOG_ID);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(`${BASE_URL}/follow-ups`);
    expect(calls[0].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);

    const sent = JSON.parse(calls[0].body ?? '{}');
    expect(Object.keys(sent).sort()).toEqual([
      'action_log_id',
      'background',
      'goal',
      'metric',
      'observation_days',
      'observation_interval',
      'target_value',
    ]);
    expect(Object.keys(sent.metric).sort()).toEqual([
      'aggregation',
      'compare_before',
      'filters',
      'label',
      'object_type_id',
      'property',
      'time_property',
    ]);
    expect(sent).toEqual({
      action_log_id: ACTION_LOG_ID,
      background: '11월 주말 예약이 줄어 주말 가격을 내렸다',
      goal: SECRET_GOAL,
      metric: {
        aggregation: 'count',
        compare_before: true,
        filters: [{ property: 'weekday_kind', value: '주말' }],
        label: '주말 예약 건수',
        object_type_id: OBJECT_ID,
        property: null,
        time_property: 'reserved_on',
      },
      observation_days: 30,
      observation_interval: 'weekly',
      target_value: 120,
    });
  });

  it('fills defaults: no target value, no filters, interval none, count without property', async () => {
    responses.push(json(201, { target }));

    await server()
      .post(path())
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(
        validBody({
          metric: { aggregation: 'count', label: '예약 건수', objectTypeId: OBJECT_ID },
          observationDays: 3,
          observationInterval: undefined,
          targetValue: null,
        }),
      );

    expect(JSON.parse(calls[0].body ?? '{}')).toMatchObject({
      metric: { compare_before: false, filters: [], property: null, time_property: null },
      observation_interval: 'none',
      target_value: null,
    });
  });

  it.each([
    ['an unknown field', validBody({ table: 'reservations' })],
    ['a service field', validBody({ service: 'goodplace' })],
    ['an unknown metric field', validBody({ metric: validMetric({ table: 'x' }) })],
    ['an action log id that is not a UUID', validBody({ actionLogId: 'x' })],
    ['an empty goal', validBody({ goal: '   ' })],
    ['a goal over 2000 characters', validBody({ goal: 'x'.repeat(2001) })],
    ['a background over 4000 characters', validBody({ background: 'x'.repeat(4001) })],
    [
      'a metric label over 100 characters',
      validBody({ metric: validMetric({ label: 'x'.repeat(101) }) }),
    ],
    ['an unknown aggregation', validBody({ metric: validMetric({ aggregation: 'max' }) })],
    ['sum without a property', validBody({ metric: validMetric({ aggregation: 'sum' }) })],
    [
      'avg with an empty property',
      validBody({ metric: validMetric({ aggregation: 'avg', property: '' }) }),
    ],
    [
      'a non-ASCII property',
      validBody({ metric: validMetric({ aggregation: 'sum', property: '금액' }) }),
    ],
    [
      'compareBefore without timeProperty',
      validBody({ metric: validMetric({ timeProperty: null }) }),
    ],
    [
      'more than 20 filters',
      validBody({
        metric: validMetric({
          filters: Array.from({ length: 21 }, () => ({ property: 'a', value: 1 })),
        }),
      }),
    ],
    [
      'a filter without a value',
      validBody({ metric: validMetric({ filters: [{ property: 'a' }] }) }),
    ],
    [
      'a filter object value',
      validBody({ metric: validMetric({ filters: [{ property: 'a', value: { x: 1 } }] }) }),
    ],
    [
      'a filter value over 200 characters',
      validBody({ metric: validMetric({ filters: [{ property: 'a', value: 'x'.repeat(201) }] }) }),
    ],
    ['observation days 0', validBody({ observationDays: 0 })],
    ['observation days 366', validBody({ observationDays: 366 })],
    ['observation days 1.5', validBody({ observationDays: 1.5 })],
    ['weekly under 7 days', validBody({ observationDays: 6 })],
    ['an unknown interval', validBody({ observationInterval: 'monthly' })],
    ['a text target value', validBody({ targetValue: '120' })],
    ['a missing metric', validBody({ metric: undefined })],
  ])('refuses %s with 400 before calling Dandelion', async (_label, body) => {
    const response = await server()
      .post(path())
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('agent_invalid_request');
    expect(calls).toHaveLength(0);
  });

  it.each([
    ['missing', undefined],
    ['not a UUID', 'retry-1'],
  ])('refuses a start with an idempotency key that is %s', async (_label, key) => {
    const pending = server().post(path()).set('x-test-admin', ADMIN_C);
    const response = await (key ? pending.set('Idempotency-Key', key) : pending).send(validBody());

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [409, 'conflict', 409, 'follow_up_exists'],
    [422, 'idempotency_mismatch', 422, 'idempotency_mismatch'],
    [409, 'request_in_progress', 409, 'request_in_progress'],
    [400, 'invalid_request', 400, 'agent_invalid_request'],
    [404, 'not_found', 404, 'agent_not_found'],
    [500, 'internal_error', 502, 'agent_upstream_error'],
  ])('maps a start %i %s to %i %s without retrying', async (status, code, expected, expectedCode) => {
    responses.push(json(status, { error: { code, message: '단델리온 문구' } }));

    const response = await server()
      .post(path())
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send(validBody());

    expect(response.status).toBe(expected);
    expect(response.body.error.code).toBe(expectedCode);
    expect(response.body.error.message).not.toContain('단델리온 문구');
    expect(calls).toHaveLength(1);
  });

  it('starts a registered follow-up without a body', async () => {
    responses.push(json(200, { target }));

    const response = await server()
      .post(path(`/${FOLLOW_UP_ID.toUpperCase()}/start`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY);

    expect(response.status).toBe(200);
    expect(response.body.target).toMatchObject({ id: FOLLOW_UP_ID, status: 'observing' });
    expect(response.body.target).not.toHaveProperty('actionLogId');
    expect(calls[0]).toMatchObject({
      body: undefined,
      method: 'POST',
      url: `${BASE_URL}/follow-ups/${FOLLOW_UP_ID}/start`,
    });
    expect(calls[0].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);
  });

  it('accepts an empty object body for a registered start', async () => {
    responses.push(json(200, { target }));

    const response = await server()
      .post(path(`/${FOLLOW_UP_ID}/start`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({});

    expect(response.status).toBe(200);
    expect(calls[0].body).toBeUndefined();
  });

  it('refuses a registered start with a body', async () => {
    const response = await server()
      .post(path(`/${FOLLOW_UP_ID}/start`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ observationDays: 3 });

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('maps a registered start 409 conflict to follow_up_not_startable', async () => {
    responses.push(json(409, { error: { code: 'conflict' } }));

    const response = await server()
      .post(path(`/${FOLLOW_UP_ID}/start`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('follow_up_not_startable');
  });

  it('suggests a metric without an idempotency key and only the three fields', async () => {
    responses.push(
      json(200, {
        metric: {
          aggregation: 'count',
          compare_before: false,
          filters: [],
          label: '예약 건수',
          object_type_id: OBJECT_ID,
          property: null,
          time_property: null,
        },
        observation_days: null,
        observation_interval: null,
        reason: '예약이 목표라서',
        target_value: null,
      }),
    );

    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: SECRET_GOAL });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      metric: {
        aggregation: 'count',
        compareBefore: false,
        filters: [],
        label: '예약 건수',
        objectTypeId: OBJECT_ID,
        property: null,
        timeProperty: null,
      },
      observationDays: null,
      observationInterval: null,
      reason: '예약이 목표라서',
      targetValue: null,
    });
    expect(calls[0].url).toBe(`${BASE_URL}/follow-ups/metric-suggestion`);
    expect(calls[0].headers['idempotency-key']).toBeUndefined();
    expect(JSON.parse(calls[0].body ?? '{}')).toEqual({
      action_log_id: ACTION_LOG_ID,
      background: '배경',
      goal: SECRET_GOAL,
    });
  });

  it('passes the confirmed suggestion example through as camelCase', async () => {
    // 단델리온 확정 응답 예시(2026-12-02 운영 배포)
    responses.push(
      json(200, {
        metric: {
          aggregation: 'count',
          compare_before: true,
          filters: [{ property: 'set_name', value: '모던돌상' }],
          label: '모던돌상 예약 건수',
          object_type_id: OBJECT_ID,
          property: null,
          time_property: 'reserved_at',
        },
        observation_days: 30,
        observation_interval: 'weekly',
        reason: '목표가 모던돌상 예약을 늘리는 것이라 예약 건수를 실행 전과 비교해요.',
        target_value: 20,
      }),
    );

    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      metric: {
        aggregation: 'count',
        compareBefore: true,
        filters: [{ property: 'set_name', value: '모던돌상' }],
        label: '모던돌상 예약 건수',
        objectTypeId: OBJECT_ID,
        property: null,
        timeProperty: 'reserved_at',
      },
      observationDays: 30,
      observationInterval: 'weekly',
      reason: '목표가 모던돌상 예약을 늘리는 것이라 예약 건수를 실행 전과 비교해요.',
      targetValue: 20,
    });
  });

  it.each([
    ['a goal over 2000 characters', { goal: 'x'.repeat(2001) }],
    ['a background over 4000 characters', { background: 'x'.repeat(4001) }],
    ['an empty background', { background: '  ' }],
  ])('refuses a suggestion with %s', async (_label, overrides) => {
    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표', ...overrides });

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('passes the quota Retry-After for a suggestion', async () => {
    responses.push(
      json(
        429,
        { error: { code: 'daily_quota_exceeded', message: 'x' } },
        { 'retry-after': '3600' },
      ),
    );

    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표' });

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBe('3600');
    expect(response.body.error.code).toBe('agent_quota_exceeded');
  });

  it.each([
    [422, 'suggestion_failed', 422, 'follow_up_suggestion_not_found'],
    [400, 'invalid_request', 400, 'agent_invalid_request'],
    [403, 'scope_denied', 403, 'follow_up_write_disabled'],
    [404, 'not_found', 404, 'agent_not_found'],
    [503, 'agent_unavailable', 503, 'agent_busy'],
    [500, 'internal_error', 502, 'agent_upstream_error'],
    [502, 'internal_error', 502, 'agent_upstream_error'],
    [429, 'daily_quota_exceeded', 429, 'agent_quota_exceeded'],
  ])('maps a suggestion %i %s to %i %s without retrying', async (status, code, expected, expectedCode) => {
    responses.push(json(status, { error: { code, message: 'x' } }));

    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: SECRET_GOAL });

    expect(response.status).toBe(expected);
    expect(response.body.error.code).toBe(expectedCode);
    expect(calls).toHaveLength(1);
  });

  it('refuses a suggestion with metric fields', async () => {
    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표', metric: {} });

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('answers 502 when the suggested metric is broken', async () => {
    responses.push(
      json(200, { metric: { aggregation: 'sum', label: 'x', object_type_id: OBJECT_ID } }),
    );

    const response = await server()
      .post(path('/metric-suggestion'))
      .set('x-test-admin', ADMIN_C)
      .send({ actionLogId: ACTION_LOG_ID, background: '배경', goal: '목표' });

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe('agent_upstream_error');
  });
});
