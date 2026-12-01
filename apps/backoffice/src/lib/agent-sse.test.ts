import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  connectFailureAction,
  RECONNECT_DELAYS_MS,
  reconnectDelay,
  SseParser,
  shouldReconnectOnClose,
  streamErrorAction,
  toStreamEvent,
} from './agent-sse.ts';

describe('SseParser', () => {
  test('여러 이벤트를 한 조각에서 나눈다', () => {
    const parser = new SseParser();
    const items = parser.push(
      'event: status\ndata: {"progress":"조회 중"}\n\nevent: done\ndata: {"status":"completed"}\n\n',
    );

    assert.deepEqual(items, [
      { data: '{"progress":"조회 중"}', kind: 'event', type: 'status' },
      { data: '{"status":"completed"}', kind: 'event', type: 'done' },
    ]);
  });

  test('줄 중간에서 잘린 조각을 이어 읽는다', () => {
    const parser = new SseParser();

    assert.deepEqual(parser.push('event: sta'), []);
    assert.deepEqual(parser.push('tus\ndata: {"progr'), []);
    assert.deepEqual(parser.push('ess":"a"}\n'), []);
    assert.deepEqual(parser.push('\n'), [
      { data: '{"progress":"a"}', kind: 'event', type: 'status' },
    ]);
  });

  test('\\r\\n 줄 끝이 조각 경계에서 갈라져도 한 줄로 본다', () => {
    const parser = new SseParser();

    assert.deepEqual(parser.push('event: done\r'), []);
    assert.deepEqual(parser.push('\ndata: {"status":"failed"}\r\n\r\n'), [
      { data: '{"status":"failed"}', kind: 'event', type: 'done' },
    ]);
  });

  test('ping 주석은 comment로 내고 이벤트를 만들지 않는다', () => {
    const parser = new SseParser();
    const items = parser.push(': ping\n\nevent: status\n: ping\ndata: {"progress":"b"}\n\n');

    assert.deepEqual(items, [
      { kind: 'comment' },
      { kind: 'comment' },
      { data: '{"progress":"b"}', kind: 'event', type: 'status' },
    ]);
  });

  test('여러 data 줄은 줄바꿈으로 잇고, event가 없으면 message', () => {
    const parser = new SseParser();

    assert.deepEqual(parser.push('data: a\ndata: b\n\n'), [
      { data: 'a\nb', kind: 'event', type: 'message' },
    ]);
  });
});

describe('toStreamEvent', () => {
  test('아는 종류만, JSON 객체만 받는다', () => {
    assert.deepEqual(toStreamEvent({ data: '{"progress":"x"}', kind: 'event', type: 'status' }), {
      data: { progress: 'x' },
      type: 'status',
    });
    assert.equal(toStreamEvent({ data: '{}', kind: 'event', type: 'unknown' }), null);
    assert.equal(toStreamEvent({ data: 'not json', kind: 'event', type: 'status' }), null);
    assert.equal(toStreamEvent({ data: '[1]', kind: 'event', type: 'status' }), null);
    assert.equal(toStreamEvent({ kind: 'comment' }), null);
  });
});

describe('다시 붙기 판단', () => {
  test('stream_closed는 띠 없이 바로 다시 붙는다', () => {
    assert.equal(streamErrorAction('stream_closed', true), 'reconnect-silent');
  });

  test('agent_auth_failed·stream_replaced는 다시 붙지 않는다', () => {
    assert.equal(streamErrorAction('agent_auth_failed', false), 'unavailable');
    assert.equal(streamErrorAction('stream_replaced', false), 'replaced');
  });

  test('event_too_large는 대화 상세를 다시 읽고, agent_failed는 차례 오류', () => {
    assert.equal(streamErrorAction('event_too_large', false), 'reload-detail');
    assert.equal(streamErrorAction('agent_failed', false), 'turn-error');
  });

  test('모르는 code는 서버의 reconnect 값을 따른다', () => {
    assert.equal(streamErrorAction('something_new', true), 'reconnect-silent');
    assert.equal(streamErrorAction('something_new', false), 'turn-error');
  });

  test('간격은 1·2·4·8·15·15초, 6번 뒤에는 null', () => {
    assert.deepEqual(
      RECONNECT_DELAYS_MS.map((_, index) => reconnectDelay(index)),
      [1000, 2000, 4000, 8000, 15_000, 15_000],
    );
    assert.equal(reconnectDelay(6), null);
  });

  test('Retry-After가 더 길면 그만큼 기다린다', () => {
    assert.equal(reconnectDelay(0, 5), 5000);
    assert.equal(reconnectDelay(4, 5), 15_000);
  });

  test('연결 실패: 네트워크·5xx·429는 다시, 401은 로그인, 키 문제는 사용 불가, 4xx는 멈춤', () => {
    assert.equal(connectFailureAction(0, null), 'retry');
    assert.equal(connectFailureAction(502, 'agent_upstream_error'), 'retry');
    assert.equal(connectFailureAction(503, 'agent_busy'), 'retry');
    assert.equal(connectFailureAction(429, 'agent_rate_limited'), 'retry');
    assert.equal(connectFailureAction(401, 'login_required'), 'session');
    assert.equal(connectFailureAction(503, 'agent_unavailable'), 'unavailable');
    assert.equal(connectFailureAction(503, 'agent_auth_failed'), 'unavailable');
    assert.equal(connectFailureAction(404, 'agent_not_found'), 'stop');
    assert.equal(connectFailureAction(403, 'service_forbidden'), 'stop');
  });

  test('done 없이 닫히면 다시 붙고, done 뒤 닫히면 끝', () => {
    assert.equal(shouldReconnectOnClose(false), true);
    assert.equal(shouldReconnectOnClose(true), false);
  });
});
