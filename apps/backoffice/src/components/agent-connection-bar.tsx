import { AgentSpinner } from '@/components/agent-spinner';
import { Icon } from '@/components/icon';
import { SMALL_BUTTON_CLASS_NAME } from '@/lib/ui';
import type { AgentConnection } from '@/lib/use-agent-stream';

// 연결 띠 (docs/design/agent-chat.md 6절). 대화 카드 머리 바로 아래, 끊겼을 때만 보인다.

const BAR_CLASS_NAME =
  'mx-4 mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold';

export function AgentConnectionBar({
  connection,
  onRetry,
}: {
  connection: AgentConnection;
  onRetry: () => void;
}) {
  if (connection.kind === 'reconnecting') {
    return (
      <output className={`${BAR_CLASS_NAME} bg-[var(--warning-soft)] text-[var(--warning)]`}>
        <AgentSpinner />
        연결이 끊겨 다시 연결하는 중이에요…
      </output>
    );
  }

  if (connection.kind === 'reconnected') {
    return (
      <output className={`${BAR_CLASS_NAME} bg-[var(--success-soft)] text-[var(--success)]`}>
        <Icon className="size-4" name="check" />
        다시 연결됐어요.
      </output>
    );
  }

  if (connection.kind === 'failed') {
    return (
      <div
        className={`${BAR_CLASS_NAME} justify-between bg-[var(--error-soft)] text-[var(--error)]`}
        role="alert"
      >
        <span>
          {connection.reason === 'replaced'
            ? '다른 창에서 이 대화를 열어 여기 연결을 닫았어요.'
            : '연결하지 못했어요. 인터넷 연결을 확인해 주세요.'}
        </span>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
          다시 연결
        </button>
      </div>
    );
  }

  return null;
}
