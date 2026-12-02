import { sendNotification, WebPushError } from 'web-push';
import type { PushConfig } from './push-config';
import type { PushMessage } from './push-messages';

// web-push 보내기 (ADR-0027 5-2). 시험에서는 가짜로 바꿔 실제 푸시 서비스로 나가지 않게 한다(PUSH_SENDER).

export const PUSH_CONFIG = Symbol('PUSH_CONFIG');
export const PUSH_SENDER = Symbol('PUSH_SENDER');

/** 기기가 하루 넘게 꺼져 있으면 버린다(종 목록에 남아 있다) */
export const PUSH_TTL_SECONDS = 24 * 60 * 60;
const PUSH_TIMEOUT_MS = 10 * 1000;

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushSendResult =
  | { ok: true }
  /** statusCode: 푸시 서비스 응답 코드(연결 실패면 null). gone: 404/410, 기기가 구독을 버렸다 */
  | { ok: false; statusCode: number | null; gone: boolean };

export interface PushSender {
  send(target: PushTarget, message: PushMessage, config: PushConfig): Promise<PushSendResult>;
}

export function isGoneStatus(statusCode: number | null): boolean {
  return statusCode === 404 || statusCode === 410;
}

/** web-push로 하나 보낸다. 실패해도 던지지 않고 결과로 돌려준다(재시도 없음). */
export const webPushSender: PushSender = {
  async send(target, message, config) {
    try {
      await sendNotification(
        { endpoint: target.endpoint, keys: { auth: target.auth, p256dh: target.p256dh } },
        JSON.stringify(message),
        {
          // biome-ignore lint/style/useNamingConvention: web-push 옵션 이름 그대로 쓴다.
          TTL: PUSH_TTL_SECONDS,
          timeout: PUSH_TIMEOUT_MS,
          urgency: 'normal',
          vapidDetails: {
            privateKey: config.privateKey,
            publicKey: config.publicKey,
            subject: config.subject,
          },
        },
      );
      return { ok: true };
    } catch (error) {
      const statusCode = error instanceof WebPushError ? error.statusCode : null;
      return { gone: isGoneStatus(statusCode), ok: false, statusCode };
    }
  },
};
