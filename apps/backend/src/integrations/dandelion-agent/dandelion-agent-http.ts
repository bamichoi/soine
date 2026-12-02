// 에이전트 컨트롤러 공통: 경로 id 검사, 멱등 키 헤더, 응답 헤더, 이 모듈 전용 오류 필터 (ADR-0021 1-2, 8-1).
// 오류 필터는 전역이 아니라 이 모듈 컨트롤러에만 단다. 응답 본문은 { error: { code, message } }.
import {
  type ArgumentsHost,
  BadRequestException,
  type CallHandler,
  Catch,
  createParamDecorator,
  type ExceptionFilter,
  type ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  type NestInterceptor,
  NotFoundException,
  type PipeTransform,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { validationFieldsOf } from '../../common/validation-pipe';
import { IDEMPOTENCY_KEY_HEADER, UUID_PATTERN } from './dandelion-agent-constants';
import { AgentError } from './dandelion-agent-errors';
import { writeAgentLog } from './dandelion-agent-log';

/**
 * 경로 인자(대화·실행·승인 요청·후속 평가 id)는 UUID만(명세 S-14). 소문자로 바꿔 넘긴다.
 * 단델리온 주소에 넣을 때는 agentPath()가 한 번 더 인코딩한다.
 */
@Injectable()
export class AgentIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
      throw new AgentError('agent_invalid_request');
    }

    return value.toLowerCase();
  }
}

/**
 * 브라우저가 보낸 Idempotency-Key(UUID). 쓰기(새 대화, 다음 질문, 승인, 거절, 후속 평가 시작 2개)에 필수.
 * soine은 새로 만들지 않고 그대로 단델리온에 넘긴다(같은 클릭의 재시도는 같은 키). 사람이 확정해야 함.
 */
export const IdempotencyKey = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const value = ctx.switchToHttp().getRequest<Request>().headers[IDEMPOTENCY_KEY_HEADER];

  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new AgentError('agent_invalid_request');
  }

  return value;
});

/**
 * 본문을 받지 않는 쓰기(등록됨 평가 시작, ADR-0023 2). 비었거나 빈 객체만 통과, 그 밖은 400.
 * 전역 ValidationPipe는 metatype이 Object라 건너뛴다.
 */
@Injectable()
export class EmptyBodyPipe implements PipeTransform<unknown, undefined> {
  transform(value: unknown): undefined {
    const isEmptyObject =
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0;

    if (value !== undefined && value !== null && !isEmptyObject) {
      throw new AgentError('agent_invalid_request');
    }

    return undefined;
  }
}

/** 에이전트 응답은 저장하지 않게 한다(직원 대화·업무 데이터). */
@Injectable()
export class AgentNoStoreInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return next.handle();
  }
}

/** 가드·파이프·업무 처리 오류 → 브라우저 오류. 모르는 오류는 500(원인은 로그에만, 스택 없이 이름만). */
export function toAgentError(exception: unknown): AgentError {
  if (exception instanceof AgentError) {
    return exception;
  }

  if (validationFieldsOf(exception) || exception instanceof BadRequestException) {
    return new AgentError('agent_invalid_request');
  }

  // soine 세션 401·403(AdminSessionGuard). 단델리온 401(503 agent_auth_failed)과 섞이지 않는다.
  if (exception instanceof UnauthorizedException) {
    return new AgentError('login_required');
  }

  if (exception instanceof ForbiddenException) {
    return new AgentError('service_forbidden');
  }

  if (exception instanceof NotFoundException) {
    return new AgentError('agent_not_found');
  }

  const status =
    exception instanceof HttpException
      ? exception.getStatus()
      : (exception as { status?: unknown } | null)?.status;

  // 본문이 너무 큼(413), JSON 파싱 실패 등
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AgentError('agent_invalid_request');
  }

  return new AgentError('internal_error');
}

@Catch()
export class DandelionAgentExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const error = toAgentError(exception);

    if (error.code === 'internal_error') {
      writeAgentLog('dandelion_agent.internal_error', {
        reason: exception instanceof Error ? exception.name : typeof exception,
      });
    }

    // SSE를 이미 시작했으면 JSON으로 바꿀 수 없다. 연결만 닫는다.
    if (response.headersSent) {
      response.end();
      return;
    }

    response.setHeader('Cache-Control', 'no-store');

    if (error.retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(error.retryAfterSeconds));
    }

    response.status(error.status).json(error.toBody());
  }
}
