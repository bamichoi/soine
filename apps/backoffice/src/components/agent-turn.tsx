'use client';

import { AgentApprovalCard, type ApprovalCardLocal } from '@/components/agent-approval-card';
import { AgentClarification } from '@/components/agent-clarification';
import { AgentMarkdown } from '@/components/agent-markdown';
import { AgentQueryResult } from '@/components/agent-query-result';
import { AgentSpinner } from '@/components/agent-spinner';
import { Icon } from '@/components/icon';
import type { AdminService } from '@/lib/admin-auth-api';
import type { AgentTurn as Turn, TurnItem } from '@/lib/agent-turns';
import type { AgentActionRequest } from '@/lib/agent-types';
import {
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  ICON_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 한 차례 = 내 질문 말풍선 + 단델리온 묶음 (docs/design/agent-chat.md 3절).
// 묶음 안 항목은 들어온 순서대로 쌓고, 진행 문구(status)는 한 줄만 늘 맨 끝에 둔다.

export type AgentTurnProps = {
  turn: Turn;
  service: AdminService;
  /** 마지막 차례인가. 앞 차례에 남은 대기 카드는 '처리 안 됨'으로 본다 */
  isLast: boolean;
  /** 다음 차례 질문(되묻기에 답했는지 판단) */
  nextQuestion: string | null;
  /** 지금 질문을 보낼 수 있는가(되묻기 보기) */
  canAsk: boolean;
  locals: Record<string, ApprovalCardLocal>;
  onChoose: (option: string) => void;
  onDecide: (card: AgentActionRequest, decision: 'approve' | 'reject') => void;
  onRetry: (turn: Turn) => void;
  onCopied: () => void;
};

function cardLocal(
  card: AgentActionRequest,
  locals: Record<string, ApprovalCardLocal>,
  isLast: boolean,
): ApprovalCardLocal {
  const local = locals[card.id] ?? {};
  return isLast ? local : { ...local, expired: true };
}

function CopyAnswerButton({ markdown, onCopied }: { markdown: string; onCopied: () => void }) {
  return (
    <button
      aria-label="답 복사"
      className={`${ICON_BUTTON_CLASS_NAME} ${FAINT_CLASS_NAME} -ml-1.5`}
      onClick={() => {
        navigator.clipboard.writeText(markdown).then(onCopied, () => undefined);
      }}
      type="button"
    >
      <Icon className="size-4" name="copy" />
    </button>
  );
}

function TurnItemView({ item, props }: { item: TurnItem; props: AgentTurnProps }) {
  const { turn, service, isLast, nextQuestion, canAsk, locals } = props;

  switch (item.kind) {
    case 'query':
      return <AgentQueryResult query={item.query} />;
    case 'action':
      return (
        <AgentApprovalCard
          card={item.card}
          local={cardLocal(item.card, locals, isLast)}
          onDecide={(decision) => props.onDecide(item.card, decision)}
          service={service}
        />
      );
    case 'clarification':
      return (
        <AgentClarification
          answer={nextQuestion}
          clarification={item.clarification}
          disabled={!canAsk}
          onChoose={props.onChoose}
        />
      );
    case 'answer':
      return (
        <div className="flex flex-col items-start gap-1">
          <AgentMarkdown markdown={item.markdown} />
          {turn.running ? null : (
            <CopyAnswerButton markdown={item.markdown} onCopied={props.onCopied} />
          )}
        </div>
      );
    case 'result':
    case 'note':
      return <p className="text-[13px] text-[var(--muted)]">{item.text}</p>;
    case 'error':
      return (
        <div
          className={`${ERROR_BOX_CLASS_NAME} flex items-center justify-between gap-3`}
          role="alert"
        >
          <span>{item.message}</span>
          {turn.question && isLast ? (
            <button
              className={SMALL_BUTTON_CLASS_NAME}
              disabled={!canAsk}
              onClick={() => props.onRetry(turn)}
              type="button"
            >
              다시 시도
            </button>
          ) : null}
        </div>
      );
    default:
      return null;
  }
}

export function AgentTurnView(props: AgentTurnProps) {
  const { turn } = props;
  const hasAgentPart = turn.items.length > 0 || turn.running;

  return (
    <>
      {turn.question !== null ? (
        <p className="max-w-[86%] self-end rounded-[18px] rounded-br-md bg-[var(--background)] px-3.5 py-2.5 text-[15px] leading-6 break-words whitespace-pre-wrap md:max-w-[78%]">
          {turn.question}
        </p>
      ) : null}
      {hasAgentPart ? (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            <span className="grid size-7 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-strong)]">
              <Icon className="size-4" name="bot" />
            </span>
            단델리온
          </p>
          {turn.items.map((item) => (
            <TurnItemView item={item} key={item.key} props={props} />
          ))}
          {turn.running ? (
            <p className="flex items-center gap-2 text-[13px] font-semibold text-[var(--muted)]">
              <AgentSpinner className="size-3.5 text-[var(--brand)]" />
              {turn.progress || '답을 준비하는 중…'}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
