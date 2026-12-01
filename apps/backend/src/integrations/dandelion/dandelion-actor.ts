// 단델리온 연동 요청의 실행자(actor)·실행 정보(context) (ADR-0021 결정 7). 사람이 확정해야 함: 실행자 검증 기준.
//
// 본문 맨 위 `actor: { id, name? }`와 선택 `context: { run_id?, action_request_id? }`를
// 서명 가드 뒤, DTO 검증(전역 ValidationPipe) 앞에서 떼어 낸다(7-2 X-A). 기존 DTO·서비스에는 새지 않는다.
// 서명은 원본 바이트(rawBody)로 이미 확인했고 멱등 지문도 원본 바이트로 만들었으므로, 본문에서 지워도 영향이 없다.
//
// 검사 순서
//  1. actor·context 형식 → 400 INVALID_REQUEST(details.fields). 전환 설정과 상관없이 늘 본다.
//  2. actor 없음 → DANDELION_ACTOR_REQUIRED=true면 400(fields: ["actor"]), false면 받아 처리하고 표준 출력에 남긴다.
//     ping(P1)은 actor를 요구하지 않는다(7-2).
//  3. 그 직원이 없거나 키 서비스 권한이 없음 → 403 FORBIDDEN(reason: actor_not_allowed). 한 번의 조회로 이름도 읽는다.
// 감사 로그 actor_name은 본문 actor.name이 아니라 soine DB의 그때 이름이다(7-4, U-15).
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { writeLogLine } from './dandelion-audit-log.service';
import { DandelionError, invalidRequest, toDandelionError } from './dandelion-errors';
import {
  type AuthenticatedDandelionContext,
  type DandelionRequest,
  getDandelionContext,
} from './dandelion-request';

/** 전환 설정 이름(7-3). 'true' | 'false'. 없으면 DANDELION_ACTOR_REQUIRED_DEFAULT */
export const DANDELION_ACTOR_REQUIRED_ENV = 'DANDELION_ACTOR_REQUIRED';
// 사람이 확정해야 함: ADR-0021 7-3은 코드 기본값 true(빠뜨리면 거절)를 권하지만,
// 단델리온이 actor를 붙이기 전 배포에서 웹훅이 모두 400이 되지 않도록 이번 단계는 기본값을 false로 둔다(팀장 지시).
export const DANDELION_ACTOR_REQUIRED_DEFAULT = false;

export const DANDELION_ACTOR_CONFIG = Symbol('DANDELION_ACTOR_CONFIG');
export type DandelionActorConfig = { required: boolean };

export class DandelionActorConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DandelionActorConfigError';
  }
}

/** 시작할 때 읽는다. 'true'·'false'가 아니면 앱이 시작하지 않는다(키 설정과 같은 방식). */
export function loadDandelionActorConfig(
  env: NodeJS.ProcessEnv = process.env,
): DandelionActorConfig {
  const raw = env[DANDELION_ACTOR_REQUIRED_ENV]?.trim().toLowerCase();

  if (raw === undefined || raw === '') {
    return { required: DANDELION_ACTOR_REQUIRED_DEFAULT };
  }

  if (raw !== 'true' && raw !== 'false') {
    throw new DandelionActorConfigError(`${DANDELION_ACTOR_REQUIRED_ENV} must be true or false`);
  }

  return { required: raw === 'true' };
}

/** 본문 actor.name 최대 글자 수(admin.admins.name과 같다) */
export const DANDELION_ACTOR_NAME_MAX_LENGTH = 100;

const ACTOR_KEYS = new Set(['id', 'name']);
const CONTEXT_KEYS = new Set(['run_id', 'action_request_id']);

export type DandelionActorInput = { id: string; name: string | null };
export type DandelionRunContext = { runId: string | null; actionRequestId: string | null };

export type ExtractedDandelionActor = {
  /** 본문에 actor가 없으면 null */
  actor: DandelionActorInput | null;
  /** 본문에 context가 없으면 null */
  context: DandelionRunContext | null;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

function isUuidString(value: unknown): value is string {
  return typeof value === 'string' && isUUID(value);
}

/** 글자 수는 UTF-16 단위가 아니라 문자(코드 포인트) 기준. PostgreSQL VARCHAR(100)과 같다. */
function isActorName(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }

  const length = Array.from(value).length;
  return length >= 1 && length <= DANDELION_ACTOR_NAME_MAX_LENGTH;
}

type Parsed<T> = { value: T | null; fields: string[] };

function parseActor(body: Record<string, unknown>): Parsed<DandelionActorInput> {
  if (!('actor' in body)) {
    return { fields: [], value: null };
  }

  const actor = body.actor;

  // 사람이 확정해야 함: actor가 null·배열·문자열이거나 모르는 필드가 있으면 actor 전체를 틀린 것으로 본다(7-1).
  if (!(isPlainObject(actor) && hasOnlyKeys(actor, ACTOR_KEYS))) {
    return { fields: ['actor'], value: null };
  }

  const fields: string[] = [];

  if (!isUuidString(actor.id)) {
    fields.push('actor.id');
  }

  // name은 선택이다. 있으면 1~100자 문자열이어야 한다. 검증만 하고 저장하지 않는다(7-4).
  if ('name' in actor && !isActorName(actor.name)) {
    fields.push('actor.name');
  }

  if (fields.length > 0) {
    return { fields, value: null };
  }

  return {
    fields,
    value: {
      id: (actor.id as string).toLowerCase(),
      name: typeof actor.name === 'string' ? actor.name : null,
    },
  };
}

function parseContext(body: Record<string, unknown>): Parsed<DandelionRunContext> {
  if (!('context' in body)) {
    return { fields: [], value: null };
  }

  const context = body.context;

  if (!(isPlainObject(context) && hasOnlyKeys(context, CONTEXT_KEYS))) {
    return { fields: ['context'], value: null };
  }

  // 두 필드 모두 선택이다(바로 실행하는 액션은 action_request_id가 없을 수 있다). 있으면 UUID여야 한다.
  const fields = (['run_id', 'action_request_id'] as const)
    .filter((key) => key in context && !isUuidString(context[key]))
    .map((key) => `context.${key}`);

  if (fields.length > 0) {
    return { fields, value: null };
  }

  return {
    fields,
    value: {
      actionRequestId:
        typeof context.action_request_id === 'string'
          ? context.action_request_id.toLowerCase()
          : null,
      runId: typeof context.run_id === 'string' ? context.run_id.toLowerCase() : null,
    },
  };
}

/**
 * 본문에서 actor·context를 검증해 떼어 낸다. 형식이 틀리면 400을 던진다.
 * 본문이 객체가 아니면(배열 등) 아무것도 떼지 않는다(DTO 검증이 거절한다).
 * 형식이 맞은 값은 오류를 던지기 전에도 ctx에 남겨 감사 로그에 쓴다(7-3: actor_id는 형식이 맞을 때만).
 */
export function extractDandelionActor(
  request: DandelionRequest,
  onParsed: (parsed: ExtractedDandelionActor) => void = () => undefined,
): ExtractedDandelionActor {
  const body: unknown = request.body;

  if (!isPlainObject(body)) {
    return { actor: null, context: null };
  }

  const actor = parseActor(body);
  const context = parseContext(body);
  const parsed = { actor: actor.value, context: context.value };
  onParsed(parsed);

  const fields = [...actor.fields, ...context.fields];

  if (fields.length > 0) {
    throw invalidRequest(fields);
  }

  delete body.actor;
  delete body.context;
  return parsed;
}

export const DANDELION_ACTOR_OPTIONAL_KEY = 'dandelionActorOptional';

/** actor 없이도 받는 엔드포인트(ping). 보내면 검증은 한다(7-2). */
export const DandelionActorOptional = () => SetMetadata(DANDELION_ACTOR_OPTIONAL_KEY, true);

/**
 * DandelionSignatureGuard 바로 뒤에 단다: @UseGuards(DandelionSignatureGuard, DandelionActorGuard).
 * 가드는 파이프보다 먼저 돌므로 DTO 검증 전에 actor·context가 본문에서 빠진다.
 */
@Injectable()
export class DandelionActorGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DANDELION_ACTOR_CONFIG) private readonly config: DandelionActorConfig,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<DandelionRequest>();
    const ctx = getDandelionContext(request);

    if (!ctx.auth) {
      throw new Error('DandelionActorGuard requires DandelionSignatureGuard before it');
    }

    const authed = ctx as AuthenticatedDandelionContext;
    const { actor } = extractDandelionActor(request, (parsed) => {
      if (parsed.actor) {
        authed.actor = { id: parsed.actor.id, name: null };
      }

      if (parsed.context) {
        authed.runContext = parsed.context;
      }
    });

    if (!actor) {
      this.handleMissing(context, authed);
      return true;
    }

    await this.checkAllowed(authed, actor.id);
    return true;
  }

  // 사람이 확정해야 함: 전환 기간(DANDELION_ACTOR_REQUIRED=false)에는 실행자 없는 변경을 받아 준다(7-3 2단계).
  private handleMissing(context: ExecutionContext, ctx: AuthenticatedDandelionContext): void {
    const optional = this.reflector.getAllAndOverride<boolean | undefined>(
      DANDELION_ACTOR_OPTIONAL_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (optional) {
      return;
    }

    if (this.config.required) {
      throw invalidRequest(['actor']);
    }

    writeLogLine({
      action: ctx.action ?? 'unknown',
      event: 'dandelion.actor_missing',
      keyId: ctx.auth.keyId,
      requestId: ctx.requestId,
    });
  }

  // 사람이 확정해야 함: 직원 존재와 그 키 서비스 권한(admin.admin_service_access)을 한 번에 본다(7-4).
  // 계정을 지우면 권한 행도 함께 지워지므로(onDelete: Cascade) 지운 직원도 403이다.
  private async checkAllowed(ctx: AuthenticatedDandelionContext, adminId: string): Promise<void> {
    let access: { admin: { name: string } } | null;

    try {
      access = await this.prisma.adminServiceAccess.findUnique({
        select: { admin: { select: { name: true } } },
        // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
        where: { adminId_service: { adminId, service: ctx.auth.service } },
      });
    } catch (error) {
      // DB 연결 실패 등은 업무 처리와 같은 기준(503·500)으로 바꾼다.
      throw toDandelionError(error);
    }

    if (!access) {
      throw new DandelionError('FORBIDDEN', { reason: 'actor_not_allowed' });
    }

    ctx.actor = { id: adminId, name: access.admin.name };
  }
}
