// 대화 기록 모델 (docs/design/agent-chat.md 3절). 한 차례 = 내 질문 + 단델리온 묶음(들어온 순서대로 쌓는 항목).
// 대화 상세(메시지 목록)로 처음 그리고, 실행 중에는 스트림 이벤트로 마지막 차례를 고친다.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭 import 금지).
import type {
  AgentActionRequest,
  AgentClarification,
  AgentMessage,
  AgentQuery,
  AgentStreamEvent,
} from './agent-types';

export type TurnItem =
  | { kind: 'query'; key: string; query: AgentQuery }
  | { kind: 'action'; key: string; card: AgentActionRequest }
  | { kind: 'clarification'; key: string; clarification: AgentClarification }
  | { kind: 'answer'; key: string; markdown: string }
  | { kind: 'result'; key: string; text: string }
  | { kind: 'error'; key: string; message: string }
  | { kind: 'note'; key: string; text: string };

export type AgentTurn = {
  key: string;
  /** 내 질문. 첫 메시지가 단델리온 것이면 null */
  question: string | null;
  runId: string | null;
  items: TurnItem[];
  /** 진행 문구 한 줄(실행 중에만) */
  progress: string | null;
  running: boolean;
};

export function newTurn(key: string, question: string | null, runId: string | null): AgentTurn {
  return { items: [], key, progress: null, question, runId, running: false };
}

// ─────────────────────────────── 항목 넣기 ───────────────────────────────

function upsert(items: TurnItem[], item: TurnItem): TurnItem[] {
  const index = items.findIndex((existing) => existing.key === item.key);

  if (index < 0) {
    return [...items, item];
  }

  const next = [...items];
  next[index] = item;
  return next;
}

function upsertQuery(items: TurnItem[], query: AgentQuery): TurnItem[] {
  const key = `q:${query.queryId || items.length}`;
  const existing = items.find((item) => item.key === key);
  // 답(answer) 이벤트의 조회 목록에는 rows가 없다. 먼저 받은 rows는 지킨다.
  const merged =
    existing?.kind === 'query' && existing.query.rows && !query.rows
      ? { ...query, rows: existing.query.rows, truncated: existing.query.truncated }
      : query;
  return upsert(items, { key, kind: 'query', query: merged });
}

function upsertCard(items: TurnItem[], card: AgentActionRequest): TurnItem[] {
  return upsert(items, { card, key: `a:${card.id}`, kind: 'action' });
}

function upsertClarification(items: TurnItem[], clarification: AgentClarification): TurnItem[] {
  return upsert(items, { clarification, key: 'clarification', kind: 'clarification' });
}

// ─────────────────────────────── 대화 상세 → 차례 ───────────────────────────────

function addAssistantMessage(turn: AgentTurn, message: AgentMessage): AgentTurn {
  let items = turn.items;

  for (const query of message.queries) {
    items = upsertQuery(items, query);
  }

  if (message.kind === 'action_result' && message.content.trim()) {
    items = [...items, { key: `r:${message.id}`, kind: 'result', text: message.content }];
  }

  for (const card of message.actionRequests) {
    items = upsertCard(items, card);
  }

  if (message.clarification) {
    items = upsertClarification(items, message.clarification);
  }

  const isAnswer =
    message.kind === 'answer' || (message.kind !== 'action_result' && !message.clarification);

  if (isAnswer && message.content.trim()) {
    items = [...items, { key: `m:${message.id}`, kind: 'answer', markdown: message.content }];
  }

  return { ...turn, items };
}

/** 대화 상세 메시지 → 차례 목록. seq 순서로 읽는다. */
export function buildTurns(messages: AgentMessage[]): AgentTurn[] {
  const sorted = [...messages].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const turns: AgentTurn[] = [];

  for (const message of sorted) {
    if (message.role === 'user') {
      turns.push(newTurn(message.id, message.content, message.runId));
      continue;
    }

    const last = turns.at(-1) ?? newTurn(`t:${message.id}`, null, message.runId);

    if (turns.length === 0) {
      turns.push(last);
    }

    turns[turns.length - 1] = addAssistantMessage(
      { ...last, runId: last.runId ?? message.runId },
      message,
    );
  }

  return turns;
}

/**
 * 대화 상세 → 차례 + 지금 진행 중인 실행. 진행 중이면 마지막 실행 차례를 '진행 중'으로 두고 그 id를 돌려준다
 * (화면이 그 실행 스트림에 붙는다).
 */
export function turnsFromDetail(
  messages: AgentMessage[],
  lastRunStatus: string | null,
): { turns: AgentTurn[]; runningRunId: string | null } {
  const turns = buildTurns(messages);
  const isRunning = lastRunStatus === 'queued' || lastRunStatus === 'running';
  const index = turns.findLastIndex((turn) => turn.runId !== null);

  if (!isRunning || index < 0) {
    return { runningRunId: null, turns };
  }

  turns[index] = { ...turns[index], running: true };
  return { runningRunId: turns[index].runId, turns };
}

// ─────────────────────────────── 스트림 이벤트 ───────────────────────────────

const ACTIVE = new Set(['queued', 'running']);

/** 스트림 이벤트 하나를 그 실행의 차례에 반영한다. error 이벤트는 부르는 쪽이 따로 처리한다. */
export function applyStreamEvent(turn: AgentTurn, event: AgentStreamEvent): AgentTurn {
  switch (event.type) {
    case 'snapshot': {
      // 다시 붙으면 snapshot이 먼저 온다. 상태·진행 문구·승인 카드를 받은 값으로 바꾼다.
      // 조회 표·답은 snapshot에 없으므로 이미 받은 것을 지킨다.
      const running = event.data.status !== null && ACTIVE.has(event.data.status);
      let items = turn.items;

      for (const card of event.data.actionRequests) {
        items = upsertCard(items, card);
      }

      return { ...turn, items, progress: running ? event.data.progress || null : null, running };
    }
    case 'status':
      return { ...turn, progress: event.data.progress || turn.progress, running: true };
    case 'query':
      return { ...turn, items: upsertQuery(turn.items, event.data) };
    case 'action_request':
      return { ...turn, items: upsertCard(turn.items, event.data) };
    case 'clarification':
      return { ...turn, items: upsertClarification(turn.items, event.data) };
    case 'answer':
      return applyAnswer(turn, event.data);
    case 'done':
      return { ...turn, progress: null, running: false };
    default:
      return turn;
  }
}

function applyAnswer(
  turn: AgentTurn,
  data: Extract<AgentStreamEvent, { type: 'answer' }>['data'],
): AgentTurn {
  let items = turn.items;

  for (const query of data.queries) {
    items = upsertQuery(items, query);
  }

  for (const card of data.actionRequests) {
    items = upsertCard(items, card);
  }

  if (data.clarification) {
    items = upsertClarification(items, data.clarification);
  }

  if (data.answer.trim()) {
    items = upsert(items, { key: 'answer', kind: 'answer', markdown: data.answer });
  }

  return { ...turn, items };
}

/** 그 차례 끝에 오류 한 줄(같은 차례에 하나만) */
export function withTurnError(turn: AgentTurn, message: string): AgentTurn {
  return {
    ...turn,
    items: upsert(turn.items, { key: 'error', kind: 'error', message }),
    progress: null,
    running: false,
  };
}

/** 이번 차례에 실행된 액션 이름 */
export function executedActionNames(turn: AgentTurn): string[] {
  return turn.items
    .filter(
      (item): item is Extract<TurnItem, { kind: 'action' }> =>
        item.kind === 'action' && item.card.status === 'completed' && !item.card.error,
    )
    .map((item) => item.card.actionName)
    .filter((name) => name.trim() !== '');
}

/** 중지 뒤 한 줄 (명세 6절) */
export function stopNote(turn: AgentTurn): string {
  const names = executedActionNames(turn);
  return names.length > 0
    ? `중지했어요. 이미 실행된 ${names.join(', ')}은 그대로 남아 있어요.`
    : '중지했어요.';
}

/** 중지: 진행 문구를 지우고 끝에 한 줄을 단다. 대기 카드는 부르는 쪽이 '처리 안 됨'으로 표시한다. */
export function stopTurn(turn: AgentTurn): AgentTurn {
  return {
    ...turn,
    items: upsert(turn.items, { key: 'stopped', kind: 'note', text: stopNote(turn) }),
    progress: null,
    running: false,
  };
}

/** 대기 중인 카드 id(이번 차례) */
export function pendingCardIds(turn: AgentTurn): string[] {
  return turn.items
    .filter((item) => item.kind === 'action' && item.card.status === 'pending')
    .map((item) => (item.kind === 'action' ? item.card.id : ''));
}

/** 카드 하나를 모든 차례에서 바꾼다(승인·거절 응답) */
export function replaceCard(
  turns: AgentTurn[],
  id: string,
  update: (card: AgentActionRequest) => AgentActionRequest,
): AgentTurn[] {
  return turns.map((turn) =>
    turn.items.some((item) => item.kind === 'action' && item.card.id === id)
      ? {
          ...turn,
          items: turn.items.map((item) =>
            item.kind === 'action' && item.card.id === id
              ? { ...item, card: update(item.card) }
              : item,
          ),
        }
      : turn,
  );
}
