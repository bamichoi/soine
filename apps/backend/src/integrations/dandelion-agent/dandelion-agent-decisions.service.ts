// 승인·거절의 soine 쪽 기록 (ADR-0021 6-4, U-11 A). // 사람이 확정해야 함: 기록 범위와 1년 뒤 삭제.
// - 승인·거절 요청마다 integration.dandelion_agent_decisions에 한 줄. 본문(거절 사유 포함)은 넣지 않는다.
// - 응답을 정한 뒤 쓴다. 쓰기가 실패해도 응답은 그대로 보내고 표준 출력에 허용 필드만 남긴다.
// - 크론 없이 기록할 때 함께 정리한다: 하루 한 번 이하, 1년 지난 행을 한 번에 최대 500건.
import { Inject, Injectable } from '@nestjs/common';
import type { AdminService } from '../../admin-session/admin-service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { DANDELION_AGENT_CLOCK } from './dandelion-agent.client';
import {
  AGENT_DECISION_CLEANUP_BATCH,
  AGENT_DECISION_CLEANUP_INTERVAL_MS,
  AGENT_DECISION_RETENTION_MS,
} from './dandelion-agent-constants';
import { writeAgentLog } from './dandelion-agent-log';

export type AgentDecision = 'approve' | 'reject';
export type AgentDecisionOutcome = 'succeeded' | 'failed' | 'rejected';

export type AgentDecisionRecord = {
  requestId: string;
  service: AdminService;
  adminId: string;
  adminName: string;
  decision: AgentDecision;
  actionRequestId: string;
  idempotencyKey: string;
  statusCode: number;
  outcome: AgentDecisionOutcome;
  errorCode: string | null;
  durationMs: number;
};

@Injectable()
export class DandelionAgentDecisionsService {
  private lastCleanupAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(DANDELION_AGENT_CLOCK) private readonly now: () => number,
  ) {}

  /** 한 줄 쓴다. 실패해도 던지지 않는다. */
  async record(entry: AgentDecisionRecord): Promise<void> {
    try {
      await this.prisma.dandelionAgentDecision.create({
        data: {
          actionRequestId: entry.actionRequestId,
          adminId: entry.adminId,
          adminName: entry.adminName.slice(0, 100),
          decision: entry.decision,
          durationMs: Math.max(0, Math.round(entry.durationMs)),
          errorCode: entry.errorCode?.slice(0, 40) ?? null,
          idempotencyKey: entry.idempotencyKey,
          outcome: entry.outcome,
          requestId: entry.requestId,
          service: entry.service,
          statusCode: entry.statusCode,
        },
      });
    } catch {
      // SQL 오류 내용은 남기지 않는다. 이름은 개인정보라 로그에 넣지 않는다.
      writeAgentLog('dandelion_agent.decision_write_failed', {
        adminId: entry.adminId,
        code: entry.errorCode ?? undefined,
        op: `action_requests.${entry.decision}`,
        service: entry.service,
        status: entry.statusCode,
      });
    }

    void this.scheduleCleanup();
  }

  /** 하루 한 번 이하. 응답과 별개로 돈다. */
  scheduleCleanup(): Promise<void> | null {
    const now = this.now();

    if (now - this.lastCleanupAt < AGENT_DECISION_CLEANUP_INTERVAL_MS) {
      return null;
    }

    this.lastCleanupAt = now;
    const before = new Date(now - AGENT_DECISION_RETENTION_MS);

    return this.prisma.$executeRaw`
      DELETE FROM "integration"."dandelion_agent_decisions"
      WHERE "id" IN (
        SELECT "id" FROM "integration"."dandelion_agent_decisions"
        WHERE "createdAt" < ${before}
        LIMIT ${AGENT_DECISION_CLEANUP_BATCH}
      )
    `.then(
      () => undefined,
      () => writeAgentLog('dandelion_agent.cleanup_failed'),
    );
  }
}
