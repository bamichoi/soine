// 단델리온 연동 오류 필터 (ADR-0020 1-5, 1-6).
// 전역 필터지만 연동 접두사(/integrations/dandelion) 아래 요청만 연동 오류 형식으로 바꾼다.
// 그 밖의 요청(/admin, /health)은 Nest 기본 처리(BaseExceptionFilter)를 그대로 쓴다. 응답 형식이 바뀌지 않는다.
import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';
import { validationFieldsOf } from '../../common/validation-pipe';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAuditLogService, writeLogLine } from './dandelion-audit-log.service';
import { DandelionError, invalidRequest } from './dandelion-errors';
import { type DandelionReply, sendDandelionReply } from './dandelion-reply';
import { type DandelionRequest, getDandelionContext, isDandelionPath } from './dandelion-request';

/** 가드·파이프·라우팅에서 난 오류를 연동 오류로 바꾼다. 업무 처리 오류는 DandelionIdempotencyService가 바꾼다. */
export function toRequestError(exception: unknown): DandelionError {
  if (exception instanceof DandelionError) {
    return exception;
  }

  const fields = validationFieldsOf(exception);

  if (fields) {
    return invalidRequest(fields);
  }

  // 접두사 아래 없는 경로(굿플레이스 경로 포함). 업무 대상 404는 업무 처리에서 DandelionError가 된다.
  if (exception instanceof NotFoundException) {
    return new DandelionError('NOT_FOUND', { resource: 'route' });
  }

  // 본문 JSON 파싱 실패(Nest가 BadRequestException으로 바꾼다), 경로 인자 오류 등
  if (exception instanceof BadRequestException) {
    return invalidRequest();
  }

  // 본문이 너무 큼(body-parser의 413, Nest가 바꾸지 않고 넘긴다)
  const status =
    exception instanceof HttpException
      ? exception.getStatus()
      : (exception as { status?: unknown } | null)?.status;

  if (typeof status === 'number' && status >= 400 && status < 500) {
    return invalidRequest();
  }

  return new DandelionError('INTERNAL_ERROR');
}

@Catch()
@Injectable()
export class DandelionExceptionFilter extends BaseExceptionFilter {
  constructor(private readonly audit: DandelionAuditLogService) {
    super();
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      super.catch(exception, host);
      return;
    }

    const http = host.switchToHttp();
    const request = http.getRequest<DandelionRequest>();

    if (!(exception instanceof DandelionError || isDandelionPath(request.originalUrl ?? ''))) {
      super.catch(exception, host);
      return;
    }

    const response = http.getResponse<Response>();
    const ctx = getDandelionContext(request);
    const error = toRequestError(exception);

    if (error.code === 'INTERNAL_ERROR') {
      // 원인은 서버 로그에만 남긴다(응답에는 넣지 않는다). 요청 본문은 남기지 않는다.
      writeLogLine({
        error: exception instanceof Error ? exception.stack : String(exception),
        event: 'dandelion.internal_error',
        requestId: ctx.requestId,
      });
    }

    const reply: DandelionReply = {
      body: error.toBody(),
      headers:
        error.retryAfterSeconds === undefined
          ? {}
          : { 'Retry-After': String(error.retryAfterSeconds) },
      statusCode: error.status,
    };

    void this.audit.writeSeparately(ctx, {
      errorCode: error.code,
      outcome: error.status >= 500 ? 'failed' : 'rejected',
      statusCode: error.status,
    });

    if (response.headersSent) {
      response.end();
      return;
    }

    sendDandelionReply(response, ctx, reply);
  }
}
