'use client';

import { type KeyboardEvent, type ReactNode, type RefObject, useLayoutEffect } from 'react';
import { Icon } from '@/components/icon';
import { FAINT_CLASS_NAME, FOCUS_CLASS_NAME, SECONDARY_BUTTON_CLASS_NAME } from '@/lib/ui';
import { COARSE_POINTER_QUERY, MOBILE_QUERY, useMediaQuery } from '@/lib/use-media-query';

// 입력칸 (docs/design/agent-chat.md 5절, 12-3 키보드).
// - Enter 보내기, Shift+Enter 줄바꿈. 한글 조합 중 Enter는 보내지 않는다.
// - 터치 기기(pointer: coarse)는 Enter가 줄바꿈이고 보내기는 버튼으로.
// - 실행 중: 보내기 자리에 [중지]. 적을 수는 있지만 Enter는 아무 일도 하지 않는다.
// - 승인 대기: 입력칸·보내기를 막는다.

export type ComposerMode = 'idle' | 'running' | 'awaiting';

const MAX_HEIGHT = 154;

function placeholderFor(mode: ComposerMode, idlePlaceholder: string, isMobile: boolean): string {
  if (mode === 'running') {
    return '답이 끝나면 보낼 수 있어요';
  }

  if (mode === 'awaiting') {
    return isMobile
      ? '승인·거절 뒤에 물어볼 수 있어요'
      : '위 요청을 승인하거나 거절하면 이어서 물어볼 수 있어요';
  }

  return idlePlaceholder;
}

export function AgentComposer({
  value,
  onChange,
  onSend,
  onStop,
  mode,
  isSending,
  isStopping,
  sendBlocked,
  idlePlaceholder,
  notice,
  textareaRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  mode: ComposerMode;
  /** 질문 요청을 보내는 중 */
  isSending: boolean;
  isStopping: boolean;
  /** 429 초 세기 중 */
  sendBlocked: boolean;
  idlePlaceholder: string;
  /** 입력칸 위 안내 띠 */
  notice: ReactNode;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const isCoarse = useMediaQuery(COARSE_POINTER_QUERY);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const isAwaiting = mode === 'awaiting';
  const canSend = mode === 'idle' && !isSending && !sendBlocked && value.trim() !== '';

  // 글이 늘면 6줄(154px)까지 높이를 늘린다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 글이 바뀔 때마다 높이를 다시 잰다.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;

    if (!textarea) {
      return;
    }

    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, MAX_HEIGHT)}px`;
  }, [value, textareaRef]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }

    // 한글 조합 중 Enter는 글자를 확정하는 키다. 보내면 마지막 글자가 두 번 가거나 잘린다.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    // 터치 기기는 Enter가 줄바꿈
    if (isCoarse) {
      return;
    }

    event.preventDefault();

    if (canSend) {
      onSend();
    }
  }

  return (
    <div className="border-t border-[var(--line)]/60 px-2.5 pt-2.5 pb-3 md:px-4 md:pt-3 md:pb-3.5">
      <div className="mx-auto max-w-[760px]">
        {notice}
        <div
          className={`flex items-end gap-2 rounded-2xl border border-transparent bg-[var(--background)] py-1.5 pr-1.5 pl-4 focus-within:border-[var(--brand)] focus-within:bg-[var(--surface)] ${
            isAwaiting ? 'opacity-60' : ''
          }`}
        >
          <textarea
            aria-label="질문"
            className="max-h-[154px] min-w-0 flex-1 resize-none bg-transparent py-[9px] text-[15px] leading-[22px] outline-none placeholder:text-[var(--muted)]/70 disabled:cursor-not-allowed"
            disabled={isAwaiting}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholderFor(mode, idlePlaceholder, isMobile)}
            ref={textareaRef}
            rows={1}
            value={value}
          />
          {mode === 'running' ? (
            <button
              className={SECONDARY_BUTTON_CLASS_NAME}
              disabled={isStopping}
              onClick={onStop}
              type="button"
            >
              <Icon className="size-4" name="stop" />
              중지
            </button>
          ) : (
            <button
              aria-label="보내기"
              className={`grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-[var(--brand)] text-[var(--on-accent)] shadow-(--shadow-fill) transition hover:bg-[var(--brand-hover)] hover:shadow-(--shadow-fill-hover) active:translate-y-px disabled:pointer-events-none disabled:opacity-45 disabled:shadow-none ${FOCUS_CLASS_NAME}`}
              disabled={!canSend}
              onClick={onSend}
              type="button"
            >
              <Icon className="size-[18px]" name="arrow-up" />
            </button>
          )}
        </div>
        <div className={`mt-1.5 flex justify-between gap-3 px-1 text-xs ${FAINT_CLASS_NAME}`}>
          <span className="font-semibold text-[var(--muted)]">
            {mode === 'running' ? '중지해도 이미 실행된 변경은 되돌아가지 않아요.' : ''}
          </span>
          <span className="hidden shrink-0 md:inline">
            <span className="font-semibold text-[var(--muted)]">Enter</span> 보내기 ·{' '}
            <span className="font-semibold text-[var(--muted)]">Shift+Enter</span> 줄바꿈
          </span>
        </div>
      </div>
    </div>
  );
}
