// 단델리온 연동 한도 (ADR-0020 3-9, D-11). 백엔드 프로세스 메모리에 둔다(컨테이너 하나).
// 재시작하면 초기화된다. 컨테이너가 둘 이상이 되면 DB 표로 옮긴다(재검토 조건).
import {
  DANDELION_AUTH_BLOCK_MS,
  DANDELION_AUTH_FAILURES_PER_MINUTE,
  DANDELION_KEY_BURST,
  DANDELION_KEY_RATE_PER_MINUTE,
} from './dandelion-constants';

const MINUTE_MS = 60 * 1000;
/** 맵이 이만큼 커지면 오래된 항목을 지운다(메모리가 끝없이 늘지 않게). */
const PRUNE_THRESHOLD = 10_000;

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

type Bucket = { tokens: number; updatedAt: number };
type FailureWindow = { failures: number[]; blockedUntil: number };

function retryAfter(ms: number): number {
  return Math.max(1, Math.ceil(ms / 1000));
}

// 모듈에서 useFactory로 만든다(생성자 인자는 시험용 시계·한도라 DI로 받지 않는다).
export class DandelionRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly failures = new Map<string, FailureWindow>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly keyRatePerMinute = DANDELION_KEY_RATE_PER_MINUTE,
    private readonly keyBurst = DANDELION_KEY_BURST,
    private readonly authFailuresPerMinute = DANDELION_AUTH_FAILURES_PER_MINUTE,
  ) {}

  /** 키별 토큰 버킷(1분 60건, 한 번에 최대 20건). 재전송(저장 결과 반환)도 센다. */
  consumeKey(keyId: string): RateDecision {
    const now = this.now();
    const ratePerMs = this.keyRatePerMinute / MINUTE_MS;
    const bucket = this.buckets.get(keyId) ?? { tokens: this.keyBurst, updatedAt: now };
    const tokens = Math.min(this.keyBurst, bucket.tokens + (now - bucket.updatedAt) * ratePerMs);

    if (tokens < 1) {
      this.buckets.set(keyId, { tokens, updatedAt: now });
      return { allowed: false, retryAfterSeconds: retryAfter((1 - tokens) / ratePerMs) };
    }

    this.buckets.set(keyId, { tokens: tokens - 1, updatedAt: now });
    this.prune(now);
    return { allowed: true };
  }

  /** IP가 인증 실패로 막혀 있는지. 막혀 있으면 그 IP의 연동 요청은 모두 429다. */
  checkIp(ip: string): RateDecision {
    const window = this.failures.get(ip);
    const now = this.now();

    if (window && window.blockedUntil > now) {
      return { allowed: false, retryAfterSeconds: retryAfter(window.blockedUntil - now) };
    }

    return { allowed: true };
  }

  /** 인증 실패(401)를 센다. 1분에 한도만큼 실패하면 그 IP를 1분 동안 막는다. */
  recordAuthFailure(ip: string): void {
    const now = this.now();
    const window = this.failures.get(ip) ?? { blockedUntil: 0, failures: [] };
    const recent = window.failures.filter((at) => now - at < MINUTE_MS);
    recent.push(now);

    const blockedUntil =
      recent.length >= this.authFailuresPerMinute ? now + DANDELION_AUTH_BLOCK_MS : 0;
    this.failures.set(ip, {
      blockedUntil: Math.max(window.blockedUntil, blockedUntil),
      failures: recent.slice(-this.authFailuresPerMinute),
    });
    this.prune(now);
  }

  private prune(now: number): void {
    if (this.buckets.size > PRUNE_THRESHOLD) {
      for (const [key, bucket] of this.buckets) {
        // 가득 찰 만큼 시간이 지난 버킷은 처음 상태와 같으므로 지워도 된다.
        if (now - bucket.updatedAt > MINUTE_MS) {
          this.buckets.delete(key);
        }
      }
    }

    if (this.failures.size > PRUNE_THRESHOLD) {
      for (const [ip, window] of this.failures) {
        const last = window.failures.at(-1) ?? 0;

        if (window.blockedUntil <= now && now - last >= MINUTE_MS) {
          this.failures.delete(ip);
        }
      }
    }
  }
}
