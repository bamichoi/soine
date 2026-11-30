import type { Response } from 'express';
import type { DandelionRequestContext } from './dandelion-request';

/** 연동 응답 하나. 성공 { data }, 실패 { error: { code, message, details } } (ADR-0020 1-5) */
export type DandelionReply = {
  statusCode: number;
  body: unknown;
  headers: Record<string, string>;
};

export function sendDandelionReply(
  response: Response,
  ctx: DandelionRequestContext,
  reply: DandelionReply,
): void {
  response.setHeader('X-Request-Id', ctx.requestId);
  response.setHeader('Cache-Control', 'no-store');

  for (const [name, value] of Object.entries(reply.headers)) {
    response.setHeader(name, value);
  }

  response.status(reply.statusCode).json(reply.body);
}
