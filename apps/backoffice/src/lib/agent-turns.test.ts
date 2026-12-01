import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { answerAnnouncement, conversationGroup, formatListTime } from './agent-format.ts';
import { applyStreamEvent, buildTurns, newTurn, stopNote, stopTurn } from './agent-turns.ts';
import type { AgentActionRequest, AgentMessage } from './agent-types.ts';

const CARD: AgentActionRequest = {
  actionName: '예약 취소·환불',
  changes: [],
  completedAt: null,
  createdAt: null,
  error: null,
  id: '00000000-0000-4000-8000-0000000000aa',
  irreversible: true,
  parameters: {},
  recommendation: '',
  resultSummary: null,
  source: 'recommendation',
  status: 'pending',
  target: null,
};

function message(patch: Partial<AgentMessage>): AgentMessage {
  return {
    actionRequests: [],
    actorName: null,
    clarification: null,
    content: '',
    createdAt: null,
    id: crypto.randomUUID(),
    kind: null,
    queries: [],
    role: 'assistant',
    runId: null,
    seq: 0,
    ...patch,
  };
}

describe('대화 상세 → 차례', () => {
  test('내 질문마다 차례를 만들고 단델리온 메시지를 붙인다', () => {
    const turns = buildTurns([
      message({ content: '두 번째', role: 'user', runId: 'r2', seq: 3 }),
      message({ content: '토요일 예약 보여 줘', role: 'user', runId: 'r1', seq: 1 }),
      message({ content: '**3건**이에요.', kind: 'answer', seq: 2 }),
      message({ actionRequests: [CARD], content: '', kind: 'answer', seq: 4 }),
    ]);

    assert.equal(turns.length, 2);
    assert.equal(turns[0].question, '토요일 예약 보여 줘');
    assert.deepEqual(
      turns[0].items.map((item) => item.kind),
      ['answer'],
    );
    assert.deepEqual(
      turns[1].items.map((item) => item.kind),
      ['action'],
    );
  });
});

describe('스트림 이벤트', () => {
  test('status는 한 줄만 바꾸고, done이 오면 지운다', () => {
    let turn = { ...newTurn('t', '질문', 'r1'), running: true };
    turn = applyStreamEvent(turn, { data: { progress: '예약 조회 중' }, type: 'status' });
    turn = applyStreamEvent(turn, { data: { progress: '정리 중' }, type: 'status' });

    assert.equal(turn.progress, '정리 중');
    assert.equal(turn.items.length, 0);

    turn = applyStreamEvent(turn, { data: { status: 'completed' }, type: 'done' });
    assert.equal(turn.progress, null);
    assert.equal(turn.running, false);
  });

  test('snapshot은 카드 상태를 받은 값으로 바꾸고 조회 표는 지킨다', () => {
    let turn = { ...newTurn('t', '질문', 'r1'), running: true };
    turn = applyStreamEvent(turn, {
      data: {
        columns: ['번호'],
        hasMore: false,
        purpose: '예약 조회',
        queryId: 'q1',
        rowCount: 1,
        rows: [['VQR8GVCP']],
        truncated: false,
      },
      type: 'query',
    });
    turn = applyStreamEvent(turn, { data: CARD, type: 'action_request' });
    turn = applyStreamEvent(turn, {
      data: {
        actionRequests: [{ ...CARD, status: 'completed' }],
        progress: '안내 문자 준비 중',
        status: 'running',
      },
      type: 'snapshot',
    });

    assert.equal(turn.items.length, 2);
    const [query, action] = turn.items;
    assert.equal(query.kind === 'query' && query.query.rows?.length, 1);
    assert.equal(action.kind === 'action' && action.card.status, 'completed');
    assert.equal(turn.progress, '안내 문자 준비 중');
  });

  test('answer의 조회 목록(rows 없음)이 먼저 받은 rows를 지우지 않는다', () => {
    let turn = newTurn('t', '질문', 'r1');
    const query = {
      columns: ['번호'],
      hasMore: false,
      purpose: '예약 조회',
      queryId: 'q1',
      rowCount: 1,
    };
    turn = applyStreamEvent(turn, { data: { ...query, rows: [['A']] }, type: 'query' });
    turn = applyStreamEvent(turn, {
      data: {
        actionRequests: [],
        answer: '끝',
        clarification: null,
        messageId: null,
        queries: [query],
      },
      type: 'answer',
    });

    const first = turn.items[0];
    assert.equal(first.kind === 'query' && first.query.rows?.[0]?.[0], 'A');
    assert.equal(turn.items.at(-1)?.kind, 'answer');
  });

  test('중지 문구: 실행된 액션이 있으면 이름을 넣는다', () => {
    const turn = newTurn('t', '질문', 'r1');
    assert.equal(stopNote(turn), '중지했어요.');

    const executed = applyStreamEvent(turn, {
      data: { ...CARD, status: 'completed' },
      type: 'action_request',
    });
    assert.equal(
      stopNote(executed),
      '중지했어요. 이미 실행된 예약 취소·환불은 그대로 남아 있어요.',
    );
    assert.equal(stopTurn(executed).items.at(-1)?.kind, 'note');
  });
});

describe('표시', () => {
  const now = new Date('2026-12-01T06:00:00Z');

  test('목록 묶음: 오늘 / 어제 / 지난 7일 / 이전 (한국 날짜 기준)', () => {
    assert.equal(conversationGroup('2026-12-01T01:00:00Z', now), '오늘');
    assert.equal(conversationGroup('2026-11-30T14:59:00Z', now), '어제');
    assert.equal(conversationGroup('2026-11-30T15:01:00Z', now), '오늘');
    assert.equal(conversationGroup('2026-11-27T05:00:00Z', now), '지난 7일');
    assert.equal(conversationGroup('2026-11-01T05:00:00Z', now), '이전');
  });

  test('목록 시각: 오늘·어제는 시각, 그 전은 날짜', () => {
    assert.match(formatListTime('2026-12-01T05:31:00Z', now), /2:31/);
    assert.equal(formatListTime('2026-11-27T05:00:00Z', now), '11월 27일');
  });

  test('긴 답은 앞 두 문장 + 안내', () => {
    const long = `첫 문장이에요. 둘째 문장이에요. ${'가'.repeat(600)}.`;

    assert.equal(
      answerAnnouncement(long),
      '첫 문장이에요. 둘째 문장이에요. 답이 길어요. 대화 기록에서 읽어 주세요.',
    );
    assert.equal(answerAnnouncement('**3건**이에요.'), '3건이에요.');
  });
});
