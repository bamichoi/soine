'use client';

import Link from 'next/link';
import { AgentSpinner } from '@/components/agent-spinner';
import { Icon } from '@/components/icon';
import { StatusBadge } from '@/components/status-badge';
import type { AdminService } from '@/lib/admin-auth-api';
import {
  APPROVAL_BADGES,
  type ApprovalLocal,
  type ApprovalPhase,
  approvalHeadingId,
  approvalPhase,
  approvalRows,
  approveButtonLabel,
  isIrreversible,
  phaseNote,
  sendingLabel,
  showsDecisionButtons,
  showsRecommendation,
} from '@/lib/agent-approval';
import { formatTime } from '@/lib/agent-format';
import { agentTargetHref } from '@/lib/agent-links';
import type { AgentActionRequest } from '@/lib/agent-types';
import {
  DANGER_PRIMARY_BUTTON_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  REASON_TAG_CLASS_NAME,
  ROW_ACTION_BUTTON_CLASS_NAME,
  ROW_ACTION_ICON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 승인 카드 (docs/design/agent-chat.md 4·7절). 돈·데이터가 바뀌는 곳이라 대화 안에서 유일하게 선 있는 카드다.
// 승인·거절은 사람이 확정해야 함(ADR-0021 5). 거절 사유는 받지 않는다.

export type ApprovalCardLocal = ApprovalLocal & {
  /** 승인·거절 요청 실패 문구(카드 아래) */
  error?: string | null;
};

const DECIDED_VERB: Partial<Record<ApprovalPhase, string>> = {
  executed: '승인',
  failed: '승인',
  rejected: '거절',
};

function TargetLine({ card, service }: { card: AgentActionRequest; service: AdminService }) {
  if (!card.target) {
    return null;
  }

  const href = agentTargetHref(service, card.target);
  const name = `${card.target.object} ${card.target.key}`.trim();

  return (
    <p className="text-[13px] text-[var(--muted)]">
      {href ? (
        <Link
          className={`rounded-sm font-semibold text-[var(--brand)] hover:underline ${FOCUS_CLASS_NAME}`}
          href={href}
        >
          {name}
        </Link>
      ) : (
        <span className="font-semibold text-[var(--foreground)]">{name}</span>
      )}
      {card.target.label ? ` · ${card.target.label}` : null}
    </p>
  );
}

function ChangeList({ card, phase }: { card: AgentActionRequest; phase: ApprovalPhase }) {
  const rows = approvalRows(card, phase);

  if (rows.length === 0) {
    return null;
  }

  const isMuted = phase === 'rejected' || phase === 'failed';

  return (
    <dl className="rounded-[14px] bg-[var(--background)] px-4 py-0.5">
      {rows.map((row, index) => (
        <div
          className="grid grid-cols-1 gap-0.5 border-b border-[var(--line)]/60 py-2.5 last:border-b-0 md:grid-cols-[96px_1fr] md:gap-3"
          // biome-ignore lint/suspicious/noArrayIndexKey: 같은 이름 줄이 있을 수 있고 순서는 고정이다.
          key={index}
        >
          <dt className="text-[13px] font-semibold text-[var(--muted)]">{row.label}</dt>
          <dd
            className={`flex flex-wrap items-center gap-x-2 text-[15px] font-semibold break-words ${
              isMuted ? 'text-[var(--muted)]' : ''
            }`}
          >
            {row.before !== null ? (
              <>
                <span className="font-medium text-[var(--muted)]">{row.before}</span>
                <span className="sr-only">에서</span>
                <Icon className={`size-3.5 ${FAINT_CLASS_NAME}`} name="arrow-right" />
              </>
            ) : null}
            <span className={row.emphasize ? 'font-extrabold tabular-nums' : ''}>{row.after}</span>
            {row.before !== null ? <span className="sr-only">으로</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ResultLine({ card, service }: { card: AgentActionRequest; service: AdminService }) {
  const href = agentTargetHref(service, card.target);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-[var(--line)]/60 pt-3 text-sm">
      <p className="min-w-0">{card.resultSummary || '실행했어요. 해당 화면에 바로 보여요.'}</p>
      {href && card.target ? (
        <Link className={ROW_ACTION_BUTTON_CLASS_NAME} href={href}>
          {card.target.object} 보기
          <Icon className={ROW_ACTION_ICON_CLASS_NAME} name="chevron-right" />
        </Link>
      ) : null}
    </div>
  );
}

function DecisionButtons({
  card,
  phase,
  onDecide,
}: {
  card: AgentActionRequest;
  phase: ApprovalPhase;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  const isSending = phase === 'sending-approve' || phase === 'sending-reject';
  const primaryClassName = isIrreversible(card)
    ? DANGER_PRIMARY_BUTTON_CLASS_NAME
    : PRIMARY_BUTTON_CLASS_NAME;

  return (
    <div className="flex justify-end gap-2">
      <button
        className={`${SECONDARY_BUTTON_CLASS_NAME} flex-1 md:flex-none`}
        disabled={isSending}
        onClick={() => onDecide('reject')}
        type="button"
      >
        {phase === 'sending-reject' ? (
          <>
            <AgentSpinner />
            {sendingLabel('reject')}
          </>
        ) : (
          '거절'
        )}
      </button>
      <button
        className={`${primaryClassName} flex-1 md:flex-none`}
        disabled={isSending}
        onClick={() => onDecide('approve')}
        type="button"
      >
        {phase === 'sending-approve' ? (
          <>
            <AgentSpinner />
            {sendingLabel('approve')}
          </>
        ) : (
          approveButtonLabel(card)
        )}
      </button>
    </div>
  );
}

function StatusLine({ card, phase }: { card: AgentActionRequest; phase: ApprovalPhase }) {
  const badge = APPROVAL_BADGES[phase];
  const verb = DECIDED_VERB[phase];
  const decidedAt = card.completedAt ? formatTime(card.completedAt) : '';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge label={badge.label} tone={badge.tone} />
      {showsDecisionButtons(phase) && isIrreversible(card) ? (
        <span className={REASON_TAG_CLASS_NAME}>되돌릴 수 없음</span>
      ) : null}
      {verb && decidedAt ? (
        <span className={`text-xs ${FAINT_CLASS_NAME}`}>
          {verb} · {decidedAt}
        </span>
      ) : null}
    </div>
  );
}

/** 바뀌는 것 칸 아래: 주의 상자(대기) · 실패 상자 · 결과 줄 · 한 줄 안내 */
function Outcome({
  card,
  phase,
  service,
}: {
  card: AgentActionRequest;
  phase: ApprovalPhase;
  service: AdminService;
}) {
  const note = phaseNote(phase);

  if (showsDecisionButtons(phase)) {
    return isIrreversible(card) ? (
      <div className="rounded-[14px] bg-[var(--warning-soft)] px-4 py-3 text-sm" role="note">
        <strong className="mb-0.5 block text-[13px] font-extrabold text-[var(--warning)]">
          주의
        </strong>
        승인하면 바로 실행돼요. 이 변경은 되돌릴 수 없어요.
      </div>
    ) : null;
  }

  if (phase === 'executed') {
    return <ResultLine card={card} service={service} />;
  }

  if (phase === 'failed') {
    return (
      <>
        <div className={ERROR_BOX_CLASS_NAME} role="alert">
          <strong className="font-bold">실행하지 못했어요.</strong> {card.error} 데이터는 바뀌지
          않았어요.
        </div>
        <p className="border-t border-[var(--line)]/60 pt-3 text-sm">지금 상태를 확인해 보세요.</p>
      </>
    );
  }

  if (phase === 'running') {
    return (
      <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--muted)]">
        <AgentSpinner className="size-3.5 text-[var(--brand)]" />
        {note}
      </p>
    );
  }

  return note ? <p className="text-[13px] text-[var(--muted)]">{note}</p> : null;
}

export function AgentApprovalCard({
  card,
  local,
  service,
  onDecide,
}: {
  card: AgentActionRequest;
  local: ApprovalCardLocal;
  service: AdminService;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  const phase = approvalPhase(card, local);
  const headingId = approvalHeadingId(card.id);
  const isWaiting = showsDecisionButtons(phase);

  return (
    <section
      aria-busy={phase === 'sending-approve' || phase === 'sending-reject'}
      aria-labelledby={headingId}
      className={`flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 md:px-[18px] md:pt-4 md:pb-[18px] ${
        isWaiting ? 'shadow-[inset_3px_0_0_var(--warning),var(--shadow-xs)]' : ''
      }`}
    >
      <StatusLine card={card} phase={phase} />

      <h4
        className="rounded-sm text-[17px] font-extrabold outline-none"
        id={headingId}
        tabIndex={-1}
      >
        {card.actionName || '변경 요청'}
      </h4>

      <TargetLine card={card} service={service} />

      {showsRecommendation(card) && phase !== 'expired' ? (
        <p className="text-sm leading-[22px]">{card.recommendation}</p>
      ) : null}

      <ChangeList card={card} phase={phase} />
      <Outcome card={card} phase={phase} service={service} />

      {isWaiting ? <DecisionButtons card={card} onDecide={onDecide} phase={phase} /> : null}

      {local.error ? (
        <div className={ERROR_BOX_CLASS_NAME} role="alert">
          {local.error}
        </div>
      ) : null}
    </section>
  );
}
