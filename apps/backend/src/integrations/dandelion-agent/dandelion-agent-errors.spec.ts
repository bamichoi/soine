import {
  AgentError,
  type FollowUpOp,
  mapFollowUpError,
  mapUpstreamError,
  parseRetryAfter,
} from './dandelion-agent-errors';

describe('dandelion agent error mapping (ADR-0021 8-1)', () => {
  it.each([
    [400, 'invalid_request', 400, 'agent_invalid_request'],
    [400, 'actor_invalid', 400, 'agent_invalid_request'],
    [413, 'invalid_request', 400, 'agent_invalid_request'],
    [422, 'idempotency_mismatch', 400, 'agent_invalid_request'],
    [401, 'unauthenticated', 503, 'agent_auth_failed'],
    [403, 'scope_denied', 403, 'agent_forbidden'],
    [403, 'browser_not_allowed', 403, 'agent_forbidden'],
    [404, 'not_found', 404, 'agent_not_found'],
    [409, 'run_in_progress', 409, 'run_in_progress'],
    [409, 'request_in_progress', 409, 'request_in_progress'],
    [409, 'conflict', 409, 'agent_conflict'],
    [429, 'rate_limited', 429, 'agent_rate_limited'],
    [429, 'daily_quota_exceeded', 429, 'agent_quota_exceeded'],
    [503, 'busy', 503, 'agent_busy'],
    [503, 'agent_unavailable', 503, 'agent_busy'],
    [500, 'internal_error', 502, 'agent_upstream_error'],
    [502, null, 502, 'agent_upstream_error'],
    [405, 'method_not_allowed', 502, 'agent_upstream_error'],
  ])('maps %i %s to %i %s', (status, code, expectedStatus, expectedCode) => {
    const error = mapUpstreamError(status, code);

    expect(error).toBeInstanceOf(AgentError);
    expect(error.status).toBe(expectedStatus);
    expect(error.code).toBe(expectedCode);
    expect(error.toBody()).toEqual({
      error: { code: expectedCode, message: expect.any(String) },
    });
  });

  it('keeps Retry-After for 429 and 503', () => {
    expect(mapUpstreamError(429, 'rate_limited', 7).retryAfterSeconds).toBe(7);
    expect(mapUpstreamError(503, 'busy', 3).retryAfterSeconds).toBe(3);
  });

  it('never passes the upstream message to the browser', () => {
    const error = mapUpstreamError(400, 'invalid_request');
    expect(error.message).not.toMatch(/invalid_request/);
  });

  it.each([
    ['5', 5],
    [' 12 ', 12],
    ['0', 1],
    ['99999', 3600],
    ['Wed, 21 Oct 2015 07:28:00 GMT', undefined],
    ['-1', undefined],
    [null, undefined],
  ])('parses Retry-After %p as %p', (value, expected) => {
    expect(parseRetryAfter(value)).toBe(expected);
  });
});

describe('follow-up error mapping (ADR-0023 8)', () => {
  it.each<[FollowUpOp, number, string | null, number, string]>([
    ['candidates', 403, 'scope_denied', 403, 'follow_up_write_disabled'],
    ['metric_objects', 403, 'scope_denied', 403, 'follow_up_write_disabled'],
    ['create', 403, 'scope_denied', 403, 'follow_up_write_disabled'],
    ['start', 403, 'scope_denied', 403, 'follow_up_write_disabled'],
    ['suggest', 403, 'scope_denied', 403, 'follow_up_write_disabled'],
    ['create', 409, 'conflict', 409, 'follow_up_exists'],
    ['start', 409, 'conflict', 409, 'follow_up_not_startable'],
    ['create', 422, 'idempotency_mismatch', 422, 'idempotency_mismatch'],
    ['start', 422, 'idempotency_mismatch', 422, 'idempotency_mismatch'],
    ['suggest', 422, 'suggestion_failed', 422, 'follow_up_suggestion_not_found'],
    ['suggest', 422, null, 422, 'follow_up_suggestion_not_found'],
    ['suggest', 422, 'invalid_request', 422, 'follow_up_suggestion_not_found'],
  ])('maps %s %i %s to %i %s', (op, status, code, expectedStatus, expectedCode) => {
    const error = mapFollowUpError(op, status, code);

    expect(error?.status).toBe(expectedStatus);
    expect(error?.code).toBe(expectedCode);
  });

  it.each<[FollowUpOp, number, string | null]>([
    ['create', 400, 'invalid_request'],
    ['suggest', 400, 'invalid_request'],
    ['create', 404, 'not_found'],
    ['start', 404, 'not_found'],
    ['create', 409, 'request_in_progress'],
    ['start', 409, 'request_in_progress'],
    ['create', 403, 'role_not_allowed'],
    ['create', 422, 'something_else'],
    ['suggest', 503, 'busy'],
    ['suggest', 409, 'conflict'],
  ])('leaves %s %i %s to the common mapping', (op, status, code) => {
    expect(mapFollowUpError(op, status, code)).toBeNull();
  });

  it('keeps soine wording, not the upstream code, in follow-up messages', () => {
    expect(mapFollowUpError('create', 409, 'conflict')?.message).not.toMatch(/conflict/);
  });
});
