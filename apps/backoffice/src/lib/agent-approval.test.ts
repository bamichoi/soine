import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  APPROVAL_BADGES,
  approvalPhase,
  approvalRows,
  approveButtonLabel,
  isAwaitingDecision,
  isIrreversible,
  phaseNote,
  showsDecisionButtons,
  showsRecommendation,
} from './agent-approval.ts';
import type { AgentActionRequest } from './agent-types.ts';

function card(patch: Partial<AgentActionRequest> = {}): AgentActionRequest {
  return {
    actionName: '문의 기록 추가',
    changes: [],
    completedAt: null,
    createdAt: '2026-12-01T05:31:00Z',
    error: null,
    id: '00000000-0000-4000-8000-000000000001',
    irreversible: false,
    parameters: {},
    recommendation: '',
    resultSummary: null,
    source: 'recommendation',
    status: 'pending',
    target: null,
    ...patch,
  };
}

describe('카드 단계', () => {
  test('대기 → 보내는 중 → 처리 결과', () => {
    assert.equal(approvalPhase(card()), 'pending');
    assert.equal(approvalPhase(card(), { sending: 'approve' }), 'sending-approve');
    assert.equal(approvalPhase(card(), { sending: 'reject' }), 'sending-reject');
    assert.equal(approvalPhase(card({ status: 'completed' })), 'executed');
    assert.equal(approvalPhase(card({ error: '권한 없음', status: 'completed' })), 'failed');
    assert.equal(approvalPhase(card({ status: 'rejected' })), 'rejected');
  });

  test('중지로 닫은 대기 카드는 처리 안 됨, 이미 처리된 카드는 그대로', () => {
    assert.equal(approvalPhase(card(), { expired: true }), 'expired');
    assert.equal(approvalPhase(card({ status: 'completed' }), { expired: true }), 'executed');
  });

  test('직접 실행 카드는 버튼 없이 실행 중', () => {
    const direct = card({ source: 'direct' });

    assert.equal(approvalPhase(direct), 'running');
    assert.equal(showsDecisionButtons(approvalPhase(direct)), false);
    assert.equal(phaseNote('running'), '실행하는 중…');
  });

  test('버튼과 입력칸 잠금은 대기·보내는 중에만', () => {
    assert.equal(isAwaitingDecision(card()), true);
    assert.equal(isAwaitingDecision(card(), { sending: 'approve' }), true);
    assert.equal(isAwaitingDecision(card({ status: 'rejected' })), false);
    assert.equal(isAwaitingDecision(card(), { expired: true }), false);
  });

  test('배지 글자', () => {
    assert.deepEqual(APPROVAL_BADGES.pending, { label: '승인 대기', tone: 'idle' });
    assert.deepEqual(APPROVAL_BADGES.executed, { label: '실행됨', tone: 'done' });
    assert.deepEqual(APPROVAL_BADGES.failed, { label: '실패', tone: 'negative' });
    assert.deepEqual(APPROVAL_BADGES.expired, { label: '처리 안 됨', tone: 'muted' });
  });
});

describe('되돌릴 수 없음', () => {
  test('새 카드는 irreversible 값을 따른다', () => {
    const target = { key: 'VQR8GVCP', label: '김하늘', object: '예약' };

    assert.equal(isIrreversible(card({ irreversible: true, target })), true);
    // 이름이 목록에 있어도 새 카드면 단델리온 값을 따른다
    assert.equal(isIrreversible(card({ actionName: '예약 취소', target })), false);
  });

  test('오래된 카드(target·changes 없음)는 액션 이름 목록으로 정한다', () => {
    assert.equal(isIrreversible(card({ actionName: '예약 취소·환불' })), true);
    assert.equal(isIrreversible(card({ actionName: '콘셉트 삭제' })), true);
    assert.equal(isIrreversible(card({ actionName: '문의 기록 추가' })), false);
  });

  test('주 버튼: 되돌릴 수 없으면 동작 이름을 넣는다', () => {
    assert.equal(approveButtonLabel(card({ actionName: '예약 취소·환불' })), '예약 취소·환불 승인');
    assert.equal(approveButtonLabel(card()), '승인');
  });
});

describe('바뀌는 것 칸', () => {
  test('changes가 있으면 이전 → 새 값, before가 없으면 새 값만', () => {
    const rows = approvalRows(
      card({
        changes: [
          { after: '취소환불', before: '예약중', field: '예약 상태' },
          { after: 50_000, field: '환불 금액' },
        ],
      }),
      'pending',
    );

    assert.deepEqual(rows, [
      { after: '취소환불', before: '예약중', emphasize: false, label: '예약 상태' },
      { after: '50,000', before: null, emphasize: true, label: '환불 금액' },
    ]);
  });

  test('changes가 비면 parameters를 표시 이름 그대로, 권고 문장도 보인다', () => {
    const old = card({
      parameters: Object.fromEntries([
        ['기록', '고객 통화 완료'],
        ['알림', false],
      ]),
      recommendation: '통화 기록을 남길까요?',
    });

    assert.deepEqual(approvalRows(old, 'pending'), [
      { after: '고객 통화 완료', before: null, emphasize: false, label: '기록' },
      { after: '아니오', before: null, emphasize: false, label: '알림' },
    ]);
    assert.equal(showsRecommendation(old), true);
    assert.equal(
      showsRecommendation(card({ changes: [{ after: 1, field: 'a' }], recommendation: 'x' })),
      false,
    );
  });

  test('처리 안 됨 카드는 칸을 지운다, 처리 뒤에는 남긴다', () => {
    const changed = card({ changes: [{ after: 'b', before: 'a', field: '상태' }] });

    assert.deepEqual(approvalRows(changed, 'expired'), []);
    assert.equal(approvalRows(changed, 'executed').length, 1);
    assert.equal(approvalRows(changed, 'rejected').length, 1);
  });

  test('거절·실패·처리 안 됨 한 줄 문구 (취소 사유 줄은 없다)', () => {
    assert.equal(phaseNote('rejected'), '실행하지 않았어요. 데이터는 그대로예요.');
    assert.equal(
      phaseNote('expired'),
      '대화를 중지해서 실행하지 않았어요. 다시 하려면 새로 요청해 주세요.',
    );
    assert.equal(phaseNote('executed'), null);
  });
});
