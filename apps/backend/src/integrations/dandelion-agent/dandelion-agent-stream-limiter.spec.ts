import { AgentStreamLimiter } from './dandelion-agent-stream-limiter';

describe('AgentStreamLimiter (ADR-0021 4-4)', () => {
  it('closes the oldest connection when one admin opens a fourth', () => {
    const limiter = new AgentStreamLimiter(3, 25);
    const kicks = [jest.fn(), jest.fn(), jest.fn(), jest.fn()];

    for (const kick of kicks) {
      limiter.acquire('choidolsang', 'admin-1', kick);
    }

    expect(kicks[0]).toHaveBeenCalledTimes(1);
    expect(kicks.slice(1).every((kick) => kick.mock.calls.length === 0)).toBe(true);
    expect(limiter.open).toBe(3);
  });

  it('counts each service separately for the same admin', () => {
    const limiter = new AgentStreamLimiter(1, 25);
    const first = jest.fn();

    limiter.acquire('choidolsang', 'admin-1', first);
    limiter.acquire('goodplace', 'admin-1', jest.fn());

    expect(first).not.toHaveBeenCalled();
    expect(limiter.open).toBe(2);
  });

  it('refuses a new connection with 503 agent_busy when the backend is full', () => {
    const limiter = new AgentStreamLimiter(3, 2);
    limiter.acquire('choidolsang', 'admin-1', jest.fn());
    limiter.acquire('choidolsang', 'admin-2', jest.fn());

    expect(() => limiter.acquire('choidolsang', 'admin-3', jest.fn())).toThrow(
      expect.objectContaining({ code: 'agent_busy', retryAfterSeconds: 5, status: 503 }),
    );
    expect(limiter.open).toBe(2);
  });

  it('frees the slot on release, once', () => {
    const limiter = new AgentStreamLimiter(3, 1);
    const slot = limiter.acquire('choidolsang', 'admin-1', jest.fn());

    slot.release();
    slot.release();

    expect(limiter.open).toBe(0);
    expect(() => limiter.acquire('choidolsang', 'admin-2', jest.fn())).not.toThrow();
  });

  it('does not double-count a kicked slot when it is released later', () => {
    const limiter = new AgentStreamLimiter(1, 25);
    const old = limiter.acquire('choidolsang', 'admin-1', jest.fn());
    limiter.acquire('choidolsang', 'admin-1', jest.fn());

    old.release();

    expect(limiter.open).toBe(1);
  });
});
