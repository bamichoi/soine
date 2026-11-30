// 단델리온 요청 서명 (ADR-0020 3-1). 사람이 확정해야 함: 서명 방식.
//
// 서명 문자열(줄바꿈은 \n 하나, 끝에 줄바꿈 없음):
//   v1
//   <X-Dandelion-Timestamp 값 그대로>
//   <메서드 대문자>
//   <경로+쿼리, 요청 그대로>
//   <Idempotency-Key 값 그대로>
//   <본문 원본 바이트의 SHA-256 소문자 hex>
// 서명 = hex(HMAC-SHA256(key = 비밀 문자열의 UTF-8 바이트, message = 서명 문자열의 UTF-8 바이트))
// 비밀(hex 64자)을 hex로 풀지 않고 문자열 그대로 키로 쓴다(D-9).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DANDELION_TIMESTAMP_TOLERANCE_SECONDS } from './dandelion-constants';

export type SignatureInput = {
  timestamp: string;
  method: string;
  /** req.originalUrl 그대로(경로 + ?쿼리). 정규화하지 않는다(3-6). */
  pathWithQuery: string;
  idempotencyKey: string;
  /** 본문 원본 바이트의 SHA-256 hex */
  bodySha256: string;
};

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function buildSigningString(input: SignatureInput): string {
  return [
    'v1',
    input.timestamp,
    input.method.toUpperCase(),
    input.pathWithQuery,
    input.idempotencyKey,
    input.bodySha256,
  ].join('\n');
}

/** 서명 hex(소문자 64자). 헤더 값은 `v1=` + 이 값이다. */
export function computeSignature(secret: string, input: SignatureInput): string {
  return createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(Buffer.from(buildSigningString(input), 'utf8'))
    .digest('hex');
}

export function formatSignatureHeader(secret: string, input: SignatureInput): string {
  return `v1=${computeSignature(secret, input)}`;
}

/** 요청 지문 = SHA-256(<메서드>\n<경로>\n<본문 SHA-256 hex>) (4-1) */
export function computeRequestHash(method: string, path: string, bodySha256: string): string {
  return sha256Hex(`${method.toUpperCase()}\n${path}\n${bodySha256}`);
}

/** |서버 시각(초) − Timestamp| ≤ 300 (3-7) */
export function isTimestampInRange(timestamp: string, nowMs: number): boolean {
  const seconds = Number(timestamp);

  if (!Number.isSafeInteger(seconds)) {
    return false;
  }

  return Math.abs(Math.floor(nowMs / 1000) - seconds) <= DANDELION_TIMESTAMP_TOLERANCE_SECONDS;
}

// 모르는 키 id에도 같은 계산을 해 응답 시간 차를 줄인다(3-8의 6). 값은 프로세스마다 새로 만든다.
const DUMMY_SECRET = randomBytes(32).toString('hex');

/**
 * 받은 서명(`v1=<hex 64자>`, 형식은 이미 확인함)을 비밀마다 계산한 값과 상수 시간으로 비교한다.
 * 맞는 비밀의 슬롯(0 = 현재, 1 = 이전)을 돌려주고, 없으면 null. secrets가 비면(모르는 키) 가짜 비밀로 계산하고 null.
 */
export function matchSignature(
  secrets: readonly string[],
  signatureHeader: string,
  input: SignatureInput,
): number | null {
  const received = Buffer.from(signatureHeader.slice('v1='.length), 'hex');
  const candidates = secrets.length > 0 ? secrets : [DUMMY_SECRET];
  let matched: number | null = null;

  // 앞에서 맞아도 끝까지 계산한다(비밀 개수만큼 같은 일을 한다).
  for (const [slot, secret] of candidates.entries()) {
    const expected = Buffer.from(computeSignature(secret, input), 'hex');
    // 길이가 다르면 timingSafeEqual이 던지므로 먼저 거절한다.
    const same = received.length === expected.length && timingSafeEqual(received, expected);

    if (same && secrets.length > 0 && matched === null) {
      matched = slot;
    }
  }

  return matched;
}
