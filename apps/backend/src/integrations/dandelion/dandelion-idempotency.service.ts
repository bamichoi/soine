// 단델리온 멱등 처리 (ADR-0020 4). 사람이 확정해야 함: 멱등 저장·트랜잭션 묶음.
//
// 한 요청은 Prisma 대화형 트랜잭션 하나(timeout 8초, maxWait 2초)에서 처리한다.
//  1. pg_try_advisory_xact_lock(hashtext(keyId), hashtext(idempotencyKey)) — false면 409 IDEMPOTENCY_IN_PROGRESS.
//     이 잠금이 곧 '처리 중' 표시다. 트랜잭션이 끝나면 PostgreSQL이 스스로 푼다.
//  2. 저장한 결과(만료 전)를 읽는다. 지문이 같으면 저장한 결과를 Idempotent-Replayed: true로, 다르면 422.
//  3~5. 업무 동작(대상 행 잠금, 기대값 비교, 기존 서비스 호출)과 응답 data 만들기 — 같은 트랜잭션
//  6. 멱등 행과 감사 로그 행을 쓰고 커밋한다.
//  7. 하나라도 실패하면 전부 롤백한다.
// 업무 규칙 실패(404·409 STATE_CHANGED·ALREADY_EXISTS·422 INVALID_TRANSITION·BUSINESS_RULE_VIOLATION)는
// 롤백한 뒤 따로 짧은 트랜잭션으로 멱등 행만 저장한다(D-13 A). 같은 키 재요청이 같은 답을 받는다.
import { Injectable } from '@nestjs/common';
import type { Transaction } from '../../common/transaction';
import type { Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { asUuid, DandelionAuditLogService, writeLogLine } from './dandelion-audit-log.service';
import {
  DANDELION_AUDIT_RETENTION_MS,
  DANDELION_CLEANUP_BATCH,
  DANDELION_CLEANUP_GRACE_MS,
  DANDELION_CLEANUP_INTERVAL_MS,
  DANDELION_IDEMPOTENCY_TTL_MS,
  DANDELION_MAX_RESPONSE_BYTES,
  DANDELION_TX_MAX_WAIT_MS,
  DANDELION_TX_TIMEOUT_MS,
} from './dandelion-constants';
import { DandelionError, toDandelionError } from './dandelion-errors';
import type { DandelionReply } from './dandelion-reply';
import type { AuthenticatedDandelionContext } from './dandelion-request';

export type DandelionOperation<T> = {
  /** 성공 상태 코드: 추가 201, 동작·수정 200 */
  successStatus: 200 | 201;
  /** 감사 로그 동작 이름을 본문에 따라 바꿀 때(예: inquiry.reject / inquiry.reopen) */
  action?: string;
  /**
   * 업무 동작. 받은 tx로만 읽고 쓴다. data는 응답 { data }가 되고,
   * targetId를 돌려주면(새로 만든 행) 감사 로그·멱등 행의 대상이 된다.
   */
  run: (tx: Transaction) => Promise<{ data: T; targetId?: string }>;
};

type StoredResult = { statusCode: number; responseBody: unknown };

type Outcome =
  | { kind: 'fresh'; body: { data: unknown } }
  | { kind: 'replay'; stored: StoredResult };

function replyOf(statusCode: number, body: unknown, headers: Record<string, string> = {}) {
  return { body, headers, statusCode } satisfies DandelionReply;
}

function errorReply(error: DandelionError): DandelionReply {
  return replyOf(
    error.status,
    error.toBody(),
    error.retryAfterSeconds === undefined ? {} : { 'Retry-After': String(error.retryAfterSeconds) },
  );
}

function assertResponseSize(body: unknown): void {
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > DANDELION_MAX_RESPONSE_BYTES) {
    throw new DandelionError('INTERNAL_ERROR');
  }
}

@Injectable()
export class DandelionIdempotencyService {
  private lastCleanupAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: DandelionAuditLogService,
  ) {}

  async execute<T>(
    ctx: AuthenticatedDandelionContext,
    operation: DandelionOperation<T>,
  ): Promise<DandelionReply> {
    if (operation.action) {
      ctx.action = operation.action;
    }

    try {
      const outcome = await this.prisma.$transaction((tx) => this.runOnce(tx, ctx, operation), {
        maxWait: DANDELION_TX_MAX_WAIT_MS,
        timeout: DANDELION_TX_TIMEOUT_MS,
      });

      if (outcome.kind === 'fresh') {
        return replyOf(operation.successStatus, outcome.body);
      }

      await this.audit.writeSeparately(ctx, {
        outcome: 'replayed',
        statusCode: outcome.stored.statusCode,
      });
      return replyOf(outcome.stored.statusCode, outcome.stored.responseBody, {
        'Idempotent-Replayed': 'true',
      });
    } catch (caught) {
      return this.fail(ctx, caught);
    } finally {
      this.scheduleCleanup();
    }
  }

  private async runOnce<T>(
    tx: Transaction,
    ctx: AuthenticatedDandelionContext,
    operation: DandelionOperation<T>,
  ): Promise<Outcome> {
    const { idempotencyKey, keyId, requestHash, service } = ctx.auth;
    const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtext(${keyId}), hashtext(${idempotencyKey})) AS "locked"
    `;

    if (!lock?.locked) {
      throw new DandelionError('IDEMPOTENCY_IN_PROGRESS', {}, 1);
    }

    // biome-ignore lint/style/useNamingConvention: Prisma compound key name.
    const where = { keyId_idempotencyKey: { idempotencyKey, keyId } };
    const stored = await tx.dandelionIdempotencyRecord.findUnique({ where });

    if (stored && stored.expiresAt.getTime() > Date.now()) {
      if (stored.requestHash !== requestHash) {
        throw new DandelionError('IDEMPOTENCY_MISMATCH');
      }

      return { kind: 'replay', stored };
    }

    // 7일이 지난 행은 없는 것으로 본다. 정리 전이면 지우고 새 요청으로 처리한다.
    if (stored) {
      await tx.dandelionIdempotencyRecord.delete({ where });
    }

    const { data, targetId } = await operation.run(tx);
    const body = { data };
    assertResponseSize(body);

    if (targetId) {
      ctx.targetId = targetId;
    }

    const createdAt = new Date();
    await tx.dandelionIdempotencyRecord.create({
      data: {
        createdAt,
        expiresAt: new Date(createdAt.getTime() + DANDELION_IDEMPOTENCY_TTL_MS),
        idempotencyKey,
        keyId,
        method: ctx.method,
        path: ctx.path.slice(0, 500),
        requestHash,
        responseBody: body as Prisma.InputJsonValue,
        service,
        statusCode: operation.successStatus,
        targetId: asUuid(ctx.targetId),
        targetType: ctx.targetType ?? null,
      },
    });
    await this.audit.writeInTransaction(tx, ctx, {
      outcome: 'succeeded',
      statusCode: operation.successStatus,
    });

    return { body, kind: 'fresh' };
  }

  /** 롤백된 뒤. 업무 규칙 실패면 멱등 행만 따로 저장하고, 감사 로그를 따로 쓴다. */
  private async fail(ctx: AuthenticatedDandelionContext, caught: unknown): Promise<DandelionReply> {
    const error = toDandelionError(caught);
    // 트랜잭션 안에서 쓴 감사 로그도 함께 롤백됐다.
    ctx.audited = false;

    if (error.code === 'INTERNAL_ERROR') {
      writeLogLine({
        error: caught instanceof Error ? caught.stack : String(caught),
        event: 'dandelion.internal_error',
        requestId: ctx.requestId,
      });
    }

    if (error.storable) {
      await this.storeFailure(ctx, error);
    }

    await this.audit.writeSeparately(ctx, {
      errorCode: error.code,
      outcome: error.status >= 500 ? 'failed' : 'rejected',
      statusCode: error.status,
    });

    return errorReply(error);
  }

  // 따로 저장하기 전에 같은 키 요청이 먼저 저장했으면(경합) 그 행을 그대로 둔다.
  private async storeFailure(ctx: AuthenticatedDandelionContext, error: DandelionError) {
    const createdAt = new Date();

    try {
      await this.prisma.dandelionIdempotencyRecord.createMany({
        data: [
          {
            createdAt,
            expiresAt: new Date(createdAt.getTime() + DANDELION_IDEMPOTENCY_TTL_MS),
            idempotencyKey: ctx.auth.idempotencyKey,
            keyId: ctx.auth.keyId,
            method: ctx.method,
            path: ctx.path.slice(0, 500),
            requestHash: ctx.auth.requestHash,
            responseBody: error.toBody() as Prisma.InputJsonValue,
            service: ctx.auth.service,
            statusCode: error.status,
            targetId: asUuid(ctx.targetId),
            targetType: ctx.targetType ?? null,
          },
        ],
        skipDuplicates: true,
      });
    } catch {
      // 저장하지 못하면 같은 키 재요청이 업무를 다시 판단한다(같은 결과가 나온다). 응답은 그대로 보낸다.
      writeLogLine({ event: 'dandelion.idempotency_store_failed', requestId: ctx.requestId });
    }
  }

  /**
   * 크론 없이 요청을 처리할 때 함께 정리한다(4-5). 하루 한 번 이하, 한 번에 최대 500건.
   * 멱등 행은 만료 후 1일 지난 것, 감사 로그는 1년 지난 것. 응답과 별개로 돈다.
   */
  scheduleCleanup(now = Date.now()): Promise<void> | null {
    if (now - this.lastCleanupAt < DANDELION_CLEANUP_INTERVAL_MS) {
      return null;
    }

    this.lastCleanupAt = now;
    return this.cleanup(now).catch(() => {
      writeLogLine({ event: 'dandelion.cleanup_failed' });
    });
  }

  private async cleanup(now: number): Promise<void> {
    const idempotencyBefore = new Date(now - DANDELION_CLEANUP_GRACE_MS);
    const auditBefore = new Date(now - DANDELION_AUDIT_RETENTION_MS);

    await this.prisma.$executeRaw`
      DELETE FROM "integration"."dandelion_idempotency_records"
      WHERE ("keyId", "idempotencyKey") IN (
        SELECT "keyId", "idempotencyKey" FROM "integration"."dandelion_idempotency_records"
        WHERE "expiresAt" < ${idempotencyBefore}
        LIMIT ${DANDELION_CLEANUP_BATCH}
      )
    `;
    await this.prisma.$executeRaw`
      DELETE FROM "integration"."dandelion_audit_logs"
      WHERE "id" IN (
        SELECT "id" FROM "integration"."dandelion_audit_logs"
        WHERE "createdAt" < ${auditBefore}
        LIMIT ${DANDELION_CLEANUP_BATCH}
      )
    `;
  }
}
