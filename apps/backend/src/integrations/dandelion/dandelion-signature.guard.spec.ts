// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DandelionError } from './dandelion-errors';
import { loadDandelionKeyConfig } from './dandelion-keys';
import { DandelionRateLimiter } from './dandelion-rate-limiter';
import {
  DandelionAction,
  type DandelionRequest,
  DandelionService,
  type DandelionServiceRequirement,
} from './dandelion-request';
import { formatSignatureHeader, sha256Hex } from './dandelion-signature';
import { DandelionSignatureGuard } from './dandelion-signature.guard';

// 가짜 비밀(hex 64자)
const CHOIDOLSANG_SECRET = '1'.repeat(64);
const CHOIDOLSANG_OLD_SECRET = '2'.repeat(64);
const GOODPLACE_SECRET = '3'.repeat(64);
const DISABLED_SECRET = '4'.repeat(64);
const NOW = 1_796_000_000_000;
const PATH =
  '/integrations/dandelion/v1/choidolsang/inquiries/11111111-1111-4111-8111-111111111111/status';
const BODY = '{"status":"pending","expectedStatus":"rejected"}';

// 테스트 전용 컨트롤러: 1차에는 굿플레이스 엔드포인트가 없으므로 service_not_allowed를 여기서 확인한다(1-3).
@DandelionService('choidolsang')
class ChoidolsangTestController {
  @DandelionAction('inquiry.status', { targetParam: 'inquiryId', targetType: 'inquiry' })
  handle() {
    return null;
  }
}

@DandelionService('goodplace')
class GoodplaceTestController {
  handle() {
    return null;
  }
}

@DandelionService('any')
class AnyTestController {
  handle() {
    return null;
  }
}

class UndecoratedController {
  handle() {
    return null;
  }
}

const CONTROLLERS: Record<DandelionServiceRequirement | 'none', new () => { handle(): null }> = {
  any: AnyTestController,
  choidolsang: ChoidolsangTestController,
  goodplace: GoodplaceTestController,
  none: UndecoratedController,
};

type RequestOptions = {
  keyId?: string;
  secret?: string;
  timestamp?: string;
  idempotencyKey?: string | null;
  path?: string;
  signedPath?: string;
  body?: string;
  signedBody?: string;
  contentType?: string;
  omit?: string[];
  ip?: string;
};

function buildRequest(options: RequestOptions = {}): DandelionRequest {
  const keyId = options.keyId ?? 'dnd-choidolsang-01';
  const timestamp = options.timestamp ?? String(NOW / 1000);
  const idempotencyKey =
    options.idempotencyKey === undefined ? 'key-0001-abcdef' : options.idempotencyKey;
  const path = options.path ?? PATH;
  const body = options.body ?? BODY;
  const signature = formatSignatureHeader(options.secret ?? CHOIDOLSANG_SECRET, {
    bodySha256: sha256Hex(options.signedBody ?? body),
    idempotencyKey: idempotencyKey ?? '',
    method: 'POST',
    pathWithQuery: options.signedPath ?? path,
    timestamp,
  });
  const headers: Record<string, string> = {
    'content-length': String(Buffer.byteLength(body)),
    'content-type': options.contentType ?? 'application/json',
    'x-dandelion-key-id': keyId,
    'x-dandelion-signature': signature,
    'x-dandelion-timestamp': timestamp,
  };

  if (idempotencyKey !== null) {
    headers['idempotency-key'] = idempotencyKey;
  }

  for (const name of options.omit ?? []) {
    delete headers[name];
  }

  return {
    headers,
    ip: options.ip ?? '10.0.0.1',
    method: 'POST',
    originalUrl: path,
    params: { inquiryId: '11111111-1111-4111-8111-111111111111' },
    rawBody: body ? Buffer.from(body, 'utf8') : undefined,
  } as unknown as DandelionRequest;
}

function contextFor(request: DandelionRequest, controller = CONTROLLERS.choidolsang) {
  return {
    getClass: () => controller,
    getHandler: () => controller.prototype.handle,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function setup(env?: NodeJS.ProcessEnv) {
  const config = loadDandelionKeyConfig(
    env ?? {
      DANDELION_DISABLED_KEY_IDS: 'dnd-choidolsang-02',
      DANDELION_HMAC_DND_CHOIDOLSANG_01: CHOIDOLSANG_SECRET,
      DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS: CHOIDOLSANG_OLD_SECRET,
      DANDELION_HMAC_DND_CHOIDOLSANG_02: DISABLED_SECRET,
      DANDELION_HMAC_DND_GOODPLACE_01: GOODPLACE_SECRET,
    },
  );
  const limiter = new DandelionRateLimiter(() => NOW);
  const audit = { logAuthFailure: jest.fn() } as unknown as DandelionAuditLogService;
  const guard = new DandelionSignatureGuard(new Reflector(), config, limiter, () => NOW, audit);

  return { audit, guard, limiter };
}

function errorOf(run: () => unknown): DandelionError {
  try {
    run();
  } catch (error) {
    if (error instanceof DandelionError) {
      return error;
    }

    throw error;
  }

  throw new Error('expected the guard to reject');
}

describe('DandelionSignatureGuard (ADR-0020 3-8)', () => {
  it('passes a correctly signed request and records who called', () => {
    const { guard } = setup();
    const request = buildRequest();

    expect(guard.canActivate(contextFor(request))).toBe(true);
    expect(request.dandelion?.auth).toEqual({
      idempotencyKey: 'key-0001-abcdef',
      keyId: 'dnd-choidolsang-01',
      requestHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      secretSlot: 0,
      service: 'choidolsang',
    });
    expect(request.dandelion).toMatchObject({
      action: 'inquiry.status',
      targetId: '11111111-1111-4111-8111-111111111111',
      targetType: 'inquiry',
    });
  });

  it('accepts the previous secret as slot 1', () => {
    const { guard } = setup();
    const request = buildRequest({ secret: CHOIDOLSANG_OLD_SECRET });

    guard.canActivate(contextFor(request));
    expect(request.dandelion?.auth?.secretSlot).toBe(1);
  });

  it.each([
    'x-dandelion-key-id',
    'x-dandelion-timestamp',
    'x-dandelion-signature',
  ])('answers 401 missing_headers without %s', (name) => {
    const { audit, guard } = setup();
    const error = errorOf(() => guard.canActivate(contextFor(buildRequest({ omit: [name] }))));

    expect(error.status).toBe(401);
    expect(error.details).toEqual({ reason: 'missing_headers' });
    expect(audit.logAuthFailure).toHaveBeenCalled();
  });

  it('answers 401 missing_headers for a malformed signature header', () => {
    const { guard } = setup();
    const request = buildRequest();
    request.headers['x-dandelion-signature'] = String(
      request.headers['x-dandelion-signature'],
    ).toUpperCase();

    expect(errorOf(() => guard.canActivate(contextFor(request))).details).toEqual({
      reason: 'missing_headers',
    });
  });

  it.each([
    ['missing', null],
    ['too short', 'short'],
    ['with spaces', 'has spaces here'],
  ])('answers 400 IDEMPOTENCY_KEY_REQUIRED when the key is %s', (_label, value) => {
    const { guard } = setup();
    const error = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ idempotencyKey: value }))),
    );

    expect(error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it.each([
    ['301 seconds old', String(NOW / 1000 - 301), true],
    ['301 seconds ahead', String(NOW / 1000 + 301), true],
    ['300 seconds old', String(NOW / 1000 - 300), false],
  ])('checks the timestamp window: %s', (_label, timestamp, rejected) => {
    const { guard } = setup();
    const run = () => guard.canActivate(contextFor(buildRequest({ timestamp })));

    if (rejected) {
      expect(errorOf(run).details).toEqual({ reason: 'timestamp_out_of_range' });
    } else {
      expect(run()).toBe(true);
    }
  });

  it('treats an unknown key id and a wrong signature the same way', () => {
    const { guard } = setup();
    const unknown = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ keyId: 'dnd-choidolsang-09' }))),
    );
    const wrong = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ secret: GOODPLACE_SECRET }))),
    );

    expect(unknown.toBody()).toEqual(wrong.toBody());
    expect(unknown.details).toEqual({ reason: 'invalid_signature' });
  });

  it('rejects a signature made for another path or body', () => {
    const { guard } = setup();

    expect(
      errorOf(() => guard.canActivate(contextFor(buildRequest({ signedPath: `${PATH}x` })))).status,
    ).toBe(401);
    expect(
      errorOf(() => guard.canActivate(contextFor(buildRequest({ signedBody: `${BODY} ` })))).status,
    ).toBe(401);
  });

  it('checks the signature before the disabled flag (401 first, then 403 key_disabled)', () => {
    const { guard } = setup();
    const badSignature = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ keyId: 'dnd-choidolsang-02' }))),
    );
    const disabled = errorOf(() =>
      guard.canActivate(
        contextFor(buildRequest({ keyId: 'dnd-choidolsang-02', secret: DISABLED_SECRET })),
      ),
    );

    expect(badSignature.status).toBe(401);
    expect(disabled.status).toBe(403);
    expect(disabled.details).toEqual({ reason: 'key_disabled' });
  });

  it('answers 403 service_not_allowed when the key belongs to another service', () => {
    const { guard } = setup();
    const goodplaceOnChoidolsang = errorOf(() =>
      guard.canActivate(
        contextFor(buildRequest({ keyId: 'dnd-goodplace-01', secret: GOODPLACE_SECRET })),
      ),
    );
    const choidolsangOnGoodplace = errorOf(() =>
      guard.canActivate(contextFor(buildRequest(), CONTROLLERS.goodplace)),
    );

    expect(goodplaceOnChoidolsang.details).toEqual({ reason: 'service_not_allowed' });
    expect(choidolsangOnGoodplace.details).toEqual({ reason: 'service_not_allowed' });
  });

  it('lets both service keys through an any-service endpoint (ping)', () => {
    const { guard } = setup();

    expect(
      guard.canActivate(
        contextFor(
          buildRequest({ keyId: 'dnd-goodplace-01', secret: GOODPLACE_SECRET }),
          CONTROLLERS.any,
        ),
      ),
    ).toBe(true);
    expect(guard.canActivate(contextFor(buildRequest(), CONTROLLERS.any))).toBe(true);
  });

  it('answers 503 when no integration key is configured', () => {
    const { guard } = setup({});

    expect(errorOf(() => guard.canActivate(contextFor(buildRequest()))).code).toBe(
      'SERVICE_UNAVAILABLE',
    );
  });

  it('rejects a query string before checking the signature', () => {
    const { guard } = setup();
    const error = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ path: `${PATH}?a=1` }))),
    );

    expect(error.code).toBe('INVALID_REQUEST');
  });

  it.each([
    `${PATH}/`,
    PATH.replace('/v1/', '/v1//'),
    PATH.replace('/v1/', '/v1/./'),
  ])('answers 404 route for a non-canonical path %s', (path) => {
    const { guard } = setup();

    expect(errorOf(() => guard.canActivate(contextFor(buildRequest({ path })))).details).toEqual({
      resource: 'route',
    });
  });

  it('accepts only a JSON body', () => {
    const { guard } = setup();
    const error = errorOf(() =>
      guard.canActivate(contextFor(buildRequest({ contentType: 'text/plain' }))),
    );

    expect(error.code).toBe('INVALID_REQUEST');
  });

  it('blocks an IP with 429 after 20 authentication failures in a minute', () => {
    const { guard } = setup();

    for (let index = 0; index < 20; index += 1) {
      errorOf(() => guard.canActivate(contextFor(buildRequest({ secret: GOODPLACE_SECRET }))));
    }

    const blocked = errorOf(() => guard.canActivate(contextFor(buildRequest())));
    expect(blocked.code).toBe('RATE_LIMITED');
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    // 다른 IP는 그대로 통과한다.
    expect(guard.canActivate(contextFor(buildRequest({ ip: '10.0.0.2' })))).toBe(true);
  });

  it('limits each key to a burst of 20 requests', () => {
    const { guard } = setup();

    for (let index = 0; index < 20; index += 1) {
      guard.canActivate(contextFor(buildRequest()));
    }

    const limited = errorOf(() => guard.canActivate(contextFor(buildRequest())));
    expect(limited.code).toBe('RATE_LIMITED');
    expect(limited.retryAfterSeconds).toBe(1);
  });

  it('refuses a controller without @DandelionService', () => {
    const { guard } = setup();

    expect(() => guard.canActivate(contextFor(buildRequest(), CONTROLLERS.none))).toThrow(
      'requires @DandelionService',
    );
  });
});
