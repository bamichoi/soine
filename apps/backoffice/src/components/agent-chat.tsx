'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ApprovalCardLocal } from '@/components/agent-approval-card';
import { AgentComposer, type ComposerMode } from '@/components/agent-composer';
import { AgentConnectionBar } from '@/components/agent-connection-bar';
import {
  AgentConversationNav,
  AgentConversationSheet,
  type ConversationListState,
} from '@/components/agent-conversation-list';
import { AgentTurnView } from '@/components/agent-turn';
import { Icon } from '@/components/icon';
import { PageHead } from '@/components/page-parts';
import type { AdminService } from '@/lib/admin-auth-api';
import {
  addAgentMessage,
  cancelAgentRun,
  createAgentConversation,
  decideAgentActionRequest,
  getAgentConversation,
  getAgentMe,
  listAgentConversations,
  newIdempotencyKey,
  parseAgentId,
} from '@/lib/agent-api';
import { approvalHeadingId, isAwaitingDecision, isIrreversible } from '@/lib/agent-approval';
import {
  AGENT_BUSY_TEXT,
  AGENT_DECISION_FAILED_TEXT,
  AGENT_FORBIDDEN_TEXT,
  AGENT_INVALID_TEXT,
  AGENT_NOT_FOUND_TEXT,
  AGENT_QUOTA_TEXT,
  AGENT_TURN_ERROR_TEXT,
  AGENT_UNAVAILABLE_TEXT,
  AGENT_UNAVAILABLE_TITLE,
  AgentApiError,
  type AgentErrorPlace,
  describeAgentError,
  rateLimitText,
} from '@/lib/agent-errors';
import { answerAnnouncement, formatStartedAt } from '@/lib/agent-format';
import {
  type AgentTurn,
  applyStreamEvent,
  newTurn,
  pendingCardIds,
  replaceCard,
  stopTurn,
  turnsFromDetail,
  withTurnError,
} from '@/lib/agent-turns';
import type {
  AgentActionRequest,
  AgentConversationDetail,
  AgentConversationSummary,
  AgentDecisionResponse,
  AgentStreamEvent,
} from '@/lib/agent-types';
import { useCurrentAdmin } from '@/lib/current-admin';
import {
  chipClassName,
  FAINT_CLASS_NAME,
  FOCUS_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';
import { useAgentStream } from '@/lib/use-agent-stream';
import { COARSE_POINTER_QUERY, useMediaQuery } from '@/lib/use-media-query';

// 에이전트 대화 화면 (docs/design/agent-chat.md, ADR-0021). 주소 `?c={대화 id}`로 대화를 연다(없으면 새 대화).
// 왼쪽 대화 목록(모바일은 아래 시트), 오른쪽 지금 대화(기록·입력칸). 페이지는 스크롤되지 않고 기록만 스크롤된다.
// 승인·거절·중지는 사람이 확정해야 함(ADR-0021 5). 서비스 권한은 백엔드가 강제한다.

/** 빈 화면 안내·예시·자리 글자. 예시 문구는 기획팀이 확정한다(디자인 명세 17-11). */
const SERVICE_TEXT: Record<
  AdminService,
  { placeholder: string; intro: string; examples: string[] }
> = {
  choidolsang: {
    examples: [
      '이번 주 토요일 예약 보여 줘',
      '어제 들어온 문의 정리해 줘',
      '잔금이 남은 12월 예약 목록',
    ],
    intro: '예약·문의·돌상 컨셉을 찾아보고, 필요하면 바꿀 일을 제안해요.',
    placeholder: '예약·문의·컨셉에 대해 물어보세요',
  },
  goodplace: {
    examples: [
      '이번 주 미팅 일정 보여 줘',
      '계약 진행 중인 매물 정리해 줘',
      '이번 달 수입 요약해 줘',
    ],
    intro: '매물·미팅·계약을 찾아보고, 필요하면 바꿀 일을 제안해요.',
    placeholder: '매물·미팅·계약에 대해 물어보세요',
  },
};

type ChatView = 'new' | 'loading' | 'error' | 'not-found' | 'ready';

type ConversationInfo = { id: string; title: string; createdAt: string | null };

type ComposerNotice =
  | { kind: 'rate'; seconds: number | null; quota: boolean }
  | { kind: 'busy' }
  | { kind: 'invalid' }
  | { kind: 'stop-failed' };

/** 화면 읽기 알림 칸(polite). 같은 문구 반복은 건너뛰고 status는 2초 간격 */
function useAnnouncer() {
  const [text, setText] = useState('');
  const lastStatusRef = useRef({ at: 0, text: '' });

  const announce = useCallback((next: string) => {
    // 같은 글이면 읽히지 않으므로 끝에 보이지 않는 공백을 바꿔 붙인다.
    setText((previous) => (previous === next ? `${next} ` : next));
  }, []);

  const announceStatus = useCallback(
    (next: string) => {
      const now = Date.now();

      if (!next || next === lastStatusRef.current.text || now - lastStatusRef.current.at < 2000) {
        return;
      }

      lastStatusRef.current = { at: now, text: next };
      announce(next);
    },
    [announce],
  );

  return { announce, announceStatus, text };
}

/**
 * 입력칸 단계. 마지막 차례에 승인 대기 카드가 있으면 잠그고(시안 (a): 실행 중이어도 잠금이 먼저),
 * 실행 중이면 [중지], 아니면 보낼 수 있다.
 */
function composerModeOf(
  turns: AgentTurn[],
  locals: Record<string, ApprovalCardLocal>,
): ComposerMode {
  const lastTurn = turns.at(-1);

  if (!lastTurn) {
    return 'idle';
  }

  const isAwaiting = lastTurn.items.some(
    (item) => item.kind === 'action' && isAwaitingDecision(item.card, locals[item.card.id]),
  );

  if (isAwaiting) {
    return 'awaiting';
  }

  return lastTurn.running ? 'running' : 'idle';
}

/** 대화를 열지 못했을 때 */
function viewForLoadError(place: AgentErrorPlace): ChatView {
  return place === 'not-found' || place === 'invalid' ? 'not-found' : 'error';
}

/** 429 Retry-After 초를 세는 중인가 */
function isRateBlockedBy(notice: ComposerNotice | null): boolean {
  return notice?.kind === 'rate' && notice.seconds !== null && notice.seconds > 0;
}

function errorOf(error: unknown): AgentApiError {
  return error instanceof AgentApiError ? error : new AgentApiError(0, null);
}

function cardAnnouncement(card: AgentActionRequest): string {
  const parts = [`승인이 필요해요. ${card.actionName}`];

  if (card.target) {
    parts.push(`${card.target.object} ${card.target.key}`.trim());
  }

  for (const change of card.changes.slice(0, 2)) {
    parts.push(`${change.field} ${String(change.after ?? '')}`);
  }

  if (isIrreversible(card)) {
    parts.push('되돌릴 수 없어요.');
  }

  return parts.join(', ');
}

function NoticeBand({ notice }: { notice: ComposerNotice | null }) {
  if (!notice) {
    return null;
  }

  const base = 'mb-2 rounded-[10px] px-3 py-2 text-[13px] font-semibold';

  if (notice.kind === 'rate') {
    return (
      <output className={`block ${base} bg-[var(--warning-soft)] text-[var(--warning)]`}>
        {notice.quota ? AGENT_QUOTA_TEXT : rateLimitText(notice.seconds)}
      </output>
    );
  }

  if (notice.kind === 'busy') {
    return (
      <output className={`block ${base} bg-[var(--brand-soft)] text-[var(--brand-strong)]`}>
        {AGENT_BUSY_TEXT}
      </output>
    );
  }

  return (
    <output className={`block ${base} bg-[var(--error-soft)] text-[var(--error)]`}>
      {notice.kind === 'invalid' ? AGENT_INVALID_TEXT : '중지하지 못했어요. 다시 눌러 주세요.'}
    </output>
  );
}

function UnavailableState() {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-2.5 px-6 text-center"
      role="alert"
    >
      <span className="grid size-11 place-items-center rounded-full bg-[var(--background)] text-[var(--muted)]">
        <Icon className="size-[22px]" name="bot" />
      </span>
      <h3 className="text-[17px] font-extrabold outline-none" ref={headingRef} tabIndex={-1}>
        {AGENT_UNAVAILABLE_TITLE}
      </h3>
      <p className="text-sm text-[var(--muted)]">{AGENT_UNAVAILABLE_TEXT}</p>
    </div>
  );
}

function EmptyState({
  service,
  onExample,
}: {
  service: AdminService;
  onExample: (text: string) => void;
}) {
  const text = SERVICE_TEXT[service];

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-2.5 px-6 py-10 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-strong)]">
        <Icon className="size-[22px]" name="bot" />
      </span>
      <h3 className="text-[19px] font-extrabold">무엇을 도와드릴까요?</h3>
      <p className="text-sm leading-6 text-[var(--muted)]">
        {text.intro}
        <br />
        바꾸는 일은 승인해야 실행돼요.
      </p>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {text.examples.map((example) => (
          <button
            className={chipClassName(false, 'card')}
            key={example}
            onClick={() => onExample(example)}
            type="button"
          >
            {example}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AgentChat() {
  const { service } = useCurrentAdmin();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawConversationParam = searchParams.get('c');
  const conversationId = parseAgentId(rawConversationParam);
  const loginPath = `/login?service=${service}`;
  const isCoarse = useMediaQuery(COARSE_POINTER_QUERY);

  const [isAvailable, setIsAvailable] = useState(true);
  const [view, setView] = useState<ChatView>(conversationId ? 'loading' : 'new');
  const [conversation, setConversation] = useState<ConversationInfo | null>(null);
  const [turns, setTurns] = useState<AgentTurn[]>([]);
  const [locals, setLocals] = useState<Record<string, ApprovalCardLocal>>({});
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<ComposerNotice | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [hasNewContent, setHasNewContent] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [list, setList] = useState<ConversationListState>({
    isLoadingMore: false,
    items: [],
    nextCursor: null,
    status: 'loading',
  });

  const { announce, announceStatus, text: liveText } = useAnnouncer();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const sheetButtonRef = useRef<HTMLButtonElement>(null);
  const atBottomRef = useRef(true);
  /** 새 대화를 만들고 주소를 바꿀 때, 그 주소 변화로 다시 읽지 않게 한다 */
  const skipLoadRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const conversationRef = useRef<ConversationInfo | null>(null);
  const turnsRef = useRef<AgentTurn[]>([]);
  const isCoarseRef = useRef(isCoarse);
  /** 카드별 승인·거절 멱등 키. 같은 카드·같은 결정의 재시도엔 같은 키(ADR-0021 5) */
  const decisionKeysRef = useRef(
    new Map<string, { decision: 'approve' | 'reject'; key: string }>(),
  );

  useEffect(() => {
    conversationRef.current = conversation;
    turnsRef.current = turns;
    isCoarseRef.current = isCoarse;
  });

  const focusComposer = useCallback(() => {
    // 터치 기기는 키보드가 뜨므로 옮기지 않는다(명세 12-2).
    if (!isCoarseRef.current) {
      window.requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    }
  }, []);

  const goLogin = useCallback(() => router.replace(loginPath), [router, loginPath]);

  /** 로그인 만료·사용 불가는 여기서 처리하고 null. 그 밖에는 오류 자리를 돌려준다. */
  const handleCommonError = useCallback(
    (error: unknown): AgentErrorPlace | null => {
      const apiError = errorOf(error);
      const { place } = describeAgentError(apiError.status, apiError.code);

      if (place === 'session') {
        goLogin();
        return null;
      }

      if (place === 'unavailable') {
        setIsAvailable(false);
        return null;
      }

      return place;
    },
    [goLogin],
  );

  // ─────────────────────────────── 대화 목록 ───────────────────────────────

  const loadList = useCallback(
    async (cursor: string | null) => {
      setList((current) =>
        cursor ? { ...current, isLoadingMore: true } : { ...current, status: 'loading' },
      );

      try {
        const result = await listAgentConversations(service, cursor);
        setList((current) => ({
          isLoadingMore: false,
          items: cursor
            ? [
                ...current.items,
                ...result.items.filter(
                  (item) => !current.items.some((existing) => existing.id === item.id),
                ),
              ]
            : result.items,
          nextCursor: result.nextCursor,
          status: 'ready',
        }));
      } catch (error) {
        // 사용 불가·로그인 만료는 화면 전체가 따로 알리므로 목록 칸에 오류를 겹쳐 띄우지 않는다.
        const place = handleCommonError(error);
        setList((current) => {
          if (cursor) {
            return { ...current, isLoadingMore: false };
          }

          return place === null
            ? { ...current, items: [], nextCursor: null, status: 'ready' }
            : { ...current, status: 'error' };
        });
      }
    },
    [service, handleCommonError],
  );

  /** 목록 줄 하나를 고치거나 맨 위에 올린다 */
  const touchListItem = useCallback(
    (id: string, patch: Partial<AgentConversationSummary>, moveToTop = false) => {
      setList((current) => {
        const existing = current.items.find((item) => item.id === id);
        const next: AgentConversationSummary = {
          createdAt: null,
          id,
          lastRunStatus: null,
          title: '',
          updatedAt: null,
          ...existing,
          ...patch,
        };
        const rest = current.items.filter((item) => item.id !== id);

        if (!existing || moveToTop) {
          return { ...current, items: [next, ...rest] };
        }

        return { ...current, items: current.items.map((item) => (item.id === id ? next : item)) };
      });
    },
    [],
  );

  useEffect(() => {
    void loadList(null);
  }, [loadList]);

  // 연결 확인. 키가 없거나 거절되면 "지금은 에이전트를 쓸 수 없어요".
  useEffect(() => {
    getAgentMe(service).catch(handleCommonError);
  }, [service, handleCommonError]);

  // ─────────────────────────────── 스트림 ───────────────────────────────

  const updateRunTurn = useCallback((runId: string, update: (turn: AgentTurn) => AgentTurn) => {
    setTurns((current) => current.map((turn) => (turn.runId === runId ? update(turn) : turn)));
  }, []);

  const refreshRef = useRef<() => void>(() => undefined);

  const handleStreamEvent = useCallback(
    (runId: string, event: AgentStreamEvent) => {
      updateRunTurn(runId, (turn) => applyStreamEvent(turn, event));

      switch (event.type) {
        case 'status':
          announceStatus(event.data.progress);
          break;
        case 'query':
          announce(
            `${event.data.purpose || '조회'} ${event.data.rowCount ?? event.data.rows?.length ?? 0}건`,
          );
          break;
        case 'clarification':
          announce(`${event.data.question} 보기 ${event.data.options.length}개`);
          break;
        case 'action_request':
          if (event.data.status === 'pending' && event.data.source === 'recommendation') {
            announce(cardAnnouncement(event.data));
            // 입력칸이 잠기므로, 포커스가 입력칸에 있었으면 카드 동작 이름으로 옮긴다(명세 12-2).
            if (document.activeElement === textareaRef.current) {
              const id = approvalHeadingId(event.data.id);
              window.requestAnimationFrame(() => document.getElementById(id)?.focus());
            }
          }
          break;
        case 'answer':
          announce(answerAnnouncement(event.data.answer));
          break;
        case 'done': {
          setNotice((current) => (current?.kind === 'busy' ? null : current));
          const id = conversationRef.current?.id;

          if (id) {
            touchListItem(id, { lastRunStatus: event.data.status });
          }

          focusComposer();
          break;
        }
        default:
          break;
      }
    },
    [announce, announceStatus, focusComposer, touchListItem, updateRunTurn],
  );

  const stream = useAgentStream(service, {
    onEvent: handleStreamEvent,
    onGiveUp: (runId) =>
      updateRunTurn(runId, (turn) =>
        turn.running ? withTurnError(turn, AGENT_TURN_ERROR_TEXT) : turn,
      ),
    onReloadDetail: () => refreshRef.current(),
    onSessionExpired: goLogin,
    onTurnError: (runId) =>
      updateRunTurn(runId, (turn) => withTurnError(turn, AGENT_TURN_ERROR_TEXT)),
    onUnavailable: () => setIsAvailable(false),
  });
  const { connect, disconnect } = stream;
  const activeRunIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeRunIdRef.current = stream.activeRunId;
  });

  // ─────────────────────────────── 대화 읽기 ───────────────────────────────

  /** 읽은 대화 상세를 화면에 그린다. 진행 중이면 그 실행에 붙는다. */
  const showConversation = useCallback(
    (id: string, detail: AgentConversationDetail, mode: 'open' | 'refresh') => {
      const summary = detail.conversation;
      const { turns: built, runningRunId } = turnsFromDetail(
        detail.messages,
        summary?.lastRunStatus ?? null,
      );
      atBottomRef.current = atBottomRef.current || mode === 'open';
      setTurns(built);
      setConversation({ createdAt: summary?.createdAt ?? null, id, title: summary?.title ?? '' });
      setView('ready');

      if (summary) {
        touchListItem(id, summary);
      }

      // 떠났다 돌아와도 그때까지의 기록을 다시 읽고 이어 받는다.
      if (runningRunId && activeRunIdRef.current !== runningRunId) {
        connect(runningRunId);
      }

      if (mode === 'open') {
        focusComposer();
      }
    },
    [connect, focusComposer, touchListItem],
  );

  const loadConversation = useCallback(
    async (id: string, mode: 'open' | 'refresh') => {
      loadSeqRef.current += 1;
      const seq = loadSeqRef.current;
      setView((current) => (mode === 'open' ? 'loading' : current));

      try {
        const detail = await getAgentConversation(service, id);

        if (seq === loadSeqRef.current) {
          showConversation(id, detail, mode);
        }
      } catch (error) {
        const place = seq === loadSeqRef.current ? handleCommonError(error) : null;

        if (place && mode === 'open') {
          setView(viewForLoadError(place));
        }
      }
    },
    [service, showConversation, handleCommonError],
  );

  const refreshConversation = useCallback(() => {
    const id = conversationRef.current?.id;

    if (id) {
      void loadConversation(id, 'refresh');
    }
  }, [loadConversation]);

  useEffect(() => {
    refreshRef.current = refreshConversation;
  });

  // 주소의 대화가 바뀌면 그 대화를 연다(입력 중인 글은 비운다, 명세 9절).
  useEffect(() => {
    if (conversationId && conversationId === skipLoadRef.current) {
      skipLoadRef.current = null;
      return;
    }

    loadSeqRef.current += 1;
    disconnect();
    setTurns([]);
    setLocals({});
    setDraft('');
    setNotice(null);
    setHasNewContent(false);
    decisionKeysRef.current.clear();

    if (rawConversationParam && !conversationId) {
      setConversation(null);
      setView('not-found');
      return;
    }

    if (!conversationId) {
      setConversation(null);
      setView('new');
      focusComposer();
      return;
    }

    void loadConversation(conversationId, 'open');
  }, [conversationId, rawConversationParam, disconnect, focusComposer, loadConversation]);

  // ─────────────────────────────── 보내기 ───────────────────────────────

  const mode = composerModeOf(turns, locals);
  const isRateBlocked = isRateBlockedBy(notice);
  const canAsk = mode === 'idle' && !isSending && !isRateBlocked && view !== 'loading';

  // 429 Retry-After 초 세기. 끝나면 띠가 사라진다.
  const rateSeconds = notice?.kind === 'rate' ? notice.seconds : null;

  useEffect(() => {
    if (rateSeconds === null || rateSeconds <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setNotice((current) => {
        if (current?.kind !== 'rate' || current.seconds === null) {
          return current;
        }

        return current.seconds <= 1 ? null : { ...current, seconds: current.seconds - 1 };
      });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [rateSeconds]);

  const startTurn = useCallback(
    (key: string, question: string, runId: string | null) => {
      atBottomRef.current = true;
      setTurns((current) => [...current, { ...newTurn(key, question, runId), running: !!runId }]);
      setView('ready');

      if (runId) {
        connect(runId);
      }
    },
    [connect],
  );

  const handleSendError = useCallback(
    (error: unknown, message: string, key: string) => {
      const apiError = errorOf(error);
      const { place, message: text } = describeAgentError(apiError.status, apiError.code);

      switch (place) {
        case 'session':
          goLogin();
          break;
        case 'unavailable':
          setIsAvailable(false);
          break;
        case 'rate':
          setNotice({
            kind: 'rate',
            quota: apiError.code === 'agent_quota_exceeded',
            seconds: apiError.code === 'agent_quota_exceeded' ? null : apiError.retryAfter,
          });
          break;
        case 'busy':
        case 'conflict':
          setNotice({ kind: 'busy' });
          break;
        case 'invalid':
          setNotice({ kind: 'invalid' });
          break;
        case 'not-found':
          setView('not-found');
          break;
        default:
          // 그 차례 끝 오류. 말풍선을 만들고 "다시 시도"로 같은 질문을 다시 보낸다.
          atBottomRef.current = true;
          setTurns((current) => [
            ...current,
            withTurnError(newTurn(`e:${key}`, message, null), text),
          ]);
          setView('ready');
          setDraft('');
      }
    },
    [goLogin],
  );

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();

      if (!message || !canAsk) {
        return;
      }

      setNotice((current) => (current?.kind === 'rate' ? current : null));
      setIsSending(true);
      // 클릭마다 새 멱등 키(ADR-0021 9-1)
      const key = newIdempotencyKey();
      const now = new Date().toISOString();

      try {
        const current = conversationRef.current;

        if (current) {
          const result = await addAgentMessage(service, current.id, message, key);
          touchListItem(current.id, { lastRunStatus: 'running', updatedAt: now }, true);
          startTurn(result.message.id ?? key, message, result.run.id);
        } else {
          const result = await createAgentConversation(service, message, key);
          const id = result.conversation.id;

          if (!id) {
            throw new AgentApiError(502, 'agent_upstream_error');
          }

          const info = {
            createdAt: result.conversation.createdAt ?? now,
            id,
            title: result.conversation.title || message.slice(0, 100),
          };
          conversationRef.current = info;
          setConversation(info);
          // 서버가 만든 대화 id로 주소를 바꾼다. 이 주소 변화로 다시 읽지 않는다.
          skipLoadRef.current = id;
          router.replace(`${pathname}?c=${encodeURIComponent(id)}`);
          touchListItem(
            id,
            {
              createdAt: info.createdAt,
              lastRunStatus: 'running',
              title: info.title,
              updatedAt: now,
            },
            true,
          );
          startTurn(result.message.id ?? key, message, result.run.id);
        }

        setDraft('');
      } catch (error) {
        handleSendError(error, message, key);
      } finally {
        setIsSending(false);
      }
    },
    [canAsk, service, pathname, router, startTurn, touchListItem, handleSendError],
  );

  const retryTurn = useCallback(
    (turn: AgentTurn) => {
      if (!turn.question) {
        return;
      }

      // 보내지 못한 질문(실행 없음)은 그 말풍선을 지우고 다시 보낸다.
      if (!turn.runId) {
        setTurns((current) => current.filter((item) => item.key !== turn.key));
      }

      void send(turn.question);
    },
    [send],
  );

  // ─────────────────────────────── 중지 ───────────────────────────────

  const stop = useCallback(async () => {
    const runId = stream.activeRunId ?? turnsRef.current.at(-1)?.runId ?? null;

    if (!runId || isStopping) {
      return;
    }

    setIsStopping(true);

    try {
      await cancelAgentRun(service, runId);
    } catch (error) {
      setIsStopping(false);

      if (handleCommonError(error)) {
        setNotice({ kind: 'stop-failed' });
      }

      return;
    }

    disconnect();
    const target = turnsRef.current.find((turn) => turn.runId === runId);
    const pending = target ? pendingCardIds(target) : [];
    setTurns((current) => current.map((turn) => (turn.runId === runId ? stopTurn(turn) : turn)));
    // 대기 중이던 승인 카드는 '처리 안 됨'으로 닫는다(팀장 확인 4번).
    setLocals((current) => {
      const next = { ...current };

      for (const id of pending) {
        next[id] = { ...next[id], expired: true, sending: null };
      }

      return next;
    });

    const id = conversationRef.current?.id;

    if (id) {
      touchListItem(id, { lastRunStatus: 'failed' });
    }

    setNotice(null);
    setIsStopping(false);
    announce('중지했어요.');
    focusComposer();
  }, [
    stream.activeRunId,
    isStopping,
    service,
    disconnect,
    handleCommonError,
    touchListItem,
    announce,
    focusComposer,
  ]);

  // ─────────────────────────────── 승인·거절 (사람이 확정해야 함) ───────────────────────────────

  const applyDecision = useCallback(
    (card: AgentActionRequest, decision: 'approve' | 'reject', result: AgentDecisionResponse) => {
      const completedAt = new Date().toISOString();
      setTurns((current) =>
        replaceCard(current, card.id, (existing) => ({
          ...existing,
          changes: result.changes.length > 0 ? result.changes : existing.changes,
          completedAt: existing.completedAt ?? completedAt,
          error: result.error ?? null,
          irreversible: result.irreversible || existing.irreversible,
          resultSummary: result.summary ?? existing.resultSummary,
          status: result.status ?? (decision === 'approve' ? 'completed' : 'rejected'),
          target: result.target ?? existing.target,
        })),
      );

      if (decision === 'reject') {
        announce('거절했어요');
      } else if (result.error) {
        announce(`실패했어요. ${result.error}`);
      } else {
        announce(`실행됐어요. ${card.actionName}`);
      }
    },
    [announce],
  );

  const handleDecisionError = useCallback(
    (cardId: string, error: unknown) => {
      const status = errorOf(error).status;
      const place = handleCommonError(error);

      if (!place) {
        return;
      }

      // 확정 응답(409·404·400·403)은 키를 버린다. 네트워크·5xx·429는 같은 키로 다시 누를 수 있다.
      if ([400, 403, 404, 409, 422].includes(status)) {
        decisionKeysRef.current.delete(cardId);
      }

      if (place === 'conflict') {
        // 이미 처리됨(다른 탭·다른 직원). 버튼을 막은 채 상태를 다시 읽어 그 결과로 그린다.
        refreshConversation();
        window.setTimeout(
          () => setLocals((current) => ({ ...current, [cardId]: { sending: null } })),
          1500,
        );
        return;
      }

      const text = status === 403 ? AGENT_FORBIDDEN_TEXT : AGENT_DECISION_FAILED_TEXT;
      setLocals((current) => ({ ...current, [cardId]: { error: text, sending: null } }));
    },
    [handleCommonError, refreshConversation],
  );

  const decide = useCallback(
    async (card: AgentActionRequest, decision: 'approve' | 'reject') => {
      if (locals[card.id]?.sending) {
        return;
      }

      // 같은 카드·같은 결정의 재시도는 같은 키, 결정을 바꾸면 새 키(ADR-0021 5).
      const saved = decisionKeysRef.current.get(card.id);
      const entry =
        saved && saved.decision === decision ? saved : { decision, key: newIdempotencyKey() };
      decisionKeysRef.current.set(card.id, entry);
      setLocals((current) => ({ ...current, [card.id]: { error: null, sending: decision } }));
      // 막힌 버튼에서 포커스가 사라지지 않게 카드 동작 이름으로 옮겨 둔다.
      document.getElementById(approvalHeadingId(card.id))?.focus();

      try {
        const result = await decideAgentActionRequest(service, card.id, decision, entry.key);
        decisionKeysRef.current.delete(card.id);
        applyDecision(card, decision, result);
        setLocals((current) => ({ ...current, [card.id]: { error: null, sending: null } }));

        // 승인·거절 뒤 단델리온이 이어서 진행할 수 있다. 붙어 있지 않으면 대화를 다시 읽어 붙는다.
        if (!activeRunIdRef.current) {
          refreshConversation();
        }
      } catch (error) {
        handleDecisionError(card.id, error);
      }
    },
    [locals, service, applyDecision, refreshConversation, handleDecisionError],
  );

  // ─────────────────────────────── 스크롤 ───────────────────────────────

  // 맨 아래에 있을 때만 새 내용을 따라 내려간다. 위로 올려 읽는 중이면 "새 내용" 버튼을 띄운다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 기록이 바뀔 때마다 위치를 맞춘다.
  useLayoutEffect(() => {
    const log = logRef.current;

    if (!log) {
      return;
    }

    if (atBottomRef.current) {
      log.scrollTop = log.scrollHeight;
    } else {
      setHasNewContent(true);
    }
  }, [turns]);

  function handleLogScroll() {
    const log = logRef.current;

    if (!log) {
      return;
    }

    atBottomRef.current = log.scrollHeight - log.scrollTop - log.clientHeight < 48;

    if (atBottomRef.current) {
      setHasNewContent(false);
    }
  }

  function scrollToBottom() {
    const log = logRef.current;

    if (log) {
      atBottomRef.current = true;
      log.scrollTo({ behavior: 'smooth', top: log.scrollHeight });
      setHasNewContent(false);
    }
  }

  // ─────────────────────────────── 그리기 ───────────────────────────────

  function startNewConversation() {
    if (conversationId || rawConversationParam) {
      router.push(`/${service}/agent`);
      return;
    }

    setDraft('');
    focusComposer();
  }

  function fillExample(text: string) {
    // 예시는 입력칸을 채우고 포커스만 옮긴다(바로 보내지 않음).
    setDraft(text);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  const listProps = {
    currentId: conversationId,
    list,
    onMore: () => void loadList(list.nextCursor),
    onRetry: () => void loadList(null),
    service,
  };
  const title = conversation?.title || (view === 'new' ? '새 대화' : '');

  function refreshConversationOrOpen() {
    if (conversationId) {
      void loadConversation(conversationId, 'open');
    }
  }

  return (
    <>
      <div className="hidden md:block">
        <PageHead title="에이전트">
          <button
            className={SECONDARY_BUTTON_CLASS_NAME}
            onClick={startNewConversation}
            type="button"
          >
            <Icon className="size-4" name="plus" />새 대화
          </button>
        </PageHead>
      </div>

      <MobileBar
        buttonRef={sheetButtonRef}
        isSheetOpen={isSheetOpen}
        onNewConversation={startNewConversation}
        onOpenSheet={() => setIsSheetOpen(true)}
        title={title || '새 대화'}
      />

      <div className="flex min-h-0 flex-1 gap-4">
        <AgentConversationNav {...listProps} />

        <section
          aria-label="지금 대화"
          className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[18px] bg-[var(--surface)] md:rounded-[20px]"
        >
          <p aria-atomic="true" aria-live="polite" className="sr-only">
            {liveText}
          </p>

          {isAvailable ? (
            <>
              <ChatHeader createdAt={conversation?.createdAt ?? null} title={title} />

              <AgentConnectionBar connection={stream.connection} onRetry={stream.retry} />

              <ChatBody
                canAsk={canAsk}
                decide={decide}
                fillExample={fillExample}
                hasNewContent={hasNewContent}
                locals={locals}
                logRef={logRef}
                onCopied={() => announce('복사했어요')}
                onLogScroll={handleLogScroll}
                onRetryLoad={refreshConversationOrOpen}
                retryTurn={retryTurn}
                scrollToBottom={scrollToBottom}
                send={send}
                service={service}
                turns={turns}
                view={view}
              />

              {view === 'new' || view === 'ready' ? (
                <AgentComposer
                  idlePlaceholder={SERVICE_TEXT[service].placeholder}
                  isSending={isSending}
                  isStopping={isStopping}
                  mode={mode}
                  notice={<NoticeBand notice={notice} />}
                  onChange={setDraft}
                  onSend={() => void send(draft)}
                  onStop={() => void stop()}
                  sendBlocked={isRateBlocked}
                  textareaRef={textareaRef}
                  value={draft}
                />
              ) : null}
            </>
          ) : (
            <UnavailableState />
          )}
        </section>
      </div>

      <AgentConversationSheet
        {...listProps}
        isOpen={isSheetOpen}
        onClose={() => {
          setIsSheetOpen(false);
          sheetButtonRef.current?.focus();
        }}
        onNewConversation={startNewConversation}
      />
    </>
  );
}

function ChatHeader({ title, createdAt }: { title: string; createdAt: string | null }) {
  return (
    <div className="flex h-14 shrink-0 items-center border-b border-[var(--line)]/60 px-4 md:px-6">
      <h3 className="min-w-0 truncate text-[15px] font-bold">{title}</h3>
      {createdAt ? (
        <span className={`ml-2 shrink-0 text-xs tabular-nums ${FAINT_CLASS_NAME}`}>
          {formatStartedAt(createdAt)}
        </span>
      ) : null}
    </div>
  );
}

/** 모바일: 제목 줄 대신 대화 목록 버튼 + 새 대화 (명세 10절) */
function MobileBar({
  title,
  isSheetOpen,
  buttonRef,
  onOpenSheet,
  onNewConversation,
}: {
  title: string;
  isSheetOpen: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onOpenSheet: () => void;
  onNewConversation: () => void;
}) {
  return (
    <div className="mb-2 flex gap-2 md:hidden">
      <button
        aria-expanded={isSheetOpen}
        aria-haspopup="dialog"
        aria-label={`대화 목록 열기. 지금 대화: ${title}`}
        className={`flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[14px] bg-[var(--surface)] px-3 transition hover:shadow-[inset_0_0_0_1px_var(--line)] ${FOCUS_CLASS_NAME}`}
        onClick={onOpenSheet}
        ref={buttonRef}
        type="button"
      >
        <Icon className="size-[18px] shrink-0 text-[var(--muted)]" name="message" />
        <span className="min-w-0 truncate text-sm font-bold">{title}</span>
        <Icon className="ml-auto size-4 shrink-0 text-[var(--muted)]" name="chevron-down" />
      </button>
      <button
        aria-label="새 대화"
        className={`grid size-11 shrink-0 cursor-pointer place-items-center rounded-[14px] bg-[var(--surface)] transition hover:shadow-[inset_0_0_0_1px_var(--line)] ${FOCUS_CLASS_NAME}`}
        onClick={onNewConversation}
        type="button"
      >
        <Icon className="size-5" name="plus" />
      </button>
    </div>
  );
}

type ChatBodyProps = {
  view: ChatView;
  turns: AgentTurn[];
  service: AdminService;
  locals: Record<string, ApprovalCardLocal>;
  canAsk: boolean;
  hasNewContent: boolean;
  logRef: RefObject<HTMLDivElement | null>;
  onLogScroll: () => void;
  scrollToBottom: () => void;
  send: (text: string) => Promise<void>;
  decide: (card: AgentActionRequest, decision: 'approve' | 'reject') => Promise<void>;
  retryTurn: (turn: AgentTurn) => void;
  fillExample: (text: string) => void;
  onCopied: () => void;
  onRetryLoad: () => void;
};

/** 대화 기록 자리: 불러오는 중·없음·오류·빈 대화·기록 */
function ChatBody(props: ChatBodyProps) {
  const { view, turns } = props;

  if (view === 'loading') {
    return (
      <p className="m-auto px-6 text-center text-sm text-[var(--muted)]">불러오고 있습니다.</p>
    );
  }

  if (view === 'not-found') {
    return (
      <p className="m-auto px-6 py-10 text-center text-sm text-[var(--muted)]">
        {AGENT_NOT_FOUND_TEXT}
      </p>
    );
  }

  if (view === 'error') {
    return (
      <div className="m-auto flex flex-col items-center gap-3 px-6 py-10" role="alert">
        <p className="text-sm text-[var(--error)]">대화를 불러오지 못했어요.</p>
        <button className={SMALL_BUTTON_CLASS_NAME} onClick={props.onRetryLoad} type="button">
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        aria-label="대화 기록"
        aria-live="off"
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={props.onLogScroll}
        ref={props.logRef}
        role="log"
      >
        {view === 'new' && turns.length === 0 ? (
          <EmptyState onExample={props.fillExample} service={props.service} />
        ) : (
          <div className="mx-auto flex max-w-[760px] flex-col gap-4 px-3.5 pt-4 pb-5 md:gap-5 md:px-6 md:pt-6 md:pb-7">
            {turns.map((turn, index) => (
              <AgentTurnView
                canAsk={props.canAsk}
                isLast={index === turns.length - 1}
                key={turn.key}
                locals={props.locals}
                nextQuestion={turns[index + 1]?.question ?? null}
                onChoose={(option) => void props.send(option)}
                onCopied={props.onCopied}
                onDecide={(card, decision) => void props.decide(card, decision)}
                onRetry={props.retryTurn}
                service={props.service}
                turn={turn}
              />
            ))}
          </div>
        )}
      </div>
      {props.hasNewContent ? (
        <button
          className={`${SMALL_BUTTON_CLASS_NAME} absolute right-4 bottom-3`}
          onClick={props.scrollToBottom}
          type="button"
        >
          새 내용
          <Icon className="size-3.5" name="arrow-down" />
        </button>
      ) : null}
    </div>
  );
}
