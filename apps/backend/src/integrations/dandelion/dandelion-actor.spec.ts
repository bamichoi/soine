// biome-ignore-all lint/style/useNamingConvention: 본문 context 필드(run_id, action_request_id)와 환경변수 이름을 그대로 쓴다.
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  DandelionActorConfigError,
  DandelionActorGuard,
  DandelionActorOptional,
  loadDandelionActorConfig,
} from './dandelion-actor';
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DandelionError } from './dandelion-errors';
import type { AuthenticatedDandelionContext, DandelionRequest } from './dandelion-request';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RUN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTION_REQUEST_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

class BusinessController {
  handle() {
    return null;
  }
}

@DandelionActorOptional()
class PingController {
  handle() {
    return null;
  }
}

function buildRequest(body: unknown, service: 'choidolsang' | 'goodplace' = 'choidolsang') {
  return {
    body,
    dandelion: {
      action: 'inquiry.status',
      audited: false,
      auth: {
        idempotencyKey: 'key-0001-abcdef',
        keyId: `dnd-${service}-01`,
        requestHash: 'f'.repeat(64),
        secretSlot: 0,
        service,
      },
      clientIp: '10.0.0.1',
      method: 'POST',
      path: '/integrations/dandelion/v1/choidolsang/inquiries/x/status',
      requestId: '11111111-1111-4111-8111-111111111111',
      startedAt: Date.now(),
    },
  } as unknown as DandelionRequest & { dandelion: AuthenticatedDandelionContext };
}

function contextFor(request: DandelionRequest, controller: new () => object = BusinessController) {
  return {
    getClass: () => controller,
    getHandler: () => (controller.prototype as { handle: () => null }).handle,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

/** findUnique: 그 직원·서비스 권한 행이 있으면 이름을 돌려준다 */
function setup({
  required = false,
  admins = { [`${ADMIN_ID}:choidolsang`]: '홍길동' } as Record<string, string>,
} = {}) {
  const findUnique = jest.fn(
    ({ where }: { where: { adminId_service: { adminId: string; service: string } } }) => {
      const { adminId, service } = where.adminId_service;
      const name = admins[`${adminId}:${service}`];
      return Promise.resolve(name ? { admin: { name } } : null);
    },
  );
  const prisma = { adminServiceAccess: { findUnique } } as unknown as PrismaService;
  const guard = new DandelionActorGuard(new Reflector(), { required }, prisma);

  return { findUnique, guard };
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

  throw new Error('expected the guard to reject');
}

describe('loadDandelionActorConfig', () => {
  it('defaults to not required during the transition', () => {
    expect(loadDandelionActorConfig({})).toEqual({ required: false });
    expect(loadDandelionActorConfig({ DANDELION_ACTOR_REQUIRED: '' })).toEqual({
      required: false,
    });
  });

  it.each([
    ['true', true],
    ['false', false],
    [' TRUE ', true],
  ])('reads %p', (value, required) => {
    expect(loadDandelionActorConfig({ DANDELION_ACTOR_REQUIRED: value })).toEqual({ required });
  });

  it('refuses to start with an unknown value', () => {
    expect(() => loadDandelionActorConfig({ DANDELION_ACTOR_REQUIRED: 'yes' })).toThrow(
      DandelionActorConfigError,
    );
  });
});

describe('DandelionActorGuard (ADR-0021 7)', () => {
  let write: jest.SpyInstance;

  beforeEach(() => {
    write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    write.mockRestore();
  });

  it('accepts a missing actor when not required and logs it', async () => {
    const { findUnique, guard } = setup({ required: false });
    const request = buildRequest({ status: 'rejected' });

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.dandelion.actor).toBeUndefined();
    expect(request.body).toEqual({ status: 'rejected' });
    expect(findUnique).not.toHaveBeenCalled();
    expect(String(write.mock.calls[0]?.[0])).toContain('"event":"dandelion.actor_missing"');
  });

  it('answers 400 actor for a missing actor when required', async () => {
    const { guard } = setup({ required: true });
    const error = await errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ status: 'rejected' }))),
    );

    expect(error.status).toBe(400);
    expect(error.code).toBe('INVALID_REQUEST');
    expect(error.details).toEqual({ fields: ['actor'] });
  });

  it('does not require an actor on ping even when required', async () => {
    const { guard } = setup({ required: true });
    const request = buildRequest({});

    await expect(guard.canActivate(contextFor(request, PingController))).resolves.toBe(true);
    expect(write).not.toHaveBeenCalled();
  });

  it('validates an actor sent to ping', async () => {
    const { guard } = setup({ required: false });
    const error = await errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ actor: { id: 'x' } }), PingController)),
    );

    expect(error.details).toEqual({ fields: ['actor.id'] });
  });

  it.each([
    ['null', null, ['actor']],
    ['an array', [ADMIN_ID], ['actor']],
    ['a string', ADMIN_ID, ['actor']],
    ['an unknown field', { id: ADMIN_ID, role: 'admin' }, ['actor']],
    ['no id', { name: '홍길동' }, ['actor.id']],
    ['a non-UUID id', { id: 'admin-1' }, ['actor.id']],
    ['a number id', { id: 1 }, ['actor.id']],
    ['an empty name', { id: ADMIN_ID, name: '' }, ['actor.name']],
    ['a too long name', { id: ADMIN_ID, name: '가'.repeat(101) }, ['actor.name']],
    ['a non-string name', { id: ADMIN_ID, name: 7 }, ['actor.name']],
    ['a bad id and name', { id: 'x', name: null }, ['actor.id', 'actor.name']],
  ])('answers 400 for an actor with %s regardless of the setting', async (_label, actor, fields) => {
    for (const required of [false, true]) {
      const { findUnique, guard } = setup({ required });
      const request = buildRequest({ actor, status: 'rejected' });
      const error = await errorOf(() => guard.canActivate(contextFor(request)));

      expect(error.status).toBe(400);
      expect(error.details).toEqual({ fields });
      // 형식이 틀리면 감사 로그 actor_id를 채우지 않는다(7-3).
      expect(request.dandelion.actor).toBeUndefined();
      expect(findUnique).not.toHaveBeenCalled();
    }
  });

  it('answers 403 actor_not_allowed for an unknown admin', async () => {
    const { guard } = setup();
    const otherId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const request = buildRequest({ actor: { id: otherId, name: '홍길동' } });
    const error = await errorOf(() => guard.canActivate(contextFor(request)));

    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.details).toEqual({ reason: 'actor_not_allowed' });
    // 형식은 맞으므로 id는 남기고, 확인되지 않은 이름은 남기지 않는다.
    expect(request.dandelion.actor).toEqual({ id: otherId, name: null });
  });

  it('answers 403 when the admin lacks the key service', async () => {
    const { findUnique, guard } = setup({
      admins: { [`${ADMIN_ID}:goodplace`]: '홍길동' },
    });
    const error = await errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ actor: { id: ADMIN_ID } }))),
    );

    expect(error.status).toBe(403);
    expect(error.details).toEqual({ reason: 'actor_not_allowed' });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { adminId_service: { adminId: ADMIN_ID, service: 'choidolsang' } },
      }),
    );
  });

  it('records the soine name, not the body name, and strips actor before the DTO', async () => {
    const { guard } = setup();
    const request = buildRequest({
      actor: { id: ADMIN_ID.toUpperCase(), name: '다른 이름' },
      status: 'rejected',
    });

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.dandelion.actor).toEqual({ id: ADMIN_ID, name: '홍길동' });
    expect(request.body).toEqual({ status: 'rejected' });
  });

  it('accepts an actor without a name', async () => {
    const { guard } = setup({ required: true });
    const request = buildRequest({ actor: { id: ADMIN_ID } });

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.dandelion.actor).toEqual({ id: ADMIN_ID, name: '홍길동' });
  });

  it('records context and strips it before the DTO', async () => {
    const { guard } = setup();
    const request = buildRequest({
      actor: { id: ADMIN_ID },
      context: { action_request_id: ACTION_REQUEST_ID.toUpperCase(), run_id: RUN_ID },
      status: 'rejected',
    });

    await guard.canActivate(contextFor(request));
    expect(request.dandelion.runContext).toEqual({
      actionRequestId: ACTION_REQUEST_ID,
      runId: RUN_ID,
    });
    expect(request.body).toEqual({ status: 'rejected' });
  });

  it('accepts context with only one id', async () => {
    const { guard } = setup();
    const request = buildRequest({ actor: { id: ADMIN_ID }, context: { run_id: RUN_ID } });

    await guard.canActivate(contextFor(request));
    expect(request.dandelion.runContext).toEqual({ actionRequestId: null, runId: RUN_ID });
  });

  it.each([
    ['null', null, ['context']],
    ['an unknown field', { run_id: RUN_ID, runId: RUN_ID }, ['context']],
    ['camelCase names', { actionRequestId: ACTION_REQUEST_ID }, ['context']],
    ['a non-UUID run id', { run_id: 'run-1' }, ['context.run_id']],
    [
      'two bad ids',
      { action_request_id: 3, run_id: '' },
      ['context.run_id', 'context.action_request_id'],
    ],
  ])('answers 400 for context with %s', async (_label, context, fields) => {
    const { guard } = setup();
    const request = buildRequest({ actor: { id: ADMIN_ID }, context });
    const error = await errorOf(() => guard.canActivate(contextFor(request)));

    expect(error.status).toBe(400);
    expect(error.details).toEqual({ fields });
    expect(request.dandelion.runContext).toBeUndefined();
    // actor 형식은 맞았으므로 id는 남는다.
    expect(request.dandelion.actor).toEqual({ id: ADMIN_ID, name: null });
  });

  it('reports actor and context field errors together', async () => {
    const { guard } = setup();
    const error = await errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ actor: {}, context: { run_id: 'x' } }))),
    );

    expect(error.details).toEqual({ fields: ['actor.id', 'context.run_id'] });
  });

  it('turns a database connection failure into 503', async () => {
    const { findUnique, guard } = setup();
    findUnique.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('timeout', { clientVersion: 'x', code: 'P1001' }),
    );
    const error = await errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ actor: { id: ADMIN_ID } }))),
    );

    expect(error.status).toBe(503);
  });

  it('leaves a non-object body to the DTO validation', async () => {
    const { guard } = setup({ required: false });
    const request = buildRequest([{ actor: { id: 'x' } }]);

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.body).toEqual([{ actor: { id: 'x' } }]);
  });
});

describe('DandelionAuditLogService.buildRow with an actor', () => {
  it('writes actor and context columns', () => {
    const audit = new DandelionAuditLogService({} as PrismaService);
    const request = buildRequest({});
    request.dandelion.actor = { id: ADMIN_ID, name: '홍길동' };
    request.dandelion.runContext = { actionRequestId: ACTION_REQUEST_ID, runId: RUN_ID };

    expect(audit.buildRow(request.dandelion, { outcome: 'succeeded', statusCode: 200 })).toEqual(
      expect.objectContaining({
        actionRequestId: ACTION_REQUEST_ID,
        actorId: ADMIN_ID,
        actorName: '홍길동',
        runId: RUN_ID,
      }),
    );
  });

  it('leaves the columns empty without an actor', () => {
    const audit = new DandelionAuditLogService({} as PrismaService);
    const row = audit.buildRow(buildRequest({}).dandelion, {
      outcome: 'succeeded',
      statusCode: 200,
    });

    expect(row).toEqual(
      expect.objectContaining({
        actionRequestId: null,
        actorId: null,
        actorName: null,
        runId: null,
      }),
    );
  });
});
