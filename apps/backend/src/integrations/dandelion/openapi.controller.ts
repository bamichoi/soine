import { Controller, Get, HttpStatus, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { DandelionActorGuard, DandelionActorOptional } from './dandelion-actor';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DANDELION_SERVICE_ROUTES, type DandelionServiceName } from './dandelion-constants';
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

/** 감사 로그(openapi.get)를 응답 전에 따로 쓰고, 경로 서비스의 문서를 no-store로 돌려준다. */
async function replyWithDocument(
  audit: DandelionAuditLogService,
  service: DandelionServiceName,
  ctx: AuthenticatedDandelionContext,
  response: Response,
): Promise<void> {
  await audit.writeSeparately(ctx, { outcome: 'succeeded', statusCode: HttpStatus.OK });
  sendDandelionReply(response, ctx, {
    body: documentFor(service),
    headers: {},
    statusCode: HttpStatus.OK,
  });
}

/*
 * 연동 API 명세(OpenAPI 3.1 JSON). 단델리온이 웹훅(액션)을 자동 등록할 때 읽는다(Issue #54).
 * 서비스마다 `/v1/<서비스>/openapi.json`으로 나눈다(Issue #57). 그 서비스 작업과 공용 ping만 담는다.
 * 웹훅과 같은 HMAC 서명으로 보호한다. GET이라 본문이 없고 서명의 본문 해시는 빈 본문 해시다.
 * 경로의 서비스와 키의 서비스가 다르면 서명 가드가 403 service_not_allowed로 막는다.
 * 읽기라 멱등 결과는 저장하지 않는다. 응답은 Cache-Control: no-store다.
 * GET에는 본문이 없으므로 actor를 요구하지 않는다.
 * 사람이 확정해야 함: 명세 문서도 서명으로만 보호하고, 서비스가 다른 키는 403으로 막는다.
 */

@Controller(DANDELION_SERVICE_ROUTES.choidolsang)
@DandelionService('choidolsang')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
@DandelionActorOptional()
export class DandelionChoidolsangOpenApiController {
  constructor(private readonly audit: DandelionAuditLogService) {}

  @Get('openapi.json')
  @DandelionAction('openapi.get')
  getDocument(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Res() response: Response,
  ): Promise<void> {
    return replyWithDocument(this.audit, 'choidolsang', ctx, response);
  }
}

/** 굿플레이스 키용. 1차에는 굿플레이스 작업이 없어 ping만 든 문서다. */
@Controller(DANDELION_SERVICE_ROUTES.goodplace)
@DandelionService('goodplace')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
@DandelionActorOptional()
export class DandelionGoodplaceOpenApiController {
  constructor(private readonly audit: DandelionAuditLogService) {}

  @Get('openapi.json')
  @DandelionAction('openapi.get')
  getDocument(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Res() response: Response,
  ): Promise<void> {
    return replyWithDocument(this.audit, 'goodplace', ctx, response);
  }
}
