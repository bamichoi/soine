import { Controller, Get, HttpStatus, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { DandelionActorGuard, DandelionActorOptional } from './dandelion-actor';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DANDELION_V1_ROUTE, type DandelionServiceName } from './dandelion-constants';
import { buildDandelionOpenApi, type OpenApiDocument } from './dandelion-openapi';
import { sendDandelionReply } from './dandelion-reply';
import {
  type AuthenticatedDandelionContext,
  DandelionAction,
  DandelionContext,
  DandelionService,
} from './dandelion-request';
import { DandelionSignatureGuard } from './dandelion-signature.guard';

/** 서비스별 문서. 한 번 거른 결과를 다시 쓴다(원본은 빌드 때 정해져 바뀌지 않는다). */
const documents = new Map<DandelionServiceName, OpenApiDocument>();

function documentFor(service: DandelionServiceName): OpenApiDocument {
  let document = documents.get(service);

  if (document === undefined) {
    document = buildDandelionOpenApi(service);
    documents.set(service, document);
  }

  return document;
}

/**
 * 연동 API 명세(OpenAPI 3.1 JSON). 단델리온이 웹훅(액션)을 자동 등록할 때 읽는다(Issue #54).
 * 웹훅과 같은 HMAC 서명으로 보호한다. GET이라 본문이 없고 서명의 본문 해시는 빈 본문 해시다.
 * 두 서비스 키 모두 받되, 돌려주는 작업은 키의 서비스로 거른다. 읽기라 멱등 결과는 저장하지 않는다.
 * 감사 로그(openapi.get)는 ping과 같이 응답 전에 따로 쓴다. 응답은 Cache-Control: no-store다.
 * 사람이 확정해야 함: 명세 문서도 서명으로만 보호하고, 굿플레이스 키에도 (ping만 든) 문서를 보여 준다.
 */
@Controller(DANDELION_V1_ROUTE)
@DandelionService('any')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
// GET에는 본문이 없으므로 actor를 요구하지 않는다.
@DandelionActorOptional()
export class DandelionOpenApiController {
  constructor(private readonly audit: DandelionAuditLogService) {}

  @Get('openapi.json')
  @DandelionAction('openapi.get')
  async getDocument(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Res() response: Response,
  ): Promise<void> {
    await this.audit.writeSeparately(ctx, { outcome: 'succeeded', statusCode: HttpStatus.OK });
    sendDandelionReply(response, ctx, {
      body: documentFor(ctx.auth.service),
      headers: {},
      statusCode: HttpStatus.OK,
    });
  }
}
