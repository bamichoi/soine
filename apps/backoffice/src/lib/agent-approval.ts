// 승인 카드 표시 규칙 (docs/design/agent-chat.md 4절, 머리 "2026-12-01 사용자 확정", ADR-0021 9-1).
// 단델리온 카드 상태는 pending·completed·rejected뿐이다. 실패는 completed + error, '처리 안 됨'은 화면이 중지 뒤에 정한다.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).
import type { AgentActionRequest, AgentJson } from './agent-types';

/** 카드 동작 이름 h4 id. 포커스를 옮길 때 쓴다. */
export function approvalHeadingId(cardId: string): string {
  return `agent-card-${cardId}`;
}

/** 카드가 보여 줄 단계 */
export type ApprovalPhase =
  | 'pending'
  | 'sending-approve'
  | 'sending-reject'
  | 'running'
  | 'executed'
  | 'rejected'
  | 'failed'
  | 'expired';

/** 화면이 들고 있는 카드별 상태(서버에 없는 것) */
export type ApprovalLocal = {
  /** 승인·거절 요청을 보내는 중 */
  sending?: 'approve' | 'reject' | null;
  /** 중지해서 대기 카드를 닫았음 */
  expired?: boolean;
};

export function approvalPhase(card: AgentActionRequest, local: ApprovalLocal = {}): ApprovalPhase {
  if (card.status === 'completed') {
    return card.error ? 'failed' : 'executed';
  }

  if (card.status === 'rejected') {
    return 'rejected';
  }

  if (local.expired) {
    return 'expired';
  }

  // 직접 실행(source=direct)이거나 상태를 모르는 카드는 승인 버튼 없이 실행 중으로 본다.
  if (card.status !== 'pending' || card.source !== 'recommendation') {
    return 'running';
  }

  if (local.sending === 'approve') {
    return 'sending-approve';
  }

  return local.sending === 'reject' ? 'sending-reject' : 'pending';
}

export type ApprovalTone = 'active' | 'done' | 'idle' | 'muted' | 'negative';

export const APPROVAL_BADGES: Record<ApprovalPhase, { label: string; tone: ApprovalTone }> = {
  executed: { label: '실행됨', tone: 'done' },
  expired: { label: '처리 안 됨', tone: 'muted' },
  failed: { label: '실패', tone: 'negative' },
  pending: { label: '승인 대기', tone: 'idle' },
  rejected: { label: '거절됨', tone: 'muted' },
  running: { label: '승인됨', tone: 'active' },
  'sending-approve': { label: '승인 대기', tone: 'idle' },
  'sending-reject': { label: '승인 대기', tone: 'idle' },
};

/** 승인·거절 버튼을 보일 단계 */
export function showsDecisionButtons(phase: ApprovalPhase): boolean {
  return phase === 'pending' || phase === 'sending-approve' || phase === 'sending-reject';
}

/** 승인 대기로 입력칸을 잠글 카드인가 */
export function isAwaitingDecision(card: AgentActionRequest, local: ApprovalLocal = {}): boolean {
  return showsDecisionButtons(approvalPhase(card, local));
}

/**
 * 되돌릴 수 없는 동작 목록(사용자 확정: 단델리온이 target·changes·irreversible을 보내기 전 임시).
 * 이 글자가 액션 이름에 들어 있으면 되돌릴 수 없음으로 본다.
 */
export const IRREVERSIBLE_ACTION_NAMES = ['예약 취소', '콘셉트 삭제', '컨셉 삭제'] as const;

/** 단델리온이 새 카드 모양(target 또는 changes)을 보냈는가 */
export function hasStructuredChanges(card: AgentActionRequest): boolean {
  return card.target !== null || card.changes.length > 0;
}

/** 되돌릴 수 없는 동작인가. 새 카드면 irreversible, 오래된 카드면 액션 이름 목록으로 정한다. */
export function isIrreversible(card: AgentActionRequest): boolean {
  if (card.irreversible) {
    return true;
  }

  if (hasStructuredChanges(card)) {
    return false;
  }

  return IRREVERSIBLE_ACTION_NAMES.some((name) => card.actionName.includes(name));
}

/** 주 버튼 글자. 되돌릴 수 없으면 무엇을 누르는지 버튼만 읽어도 알게 동작 이름을 넣는다. */
export function approveButtonLabel(card: AgentActionRequest): string {
  const name = card.actionName.trim();
  return isIrreversible(card) && name ? `${name} 승인` : '승인';
}

/** 누른 뒤 보내는 중 글자 */
export function sendingLabel(decision: 'approve' | 'reject'): string {
  return decision === 'approve' ? '승인하는 중…' : '거절하는 중…';
}

/** 처리 뒤 카드 안 한 줄 */
export function phaseNote(phase: ApprovalPhase): string | null {
  switch (phase) {
    case 'rejected':
      return '실행하지 않았어요. 데이터는 그대로예요.';
    case 'expired':
      return '대화를 중지해서 실행하지 않았어요. 다시 하려면 새로 요청해 주세요.';
    case 'running':
      return '실행하는 중…';
    default:
      return null;
  }
}

// ─────────────────────────────── 값 표시 ───────────────────────────────

/** 표시용 값(JSON) → 한 줄 글자 */
export function formatAgentValue(value: AgentJson | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '없음';
  }

  if (typeof value === 'boolean') {
    return value ? '예' : '아니오';
  }

  if (typeof value === 'number') {
    return value.toLocaleString('ko-KR');
  }

  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => formatAgentValue(item)).join(', ');
  }

  return Object.entries(value)
    .map(([key, item]) => `${key}: ${formatAgentValue(item)}`)
    .join(', ');
}

export type ApprovalRow = {
  label: string;
  /** 이전 값. 없으면 새 값만 보인다 */
  before: string | null;
  after: string;
  /** 금액처럼 굵게 보일 값 */
  emphasize: boolean;
};

const MONEY_FIELD = /금액|가격|잔금|예약금|환불|결제|수수료|원$/;

/**
 * 카드 '바뀌는 것' 칸의 줄. changes가 있으면 이전 → 새 값, 없으면 parameters를 표시 이름 그대로.
 * 중지로 '처리 안 됨'이 된 카드는 칸을 지운다(빈 배열).
 */
export function approvalRows(card: AgentActionRequest, phase: ApprovalPhase): ApprovalRow[] {
  if (phase === 'expired') {
    return [];
  }

  if (card.changes.length > 0) {
    return card.changes.map((change) => ({
      after: formatAgentValue(change.after),
      before: 'before' in change ? formatAgentValue(change.before) : null,
      emphasize: MONEY_FIELD.test(change.field) && typeof change.after === 'number',
      label: change.field,
    }));
  }

  const parameters = card.parameters;

  if (typeof parameters !== 'object' || parameters === null || Array.isArray(parameters)) {
    return [];
  }

  return Object.entries(parameters).map(([label, value]) => ({
    after: formatAgentValue(value),
    before: null,
    emphasize: MONEY_FIELD.test(label) && typeof value === 'number',
    label,
  }));
}

/** changes가 없을 때(오래된 카드)는 단델리온 권고 문장을 함께 보인다. */
export function showsRecommendation(card: AgentActionRequest): boolean {
  return card.changes.length === 0 && card.recommendation.trim() !== '';
}
