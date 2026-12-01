import { Controller, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DANDELION_V1_ROUTE } from './dandelion-constants';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionIdempotencyService } from './dandelion-idempotency.service';
import { sendDandelionReply } from './dandelion-reply';
import {
  type AuthenticatedDandelionContext,
  DandelionAction,
  DandelionContext,
  DandelionService,
} from './dandelion-request';
import { DandelionActorGuard, DandelionActorOptional } from './dandelion-actor';
import { DandelionSignatureGuard } from './dandelion-signature.guard';

/**
 * P1 ping. 아무것도 바꾸지 않는다. 서명·멱등 키 헤더만 검사하고 키 정보를 돌려준다.
 * 두 서비스 키 모두 쓸 수 있다. 멱등 결과는 저장하지 않는다(4-1).
 */
@Controller(DANDELION_V1_ROUTE)
@DandelionService('any')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
// ping은 actor를 요구하지 않는다. 보내면 검증하고 감사 로그에 남긴다(ADR-0021 7-2).
@DandelionActorOptional()
export class DandelionPingController {
  constructor(
    private readonly audit: DandelionAuditLogService,
    private readonly idempotency: DandelionIdempotencyService,
  ) {}

  @Post('ping')
  @HttpCode(HttpStatus.OK)
  @DandelionAction('ping')
  async ping(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Res() response: Response,
  ): Promise<void> {
    const body = {
      data: {
        keyId: ctx.auth.keyId,
        secretSlot: ctx.auth.secretSlot,
        serverTime: new Date().toISOString(),
        service: ctx.auth.service,
      },
    };

    await this.audit.writeSeparately(ctx, { outcome: 'succeeded', statusCode: HttpStatus.OK });
    this.idempotency.scheduleCleanup();
    sendDandelionReply(response, ctx, { body, headers: {}, statusCode: HttpStatus.OK });
  }
}
