import { DandelionRateLimiter } from './dandelion-rate-limiter';

function createLimiter() {
  let now = 1_000_000;
  const limiter = new DandelionRateLimiter(() => now, 60, 20, 20);

  return {
    advance: (ms: number) => {
      now += ms;
    },
    limiter,
  };
}

describe('DandelionRateLimiter key bucket (D-11)', () => {
  it('allows a burst of 20 then answers 429 with Retry-After', () => {
    const { limiter } = createLimiter();
    const decisions = Array.from({ length: 21 }, () => limiter.consumeKey('dnd-choidolsang-01'));

    expect(decisions.slice(0, 20).every((decision) => decision.allowed)).toBe(true);
    expect(decisions[20]).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it('refills one token per second (60 per minute)', () => {
    const { advance, limiter } = createLimiter();

    for (let index = 0; index < 20; index += 1) {
      limiter.consumeKey('k');
    }

    advance(500);
    expect(limiter.consumeKey('k')).toEqual({ allowed: false, retryAfterSeconds: 1 });
    advance(600);
    expect(limiter.consumeKey('k').allowed).toBe(true);
    expect(limiter.consumeKey('k').allowed).toBe(false);
  });

  it('keeps keys separate', () => {
    const { limiter } = createLimiter();

    for (let index = 0; index < 20; index += 1) {
      limiter.consumeKey('a');
    }

    expect(limiter.consumeKey('a').allowed).toBe(false);
    expect(limiter.consumeKey('b').allowed).toBe(true);
  });
});

describe('DandelionRateLimiter auth failures per IP (D-11)', () => {
  it('blocks the IP for a minute after 20 failures in a minute', () => {
    const { advance, limiter } = createLimiter();

    for (let index = 0; index < 19; index += 1) {
      limiter.recordAuthFailure('1.1.1.1');
    }

    expect(limiter.checkIp('1.1.1.1').allowed).toBe(true);
    limiter.recordAuthFailure('1.1.1.1');
    expect(limiter.checkIp('1.1.1.1')).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(limiter.checkIp('2.2.2.2').allowed).toBe(true);

    advance(30_000);
    expect(limiter.checkIp('1.1.1.1')).toEqual({ allowed: false, retryAfterSeconds: 30 });
    advance(30_000);
    expect(limiter.checkIp('1.1.1.1').allowed).toBe(true);
  });

  it('forgets failures older than a minute', () => {
    const { advance, limiter } = createLimiter();

    for (let index = 0; index < 19; index += 1) {
      limiter.recordAuthFailure('1.1.1.1');
    }

    advance(60_000);
    limiter.recordAuthFailure('1.1.1.1');
    expect(limiter.checkIp('1.1.1.1').allowed).toBe(true);
  });
});
