'use client';

import { AgentMarkdown } from '@/components/agent-markdown';
import type { AgentClarification as Clarification } from '@/lib/agent-types';
import { chipClassName, FAINT_CLASS_NAME } from '@/lib/ui';

// 되묻기 (docs/design/agent-chat.md 3절 clarification). 보기를 누르면 그 글을 다음 질문으로 보낸다(ADR-0021 6-2).
// 답한 뒤에는 보기를 모두 막고, 고른 보기만 눌림으로 둔다. 입력칸으로 직접 답했으면 눌림 없이 막는다.

export function AgentClarification({
  clarification,
  answer,
  disabled,
  onChoose,
}: {
  clarification: Clarification;
  /** 이 되묻기 다음 질문(답했으면). 없으면 null */
  answer: string | null;
  /** 실행 중·승인 대기처럼 지금 보낼 수 없을 때 */
  disabled: boolean;
  onChoose: (option: string) => void;
}) {
  const isAnswered = answer !== null;

  return (
    <div className="flex flex-col gap-2.5">
      {clarification.question ? <AgentMarkdown markdown={clarification.question} /> : null}
      {clarification.options.length > 0 ? (
        <fieldset aria-label={clarification.question || '되묻기 보기'} className="m-0 border-0 p-0">
          <div className="flex flex-wrap gap-2">
            {clarification.options.map((option) => {
              const isPressed = isAnswered && option === answer;
              const isDisabled = isAnswered || disabled;

              return (
                <button
                  aria-pressed={isPressed}
                  className={`${chipClassName(isPressed, 'card')} ${
                    isDisabled && !isPressed
                      ? 'cursor-default opacity-60 hover:bg-[var(--background)] hover:text-[var(--muted)]'
                      : ''
                  } ${isDisabled ? 'pointer-events-none' : ''}`}
                  disabled={isDisabled}
                  key={option}
                  onClick={() => onChoose(option)}
                  type="button"
                >
                  {option}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {!isAnswered ? (
        <p className={`text-xs ${FAINT_CLASS_NAME}`}>다른 답은 아래 입력칸에 적어 주세요.</p>
      ) : null}
    </div>
  );
}
