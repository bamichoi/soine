import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  AGENT_BUSY_TEXT,
  AGENT_FORBIDDEN_TEXT,
  AGENT_INVALID_TEXT,
  AGENT_NOT_FOUND_TEXT,
  AGENT_TURN_ERROR_TEXT,
  describeAgentError,
  parseRetryAfter,
  rateLimitText,
  toAgentApiError,
} from './agent-errors.ts';

describe('오류 code → 자리·문구', () => {
  const cases: [number, string, string, string][] = [
    [401, 'login_required', 'session', '다시 로그인해 주세요.'],
    [403, 'service_forbidden', 'turn', AGENT_FORBIDDEN_TEXT],
    [403, 'agent_forbidden', 'turn', AGENT_FORBIDDEN_TEXT],
    [400, 'agent_invalid_request', 'invalid', AGENT_INVALID_TEXT],
    [404, 'agent_not_found', 'not-found', AGENT_NOT_FOUND_TEXT],
    [409, 'run_in_progress', 'busy', AGENT_BUSY_TEXT],
    [409, 'request_in_progress', 'busy', AGENT_BUSY_TEXT],
    [409, 'agent_conflict', 'conflict', ''],
    [429, 'agent_rate_limited', 'rate', '요청이 많아요. 잠시 뒤에 다시 보내 주세요.'],
    [500, 'internal_error', 'turn', AGENT_TURN_ERROR_TEXT],
    [502, 'agent_upstream_error', 'turn', AGENT_TURN_ERROR_TEXT],
    [503, 'agent_busy', 'turn', AGENT_TURN_ERROR_TEXT],
    [504, 'agent_timeout', 'turn', AGENT_TURN_ERROR_TEXT],
  ];

  for (const [status, code, place, message] of cases) {
    test(`${status} ${code}`, () => {
      assert.deepEqual(describeAgentError(status, code), { message, place });
    });
  }

  test('503 agent_unavailable·agent_auth_failed는 대화 카드 전체를 바꾼다', () => {
    assert.equal(describeAgentError(503, 'agent_unavailable').place, 'unavailable');
    assert.equal(describeAgentError(503, 'agent_auth_failed').place, 'unavailable');
    assert.equal(
      describeAgentError(503, 'agent_auth_failed').message,
      '지금은 에이전트를 쓸 수 없어요',
    );
  });

  test('하루 한도(agent_quota_exceeded)도 입력칸 위 띠', () => {
    assert.equal(describeAgentError(429, 'agent_quota_exceeded').place, 'rate');
  });

  test('code가 없으면 상태 코드로 판단한다(네트워크 오류는 차례 오류)', () => {
    assert.equal(describeAgentError(401, null).place, 'session');
    assert.equal(describeAgentError(404, null).place, 'not-found');
    assert.equal(describeAgentError(429, null).place, 'rate');
    assert.equal(describeAgentError(0, null).place, 'turn');
  });

  test('429 띠는 Retry-After 초를 센다', () => {
    assert.equal(rateLimitText(28), '요청이 많아요. 28초 뒤에 다시 보내 주세요.');
    assert.equal(rateLimitText(null), '요청이 많아요. 잠시 뒤에 다시 보내 주세요.');
  });
});

describe('응답 → AgentApiError', () => {
  test('본문 code와 Retry-After를 읽는다', async () => {
    const response = new Response(
      JSON.stringify({ error: { code: 'agent_rate_limited', message: 'x' } }),
      { headers: { 'Retry-After': '7' }, status: 429 },
    );
    const error = await toAgentApiError(response);

    assert.equal(error.status, 429);
    assert.equal(error.code, 'agent_rate_limited');
    assert.equal(error.retryAfter, 7);
  });

  test('JSON이 아니어도 상태 코드는 남긴다', async () => {
    const error = await toAgentApiError(new Response('<html>', { status: 502 }));

    assert.equal(error.status, 502);
    assert.equal(error.code, null);
    assert.equal(error.retryAfter, null);
  });

  test('Retry-After는 초 숫자만', () => {
    assert.equal(parseRetryAfter('15'), 15);
    assert.equal(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT'), null);
    assert.equal(parseRetryAfter(null), null);
  });
});
