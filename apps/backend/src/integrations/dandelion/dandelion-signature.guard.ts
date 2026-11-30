// 단델리온 연동 가드 (ADR-0020 3-8). 사람이 확정해야 함: 인증 순서와 401·403 기준.
//
// 검사 순서
//  1. (경로가 연동 접두사인지는 라우팅이 정한다)
//  2. IP별 인증 실패 한도 → 429
//  3. 연동 설정 없음 → 503
//  -  쿼리 문자열 → 400, 정규화되지 않은 경로 → 404, JSON이 아닌 본문 → 400 (서명 전 검사, 3-5·3-6)
//  4. 헤더 3개 존재·형식 → 401 missing_headers, 멱등 키 없음·형식 틀림 → 400 IDEMPOTENCY_KEY_REQUIRED
//  5. 시각 범위 → 401 timestamp_out_of_range
//  6. 키 id 찾기 + 서명 검증 → 401 invalid_signature (모르는 키 id와 서명 불일치를 구분하지 않는다)
//  7. 키가 꺼져 있음 → 403 key_disabled
//  8. 키의 서비스 ≠ 엔드포인트 서비스 → 403 service_not_allowed
//  9. 키별 한도 → 429
//  (다음 가드 DandelionActorGuard: actor·context 형식 → 400, 없는 직원·권한 없음 → 403 (ADR-0021 7))
//  (10. DTO 검증은 전역 ValidationPipe → 400, 11. 멱등·업무는 DandelionIdempotencyService)
// 누구인지 확인 못 하면 401, 누구인지는 맞지만 허락되지 않으면 403.
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { Reflector } from '@nestjs/core';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import {
  DANDELION_HEADERS,
  DANDELION_IDEMPOTENCY_KEY_PATTERN,
  DANDELION_KEY_ID_MAX_LENGTH,
  DANDELION_SIGNATURE_PATTERN,
  DANDELION_TIMESTAMP_PATTERN,
  DANDELION_V1_PREFIX,
  EMPTY_BODY_SHA256,
} from './dandelion-constants';
import { DandelionError } from './dandelion-errors';
import type { DandelionKey, DandelionKeyConfig } from './dandelion-keys';
import type { DandelionRateLimiter } from './dandelion-rate-limiter';
import {
  DANDELION_ACTION_KEY,
  DANDELION_SERVICE_KEY,
  type DandelionActionMeta,
  type DandelionRequest,
  type DandelionRequestContext,
  type DandelionServiceRequirement,
  getDandelionContext,
} from './dandelion-request';
import {
  computeRequestHash,
  isTimestampInRange,
  matchSignature,
  sha256Hex,
} from './dandelion-signature';

export const DANDELION_KEY_CONFIG = Symbol('DANDELION_KEY_CONFIG');
export const DANDELION_RATE_LIMITER = Symbol('DANDELION_RATE_LIMITER');
export const DANDELION_CLOCK = Symbol('DANDELION_CLOCK');

/** 접두사 아래 경로. 빈 조각(`//`), `.`·`..` 조각, 끝 `/`는 맞지 않는다. */
const CANONICAL_PATH = new RegExp(
  `^${DANDELION_V1_PREFIX.replace(/[/.]/g, '\\$&')}(/[A-Za-z0-9_~%-][A-Za-z0-9._~%-]*)+$`,
);

function header(request: DandelionRequest, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function hasBody(request: DandelionRequest): boolean {
  const length = request.headers['content-length'];
  return (
    (length !== undefined && length !== '0') || request.headers['transfer-encoding'] !== undefined
  );
}

function isJsonContentType(request: DandelionRequest): boolean {
  const type = (request.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
  return type === 'application/json';
}

@Injectable()
export class DandelionSignatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DANDELION_KEY_CONFIG) private readonly config: DandelionKeyConfig,
    @Inject(DANDELION_RATE_LIMITER) private readonly limiter: DandelionRateLimiter,
    @Inject(DANDELION_CLOCK) private readonly now: () => number,
    private readonly audit: DandelionAuditLogService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const requirement = this.reflector.getAllAndOverride<DandelionServiceRequirement | undefined>(
      DANDELION_SERVICE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requirement) {
      throw new Error('DandelionSignatureGuard requires @DandelionService()');
    }

    const request = context.switchToHttp().getRequest<DandelionRequest>();
    const ctx = this.prepareContext(context, request);
    const ip = ctx.clientIp ?? 'unknown';

    this.checkGates(request, ip);
    const headers = this.readHeaders(ctx, request, ip);
    const key = this.authenticate(ctx, request, ip, headers);
    this.authorize(key, requirement);

    return true;
  }

  /** 감사 로그용 동작 이름·대상을 채운다. */
  private prepareContext(
    context: ExecutionContext,
    request: DandelionRequest,
  ): DandelionRequestContext {
    const ctx = getDandelionContext(request);
    const meta = this.reflector.get<DandelionActionMeta | undefined>(
      DANDELION_ACTION_KEY,
      context.getHandler(),
    );
    const target = meta?.targetParam ? request.params?.[meta.targetParam] : undefined;

    ctx.action = meta?.action ?? 'unknown';
    ctx.targetType = meta?.targetType ?? null;
    ctx.targetId = typeof target === 'string' ? target : null;
    return ctx;
  }

  /** 2. IP 한도, 3. 연동 설정, 서명 전 요청 모양 검사 */
  private checkGates(request: DandelionRequest, ip: string): void {
    const ipDecision = this.limiter.checkIp(ip);

    if (!ipDecision.allowed) {
      throw new DandelionError('RATE_LIMITED', {}, ipDecision.retryAfterSeconds);
    }

    if (!this.config.enabled) {
      throw new DandelionError('SERVICE_UNAVAILABLE', {}, 60);
    }

    this.checkRequestShape(request);
  }

  /** 4. 헤더 존재·형식 */
  private readHeaders(ctx: DandelionRequestContext, request: DandelionRequest, ip: string) {
    const keyId = header(request, DANDELION_HEADERS.keyId);
    const timestamp = header(request, DANDELION_HEADERS.timestamp);
    const signature = header(request, DANDELION_HEADERS.signature);

    if (
      !(keyId && timestamp && signature) ||
      keyId.length > DANDELION_KEY_ID_MAX_LENGTH ||
      !DANDELION_TIMESTAMP_PATTERN.test(timestamp) ||
      !DANDELION_SIGNATURE_PATTERN.test(signature)
    ) {
      throw this.unauthorized(ctx, ip, keyId, 'missing_headers');
    }

    const idempotencyKey = header(request, DANDELION_HEADERS.idempotencyKey);

    if (!(idempotencyKey && DANDELION_IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey))) {
      throw new DandelionError('IDEMPOTENCY_KEY_REQUIRED');
    }

    return { idempotencyKey, keyId, signature, timestamp };
  }

  /** 5. 시각, 6. 키 id + 서명. 통과하면 ctx.auth를 채운다. */
  private authenticate(
    ctx: DandelionRequestContext,
    request: DandelionRequest,
    ip: string,
    headers: { idempotencyKey: string; keyId: string; signature: string; timestamp: string },
  ): DandelionKey {
    const { idempotencyKey, keyId, signature, timestamp } = headers;

    if (!isTimestampInRange(timestamp, this.now())) {
      throw this.unauthorized(ctx, ip, keyId, 'timestamp_out_of_range');
    }

    // 파싱된 req.body를 다시 직렬화하지 않고 원본 바이트로 해시한다(3-5).
    const bodySha256 = request.rawBody ? sha256Hex(request.rawBody) : EMPTY_BODY_SHA256;
    const key = this.config.keys.get(keyId);
    const slot = matchSignature(key?.secrets ?? [], signature, {
      bodySha256,
      idempotencyKey,
      method: ctx.method,
      pathWithQuery: request.originalUrl,
      timestamp,
    });

    if (!key || slot === null) {
      throw this.unauthorized(ctx, ip, keyId, 'invalid_signature');
    }

    ctx.auth = {
      idempotencyKey,
      keyId: key.keyId,
      requestHash: computeRequestHash(ctx.method, ctx.path, bodySha256),
      secretSlot: slot,
      service: key.service,
    };
    return key;
  }

  /** 7. 꺼진 키, 8. 서비스, 9. 키별 한도 */
  private authorize(key: DandelionKey, requirement: DandelionServiceRequirement): void {
    if (key.disabled) {
      throw new DandelionError('FORBIDDEN', { reason: 'key_disabled' });
    }

    if (requirement !== 'any' && requirement !== key.service) {
      throw new DandelionError('FORBIDDEN', { reason: 'service_not_allowed' });
    }

    const keyDecision = this.limiter.consumeKey(key.keyId);

    if (!keyDecision.allowed) {
      throw new DandelionError('RATE_LIMITED', {}, keyDecision.retryAfterSeconds);
    }
  }

  /** 쿼리 문자열·경로 모양·본문 형식. 서명보다 먼저 본다. */
  private checkRequestShape(request: DandelionRequest): void {
    if (request.originalUrl.includes('?')) {
      throw new DandelionError('INVALID_REQUEST', { reason: 'query_not_allowed' });
    }

    if (!CANONICAL_PATH.test(request.originalUrl)) {
      throw new DandelionError('NOT_FOUND', { resource: 'route' });
    }

    if (hasBody(request) && !isJsonContentType(request)) {
      throw new DandelionError('INVALID_REQUEST', { reason: 'content_type_must_be_json' });
    }
  }

  private unauthorized(
    ctx: DandelionRequestContext,
    ip: string,
    receivedKeyId: string | undefined,
    reason: 'missing_headers' | 'timestamp_out_of_range' | 'invalid_signature',
  ): DandelionError {
    this.limiter.recordAuthFailure(ip);
    this.audit.logAuthFailure(ctx, receivedKeyId, reason);
    return new DandelionError('UNAUTHORIZED', { reason });
  }
}
