// biome-ignore-all lint/style/useNamingConvention: HTTP 헤더 이름과 단델리온 응답 필드(snake_case)를 그대로 쓴다.
// HTTP 전체 흐름 시험(가짜 Prisma, 가짜 단델리온 fetch). 세션 가드 → 파이프 → 서비스 → 오류 필터가 이어지는지 본다.
// 실제 단델리온 시험 주소는 부르지 않는다.
import { Global, type INestApplication, Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import request from 'supertest';
import { AppValidationPipe } from '../../common/validation-pipe';
import { PrismaService } from '../../prisma/prisma.service';
import type { DandelionAuditLogService } from '../dandelion/dandelion-audit-log.service';
import { DandelionExceptionFilter } from '../dandelion/dandelion-exception.filter';
import {
  type AgentFetch,
  DANDELION_AGENT_CONFIG,
  DANDELION_AGENT_FETCH,
  DANDELION_AGENT_SLEEP,
} from './dandelion-agent.client';
import { DandelionAgentModule } from './dandelion-agent.module';

const KEY_CURRENT = `dek_curcurcurcur_${'C'.repeat(43)}`;
const KEY_PREVIOUS = `dek_prvprvprvprv_${'P'.repeat(43)}`;
const BASE_URL = 'https://agent.example.test/external/v1';
const ADMIN_C = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ADMIN_G = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER_ADMIN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';
const ACTION_ID = '33333333-3333-4333-8333-333333333333';
const IDEMPOTENCY_KEY = '2b0c6c4e-3c1f-4c55-9f58-5f2d7f0f6a10';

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

function sse(text: string) {
  return () =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
      { headers: { 'content-type': 'text/event-stream' }, status: 200 },
    );
}

describe('dandelion agent HTTP flow', () => {
  let app: INestApplication;
  let write: jest.SpyInstance;
  let output = '';
  const sleep = jest.fn(() => Promise.resolve());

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
        // 운영 앱처럼 연동 API의 전역 필터도 둔다. 이 모듈 컨트롤러의 필터가 먼저 잡아야 한다.
        {
          provide: APP_FILTER,
          useFactory: () =>
            new DandelionExceptionFilter({
              writeSeparately: () => Promise.resolve(),
            } as unknown as DandelionAuditLogService),
        },
      ],
    })
      .overrideProvider(DANDELION_AGENT_CONFIG)
      .useValue({ baseUrl: BASE_URL, keys: { choidolsang: [KEY_CURRENT, KEY_PREVIOUS] } })
      .overrideProvider(DANDELION_AGENT_FETCH)
      .useValue(fakeFetch)
      .overrideProvider(DANDELION_AGENT_SLEEP)
      .useValue(sleep)
      .compile();

    app = moduleRef.createNestApplication();
    // 세션 대역: 시험 헤더의 관리자 id를 세션에 넣는다(운영은 express-session).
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
    sleep.mockClear();
    prisma.dandelionAgentDecision.create.mockClear();
  });

  const agent = (path: string) => `/admin/choidolsang/agent${path}`;

  it('requires a login', async () => {
    const response = await request(app.getHttpServer()).get(agent('/conversations'));

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'login_required', message: expect.any(String) },
    });
    expect(calls).toHaveLength(0);
  });

  it.each([
    '/admin/goodplace/agent/conversations',
    '/admin/goodplace/agent/runs/22222222-2222-4222-8222-222222222222/events',
    '/admin/goodplace/follow-ups',
  ])('refuses %s to an admin without goodplace access (403)', async (path) => {
    const response = await request(app.getHttpServer()).get(path).set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('service_forbidden');
    expect(calls).toHaveLength(0);
  });

  it('answers 503 agent_unavailable for a service without a key', async () => {
    const response = await request(app.getHttpServer())
      .get('/admin/goodplace/agent/conversations')
      .set('x-test-admin', ADMIN_G);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('agent_unavailable');
    expect(calls).toHaveLength(0);
  });

  it('builds actor headers from the session and ignores browser headers', async () => {
    responses.push(json(200, { items: [], next_cursor: null }));

    const response = await request(app.getHttpServer())
      .get(agent('/conversations?limit=10'))
      .set('x-test-admin', ADMIN_C)
      .set('X-Dandelion-Actor-Id', OTHER_ADMIN)
      .set('X-Dandelion-Actor-Name', 'evil')
      .set('X-Dandelion-Actor-Role', 'admin')
      .set('Authorization', 'Bearer dek_browser');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], nextCursor: null });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(calls[0].url).toBe(`${BASE_URL}/conversations?limit=10`);
    expect(calls[0].headers).toEqual({
      accept: 'application/json',
      authorization: `Bearer ${KEY_CURRENT}`,
      'X-Dandelion-Actor-Id': ADMIN_C,
      'X-Dandelion-Actor-Name': encodeURIComponent('홍길동'),
    });
  });

  it('refuses unknown query keys', async () => {
    const response = await request(app.getHttpServer())
      .get(agent('/conversations?service=goodplace'))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('agent_invalid_request');
    expect(calls).toHaveLength(0);
  });

  it('creates a conversation with the browser idempotency key and a trimmed message', async () => {
    responses.push(
      json(201, {
        conversation: { created_at: '2026-12-01T00:00:00Z', id: CONVERSATION_ID, title: '취소' },
        message: { id: CONVERSATION_ID, seq: 1 },
        run: { id: RUN_ID, status: 'queued' },
      }),
    );

    const response = await request(app.getHttpServer())
      .post(agent('/conversations'))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ message: '  이번 달 취소가 늘었나요?  ' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      conversation: { createdAt: '2026-12-01T00:00:00Z', id: CONVERSATION_ID, title: '취소' },
      message: { id: CONVERSATION_ID, seq: 1 },
      run: { id: RUN_ID, status: 'queued' },
    });
    expect(calls[0]).toMatchObject({
      body: '{"message":"이번 달 취소가 늘었나요?"}',
      method: 'POST',
      url: `${BASE_URL}/conversations`,
    });
    expect(calls[0].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);
  });

  it.each([
    ['an actor field', { actor: { id: OTHER_ADMIN }, message: '질문' }, IDEMPOTENCY_KEY],
    ['a history field', { history: [], message: '질문' }, IDEMPOTENCY_KEY],
    ['an empty message', { message: '   ' }, IDEMPOTENCY_KEY],
    ['a message over 4000 characters', { message: 'x'.repeat(4001) }, IDEMPOTENCY_KEY],
    ['a missing idempotency key', { message: '질문' }, undefined],
    ['an idempotency key that is not a UUID', { message: '질문' }, 'retry-1'],
  ])('refuses %s with 400 before calling Dandelion', async (_label, body, key) => {
    const pending = request(app.getHttpServer())
      .post(agent('/conversations'))
      .set('x-test-admin', ADMIN_C);
    const response = await (key ? pending.set('Idempotency-Key', key) : pending).send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('agent_invalid_request');
    expect(calls).toHaveLength(0);
  });

  it('refuses an id that is not a UUID', async () => {
    const response = await request(app.getHttpServer())
      .get(agent('/runs/..%2F..%2Fme'))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('agent_invalid_request');
    expect(calls).toHaveLength(0);
  });

  it('retries the next question once after 1.5 s on 409 run_in_progress with the same key', async () => {
    responses.push(
      json(409, { error: { code: 'run_in_progress', message: 'x' } }),
      json(202, {
        message: { id: CONVERSATION_ID, seq: 3 },
        run: { id: RUN_ID, status: 'queued' },
      }),
    );

    const response = await request(app.getHttpServer())
      .post(agent(`/conversations/${CONVERSATION_ID}/messages`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ message: '다음 질문' });

    expect(response.status).toBe(202);
    expect(sleep).toHaveBeenCalledWith(1500);
    expect(calls).toHaveLength(2);
    expect(calls.map((c) => c.headers['idempotency-key'])).toEqual([
      IDEMPOTENCY_KEY,
      IDEMPOTENCY_KEY,
    ]);
    expect(calls[1].body).toBe(calls[0].body);
  });

  it('passes 409 run_in_progress when the retry also conflicts', async () => {
    responses.push(
      json(409, { error: { code: 'run_in_progress' } }),
      json(409, { error: { code: 'run_in_progress' } }),
    );

    const response = await request(app.getHttpServer())
      .post(agent(`/conversations/${CONVERSATION_ID}/messages`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ message: '다음 질문' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('run_in_progress');
    expect(calls).toHaveLength(2);
  });

  it('passes 429 Retry-After to the browser without retrying a POST', async () => {
    responses.push(json(429, { error: { code: 'rate_limited' } }, { 'retry-after': '7' }));

    const response = await request(app.getHttpServer())
      .post(agent('/conversations'))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ message: '질문' });

    expect(response.status).toBe(429);
    expect(response.headers['retry-after']).toBe('7');
    expect(response.body.error.code).toBe('agent_rate_limited');
    expect(calls).toHaveLength(1);
  });

  it('falls back to the previous key and keeps both keys out of logs and responses', async () => {
    responses.push(json(401, { error: { code: 'unauthenticated' } }), json(401, {}));

    const response = await request(app.getHttpServer())
      .get(agent(`/runs/${RUN_ID}`))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('agent_auth_failed');
    expect(calls.map((c) => c.headers.authorization)).toEqual([
      `Bearer ${KEY_CURRENT}`,
      `Bearer ${KEY_PREVIOUS}`,
    ]);
    expect(output).toContain('dandelion_agent.auth_failed');

    for (const secret of [KEY_CURRENT, KEY_PREVIOUS, BASE_URL]) {
      expect(output).not.toContain(secret);
      expect(JSON.stringify(response.body)).not.toContain(secret);
    }
  });

  it('approves with the browser key and records the decision without a body', async () => {
    responses.push(
      json(200, {
        action_log_id: 'internal',
        changes: [],
        error: null,
        id: ACTION_ID,
        irreversible: true,
        status: 'completed',
        summary: '예약 확정 완료',
        target: null,
      }),
    );

    const response = await request(app.getHttpServer())
      .post(agent(`/action-requests/${ACTION_ID}/approve`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      changes: [],
      error: null,
      id: ACTION_ID,
      irreversible: true,
      status: 'completed',
      summary: '예약 확정 완료',
      target: null,
    });
    expect(calls[0]).toMatchObject({
      body: undefined,
      method: 'POST',
      url: `${BASE_URL}/action-requests/${ACTION_ID}/approve`,
    });
    expect(calls[0].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);
    expect(prisma.dandelionAgentDecision.create).toHaveBeenCalledWith({
      data: {
        actionRequestId: ACTION_ID,
        adminId: ADMIN_C,
        adminName: '홍길동',
        decision: 'approve',
        durationMs: expect.any(Number),
        errorCode: null,
        idempotencyKey: IDEMPOTENCY_KEY,
        outcome: 'succeeded',
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        service: 'choidolsang',
        statusCode: 200,
      },
    });
  });

  it('records a failed approval when Dandelion reports an execution error', async () => {
    responses.push(
      json(200, { error: '예약을 찾지 못했습니다.', id: ACTION_ID, status: 'pending' }),
    );

    const response = await request(app.getHttpServer())
      .post(agent(`/action-requests/${ACTION_ID}/approve`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY);

    expect(response.status).toBe(200);
    expect(response.body.error).toBe('예약을 찾지 못했습니다.');
    expect(prisma.dandelionAgentDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ errorCode: 'action_failed', outcome: 'failed' }),
    });
  });

  it('rejects without a reason and records a refused decision on 409', async () => {
    responses.push(json(409, { error: { code: 'conflict', message: 'x' } }));

    const response = await request(app.getHttpServer())
      .post(agent(`/action-requests/${ACTION_ID}/reject`))
      .set('x-test-admin', ADMIN_C)
      .set('Idempotency-Key', IDEMPOTENCY_KEY)
      .send({ reason: '이유' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('agent_conflict');
    expect(calls[0].body).toBeUndefined();
    expect(prisma.dandelionAgentDecision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        decision: 'reject',
        errorCode: 'agent_conflict',
        outcome: 'rejected',
        statusCode: 409,
      }),
    });
  });

  it('requires an idempotency key to approve', async () => {
    const response = await request(app.getHttpServer())
      .post(agent(`/action-requests/${ACTION_ID}/approve`))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(400);
    expect(calls).toHaveLength(0);
    expect(prisma.dandelionAgentDecision.create).not.toHaveBeenCalled();
  });

  it('relays run events as sanitized SSE with anti-buffering headers', async () => {
    responses.push(
      sse(
        [
          'event: snapshot',
          'data: {"status":"running","progress":"시작","action_requests":[],"plan":"x"}',
          '',
          'event: query',
          'data: {"query_id":"Q1","purpose":"취소 건수","columns":["예약 · 상태"],"row_count":1,"has_more":false,"rows":[["취소"]],"sql":"SELECT"}',
          '',
          'event: done',
          'data: {"status":"completed"}',
          '',
          '',
        ].join('\n'),
      ),
    );

    const response = await request(app.getHttpServer())
      .get(agent(`/runs/${RUN_ID}/events`))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(response.headers['cache-control']).toBe('no-store, no-transform');
    expect(response.headers['x-accel-buffering']).toBe('no');
    expect(calls[0].url).toBe(`${BASE_URL}/runs/${RUN_ID}/events`);
    expect(calls[0].headers.accept).toBe('text/event-stream');
    expect(response.text).toBe(
      [
        'event: snapshot',
        'data: {"actionRequests":[],"progress":"시작","status":"running"}',
        '',
        'event: query',
        'data: {"columns":["예약 · 상태"],"hasMore":false,"purpose":"취소 건수","queryId":"Q1","rowCount":1,"rows":[["취소"]],"truncated":false}',
        '',
        'event: done',
        'data: {"status":"completed"}',
        '',
        '',
      ].join('\n'),
    );
  });

  it('answers a JSON error before any SSE header when the run is not found', async () => {
    responses.push(json(404, { error: { code: 'not_found' } }));

    const response = await request(app.getHttpServer())
      .get(agent(`/runs/${RUN_ID}/events`))
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body.error.code).toBe('agent_not_found');
  });

  it('lists follow-ups through /admin/<service>/follow-ups', async () => {
    responses.push(
      json(200, {
        items: [
          {
            action: {
              actor_name: '홍길동',
              executed_at: '2026-11-30T00:00:00Z',
              summary: null,
              type: '예약 취소',
            },
            evaluated_at: null,
            goal: '취소 줄이기',
            id: ACTION_ID,
            metric_summary: '취소 수',
            observe_days: 7,
            observe_until: null,
            status: 'observing',
          },
        ],
        next_cursor: null,
      }),
    );

    const response = await request(app.getHttpServer())
      .get('/admin/choidolsang/follow-ups?limit=20')
      .set('x-test-admin', ADMIN_C);

    expect(response.status).toBe(200);
    expect(response.body.items[0]).toMatchObject({
      id: ACTION_ID,
      observeDays: 7,
      status: 'observing',
    });
    expect(calls[0].url).toBe(`${BASE_URL}/follow-ups?limit=20`);
  });
});
