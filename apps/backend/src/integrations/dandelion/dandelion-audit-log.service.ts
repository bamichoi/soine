// 단델리온 연동 감사 로그 (ADR-0020 3-10). 사람이 확정해야 함: 감사 기록 범위.
// - 인증을 통과한 요청마다 integration.dandelion_audit_logs에 한 줄. 요청·응답 본문은 넣지 않는다(개인정보).
// - 성공은 업무 트랜잭션 안에서 함께 쓴다(DandelionIdempotencyService). 실패·재전송은 응답을 정한 뒤 따로 쓴다.
//   따로 쓰기가 실패해도 응답은 그대로 보내고 표준 출력에 남긴다.
// - 인증 실패(401)는 DB에 쓰지 않고 표준 출력에 JSON 한 줄만 남긴다(표가 공격으로 불어나지 않게).
import { Injectable } from '@nestjs/common';
import type { Transaction } from '../../common/transaction';
import type { Prisma } from '../../generated/prisma/client';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { DANDELION_KEY_ID_MAX_LENGTH } from './dandelion-constants';
import type { AuthenticatedDandelionContext, DandelionRequestContext } from './dandelion-request';

export type AuditOutcome = 'succeeded' | 'rejected' | 'replayed' | 'failed';

export type AuditEntry = {
  statusCode: number;
  errorCode?: string | null;
  outcome: AuditOutcome;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 감사 로그의 대상 UUID. UUID 형식이 아니면(경로 오류 등) 남기지 않는다. */
export function asUuid(value: string | null | undefined): string | null {
  return value && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

/** 표준 출력에 JSON 한 줄. 비밀값·본문은 넣지 않는다. */
export function writeLogLine(line: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`);
}

@Injectable()
export class DandelionAuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  buildRow(
    ctx: AuthenticatedDandelionContext,
    entry: AuditEntry,
  ): Prisma.DandelionAuditLogCreateManyInput {
    return {
      action: (ctx.action ?? 'unknown').slice(0, 60),
      actionRequestId: ctx.runContext?.actionRequestId ?? null,
      actorId: ctx.actor?.id ?? null,
      actorName: ctx.actor?.name ?? null,
      clientIp: ctx.clientIp,
      durationMs: Math.max(0, Date.now() - ctx.startedAt),
      errorCode: entry.errorCode ?? null,
      idempotencyKey: ctx.auth.idempotencyKey,
      keyId: ctx.auth.keyId,
      method: ctx.method,
      outcome: entry.outcome,
      path: ctx.path.slice(0, 500),
      requestHash: ctx.auth.requestHash,
      requestId: ctx.requestId,
      runId: ctx.runContext?.runId ?? null,
      secretSlot: ctx.auth.secretSlot,
      service: ctx.auth.service,
      statusCode: entry.statusCode,
      targetId: asUuid(ctx.targetId),
      targetType: ctx.targetType ?? null,
    };
  }

  /** 업무 트랜잭션 안에서 쓴다(성공). 실패하면 트랜잭션 전체가 롤백된다. */
  async writeInTransaction(
    tx: Transaction,
    ctx: AuthenticatedDandelionContext,
    entry: AuditEntry,
  ): Promise<void> {
    await tx.dandelionAuditLog.create({ data: this.buildRow(ctx, entry) });
    ctx.audited = true;
  }

  /** 응답을 정한 뒤 따로 쓴다(실패·재전송·ping). 쓰기가 실패해도 던지지 않는다. */
  async writeSeparately(ctx: DandelionRequestContext, entry: AuditEntry): Promise<void> {
    if (!ctx.auth || ctx.audited) {
      return;
    }

    ctx.audited = true;
    const row = this.buildRow(ctx as AuthenticatedDandelionContext, entry);

    try {
      await this.prisma.dandelionAuditLog.create({ data: row });
    } catch {
      // 본문·비밀값은 없는 행이라 그대로 남겨도 된다. 오류 내용(SQL 등)은 남기지 않는다.
      writeLogLine({ event: 'dandelion.audit_write_failed', ...row });
    }
  }

  /** 인증 실패(401)는 표준 출력에만 남긴다. 받은 키 id는 앞 64자만. */
  logAuthFailure(ctx: DandelionRequestContext, receivedKeyId: string | undefined, reason: string) {
    writeLogLine({
      event: 'dandelion.auth_failed',
      ip: ctx.clientIp,
      keyId: (receivedKeyId ?? '').slice(0, DANDELION_KEY_ID_MAX_LENGTH),
      method: ctx.method,
      path: ctx.path.slice(0, 500),
      reason,
      requestId: ctx.requestId,
    });
  }
}
