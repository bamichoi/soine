import { randomUUID } from 'node:crypto';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import { DANDELION_PATH_PREFIX, type DandelionServiceName } from './dandelion-constants';

/** 서명 검증을 통과한 요청의 정보 (가드가 채운다) */
export type DandelionAuth = {
  keyId: string;
  service: DandelionServiceName;
  /** 0 = 현재 비밀, 1 = 이전 비밀 */
  secretSlot: number;
  idempotencyKey: string;
  /** SHA-256(<메서드>\n<경로>\n<본문 SHA-256 hex>) */
  requestHash: string;
};

export type DandelionRequestContext = {
  /** 응답 헤더 X-Request-Id, 감사 로그 requestId */
  requestId: string;
  startedAt: number;
  clientIp: string | null;
  method: string;
  /** req.originalUrl (경로 + 쿼리, 요청 그대로) */
  path: string;
  /** 인증을 통과했으면 채워진다. 없으면 감사 로그를 DB에 쓰지 않는다. */
  auth?: DandelionAuth;
  /** 감사 로그의 동작 이름(예: inquiry.reject). 가드가 @DandelionAction에서 채우고, 업무 처리에서 바꿀 수 있다. */
  action?: string;
  targetType?: string | null;
  targetId?: string | null;
  /**
   * 본문 actor(ADR-0021 7). DandelionActorGuard가 채운다. id는 형식이 맞을 때만,
   * name은 직원·권한 확인을 통과했을 때의 soine DB 이름(본문 actor.name이 아님).
   */
  actor?: { id: string; name: string | null };
  /** 본문 context(run_id, action_request_id). 형식이 맞을 때만 채운다. */
  runContext?: { runId: string | null; actionRequestId: string | null };
  /** 감사 로그를 이미 썼는지(오류 필터가 두 번 쓰지 않게) */
  audited: boolean;
};

export type DandelionRequest = Request & {
  dandelion?: DandelionRequestContext;
  /** NestFactory.create(..., { rawBody: true })가 JSON 본문의 원본 바이트를 남긴다 */
  rawBody?: Buffer;
};

/** 연동 경로인지. /integrations/dandelion 아래 모든 요청(없는 경로, 본문 파싱 실패 포함)에 연동 오류 형식을 쓴다. */
// Express 라우팅은 대소문자를 가리지 않으므로 여기서도 가리지 않는다(정확한 경로 검사는 가드가 한다).
export function isDandelionPath(url: string): boolean {
  const path = url.toLowerCase();
  return (
    path === DANDELION_PATH_PREFIX ||
    path.startsWith(`${DANDELION_PATH_PREFIX}/`) ||
    path.startsWith(`${DANDELION_PATH_PREFIX}?`)
  );
}

/** 요청마다 한 번 만든다. 가드보다 먼저 실패한 요청(404, 본문 파싱 실패)도 X-Request-Id를 받는다. */
export function getDandelionContext(request: DandelionRequest): DandelionRequestContext {
  request.dandelion ??= {
    audited: false,
    clientIp: (request.ip ?? request.socket?.remoteAddress ?? null)?.slice(0, 45) ?? null,
    method: request.method.toUpperCase(),
    path: request.originalUrl,
    requestId: randomUUID(),
    startedAt: Date.now(),
  };

  return request.dandelion;
}

export type AuthenticatedDandelionContext = DandelionRequestContext & { auth: DandelionAuth };

/** 컨트롤러 인자: 인증을 통과한 요청 정보. DandelionSignatureGuard 뒤에서만 쓴다. */
export const DandelionContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedDandelionContext => {
    const ctx = getDandelionContext(context.switchToHttp().getRequest<DandelionRequest>());

    if (!ctx.auth) {
      throw new Error('DandelionContext requires DandelionSignatureGuard');
    }

    return ctx as AuthenticatedDandelionContext;
  },
);

export const DANDELION_ACTION_KEY = 'dandelionAction';

export type DandelionActionMeta = {
  action: string;
  /** 감사 로그 target_type */
  targetType?: string;
  /** 대상 UUID가 든 경로 인자 이름 */
  targetParam?: string;
};

/**
 * 감사 로그에 남길 동작 이름과 대상. 되돌릴 수 없는 동작(reservation.create, reservation.complete,
 * reservation.cancel, concept.delete)을 action 값으로 따로 찾을 수 있다(ADR 완화 전략 4).
 */
export const DandelionAction = (action: string, target: Omit<DandelionActionMeta, 'action'> = {}) =>
  SetMetadata(DANDELION_ACTION_KEY, { action, ...target } satisfies DandelionActionMeta);

export const DANDELION_SERVICE_KEY = 'dandelionService';
export type DandelionServiceRequirement = DandelionServiceName | 'any';

/**
 * 컨트롤러(또는 메서드)가 어느 서비스 키만 받는지. DandelionSignatureGuard와 함께 쓴다(결정 1-3).
 * 'any'는 두 서비스 키 모두(ping 전용). dandelion-guards.spec.ts가 모든 연동 컨트롤러에 달렸는지 확인한다.
 */
export const DandelionService = (service: DandelionServiceRequirement) =>
  SetMetadata(DANDELION_SERVICE_KEY, service);
