// 브라우저로 넘기기 전 허용 필드만 다시 만든다 (ADR-0021 6-2, 6-3, 9-1).
// 단델리온 응답·이벤트를 그대로 흘리지 않는다. 명세에 있는 필드 중 화면에 필요한 것만 골라
// soine 브라우저 계약(camelCase)으로 다시 만든다. 모르는 필드, 단델리온 내부 id(action_log_id 등),
// 다른 직원 id(actor_external_id)는 넘기지 않는다. 문자열은 길이를 자른다.
// 예외: 후속 평가 후보(F1)만 action_log_id를 actionLogId로 넘긴다(ADR-0023 4-1, 사람이 확정함).
import {
  FOLLOW_UP_AGGREGATIONS,
  FOLLOW_UP_CANDIDATES_MAX,
  FOLLOW_UP_FILTER_VALUE_MAX_LENGTH,
  FOLLOW_UP_FILTERS_MAX,
  FOLLOW_UP_METRIC_LABEL_MAX_LENGTH,
  FOLLOW_UP_METRIC_OBJECTS_MAX,
  FOLLOW_UP_METRIC_PROPERTIES_MAX,
  FOLLOW_UP_OBSERVATION_DAYS_MAX,
  FOLLOW_UP_PROPERTY_PATTERN,
  FOLLOW_UP_SUGGESTION_REASON_MAX_LENGTH,
  UUID_PATTERN,
} from './dandelion-agent-constants';
import { AgentError } from './dandelion-agent-errors';

export const TITLE_MAX = 200;
export const TEXT_MAX = 2000;
export const MARKDOWN_MAX = 50_000;
export const CELL_MAX = 1000;
export const QUERY_ROWS_MAX = 500;
export const QUERY_COLUMNS_MAX = 100;
export const CHANGES_MAX = 50;
export const LIST_MAX = 200;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = Record<string, unknown>;

const RUN_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
const ACTION_REQUEST_STATUSES = ['pending', 'completed', 'rejected'] as const;
const ACTION_SOURCES = ['direct', 'recommendation'] as const;
const FOLLOW_UP_STATUSES = [
  'registered',
  'observing',
  'evaluating',
  'completed',
  'failed',
] as const;
const MESSAGE_ROLES = ['user', 'assistant'] as const;
const MESSAGE_KINDS = ['answer', 'clarification', 'action_result'] as const;
const PROFILES = ['viewer', 'operator', 'approver'] as const;
const SCOPES = ['agent.chat', 'agent.actions', 'follow_ups.read', 'follow_ups.write'] as const;
const OBSERVATION_INTERVALS = ['none', 'daily', 'weekly'] as const;
const ACTOR_KINDS = ['account', 'external', 'system'] as const;

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

function obj(value: unknown): Obj | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Obj)
    : null;
}

function str(value: unknown, max: number): string | null {
  return typeof value === 'string' ? value.slice(0, max) : null;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function uuid(value: unknown): string | null {
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

function dateTime(value: unknown): string | null {
  return typeof value === 'string' && DATE_TIME_PATTERN.test(value) ? value : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

function list<T>(value: unknown, max: number, map: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .slice(0, max)
    .map(map)
    .filter((item): item is T => item !== null);
}

/** 이 이름의 키는 표시용 자유 객체 안에서도 넘기지 않는다(내부 정보가 섞여 올 때를 막는 안전장치). */
const DENIED_KEYS =
  /^(sql|query_sql|raw_sql|prompt|system_prompt|tool_calls?|api_key|secret|token|password|authorization|tenant_id|key_id|stack|debug|actor_external_id)$/i;

/**
 * 표시용 자유 객체(parameters, metric, result.data 등)를 크기를 제한해 복사한다.
 * 깊이 5, 배열 200개, 키 100개, 문자열 2000자. 함수·undefined는 버린다.
 */
export function boundedJson(value: unknown, depth = 0): Json {
  if (value === null || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === 'string') {
    return value.slice(0, TEXT_MAX);
  }

  if (depth >= 5) {
    return null;
  }

  if (Array.isArray(value)) {
    return value.slice(0, LIST_MAX).map((item) => boundedJson(item, depth + 1));
  }

  const source = obj(value);

  if (!source) {
    return null;
  }

  const result: { [key: string]: Json } = {};

  for (const [key, item] of Object.entries(source).slice(0, 100)) {
    if (key.length <= TITLE_MAX && !DENIED_KEYS.test(key) && item !== undefined) {
      result[key] = boundedJson(item, depth + 1);
    }
  }

  return result;
}

/** 표 칸 하나: 원시 값만(문자열 1000자). 객체·배열은 글자로 바꾸지 않고 비운다. */
function cell(value: unknown): Json {
  if (typeof value === 'string') {
    return value.slice(0, CELL_MAX);
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  return typeof value === 'boolean' ? value : null;
}

// ─────────────────────────────── 승인 카드 ───────────────────────────────

export function sanitizeTarget(value: unknown) {
  const source = obj(value);

  if (!source) {
    return null;
  }

  return {
    key: str(source.key, TITLE_MAX) ?? '',
    label: str(source.label, TITLE_MAX) ?? '',
    object: str(source.object, TITLE_MAX) ?? '',
  };
}

/**
 * 바뀌는 값 목록(명세 ActionChange, 최대 50개). 오래된 카드처럼 없으면 빈 배열.
 * before는 명세대로 있을 때만 둔다(없으면 그 칸이 없다). 삭제는 after가 null이다.
 */
export function sanitizeChanges(value: unknown) {
  return list(value, CHANGES_MAX, (item) => {
    const source = obj(item);

    if (!source) {
      return null;
    }

    const change: { field: string; before?: Json; after: Json } = {
      after: boundedJson(source.after),
      field: str(source.field, TITLE_MAX) ?? '',
    };

    if ('before' in source) {
      change.before = boundedJson(source.before);
    }

    return change;
  });
}

/**
 * ActionRequestCard(명세). target·changes·irreversible은 오래된 카드엔 없을 수 있어 null·[]·false로 채운다.
 * action_log_id(단델리온 내부 id)는 넘기지 않는다.
 */
export function sanitizeActionRequest(value: unknown) {
  const source = obj(value);
  const id = uuid(source?.id);

  if (!source || !id) {
    return null;
  }

  return {
    actionName: str(source.action_name, TITLE_MAX) ?? '',
    changes: sanitizeChanges(source.changes),
    completedAt: dateTime(source.completed_at),
    createdAt: dateTime(source.created_at),
    error: str(source.error, TEXT_MAX),
    id,
    irreversible: bool(source.irreversible) ?? false,
    parameters: obj(source.parameters) ? boundedJson(source.parameters) : {},
    recommendation: str(source.recommendation, TEXT_MAX) ?? '',
    resultSummary: str(source.result_summary, TEXT_MAX),
    source: oneOf(source.source, ACTION_SOURCES),
    status: oneOf(source.status, ACTION_REQUEST_STATUSES),
    target: sanitizeTarget(source.target),
  };
}

export function sanitizeClarification(value: unknown) {
  const source = obj(value);

  if (!source) {
    return null;
  }

  return {
    options: list(source.options, 20, (option) => str(option, TITLE_MAX)),
    question: str(source.question, TEXT_MAX) ?? '',
  };
}

/** 조회 결과. rows는 SSE query 이벤트에만 온다. 500행을 넘으면 자르고 truncated=true. */
export function sanitizeQuery(value: unknown, withRows: boolean) {
  const source = obj(value);

  if (!source) {
    return null;
  }

  const columns = list(source.columns, QUERY_COLUMNS_MAX, (column) => str(column, TITLE_MAX));
  const query: {
    queryId: string;
    purpose: string;
    columns: string[];
    rowCount: number | null;
    hasMore: boolean;
    rows?: Json[][];
    truncated?: boolean;
  } = {
    columns,
    hasMore: bool(source.has_more) ?? false,
    purpose: str(source.purpose, TEXT_MAX) ?? '',
    queryId: str(source.query_id, 50) ?? '',
    rowCount: int(source.row_count),
  };

  if (withRows) {
    const rows = Array.isArray(source.rows) ? source.rows : [];
    query.rows = list(rows, QUERY_ROWS_MAX, (row) =>
      Array.isArray(row) ? row.slice(0, columns.length || QUERY_COLUMNS_MAX).map(cell) : null,
    );
    query.truncated = rows.length > QUERY_ROWS_MAX;
  }

  return query;
}

// ─────────────────────────────── 대화·실행 ───────────────────────────────

function sanitizeRunStarted(value: unknown) {
  const source = obj(value);
  return { id: uuid(source?.id), status: oneOf(source?.status, RUN_STATUSES) };
}

function sanitizeMessageRef(value: unknown) {
  const source = obj(value);
  return { id: uuid(source?.id), seq: int(source?.seq) };
}

/** POST /conversations 201 */
export function sanitizeCreateConversation(value: unknown) {
  const source = obj(value);
  const conversation = obj(source?.conversation);

  return {
    conversation: {
      createdAt: dateTime(conversation?.created_at),
      id: uuid(conversation?.id),
      title: str(conversation?.title, TITLE_MAX) ?? '',
    },
    message: sanitizeMessageRef(source?.message),
    run: sanitizeRunStarted(source?.run),
  };
}

/** POST /conversations/{id}/messages 202 */
export function sanitizeAddMessage(value: unknown) {
  const source = obj(value);
  return { message: sanitizeMessageRef(source?.message), run: sanitizeRunStarted(source?.run) };
}

export function sanitizeConversationSummary(value: unknown) {
  const source = obj(value);
  const id = uuid(source?.id);

  if (!source || !id) {
    return null;
  }

  return {
    createdAt: dateTime(source.created_at),
    id,
    lastRunStatus: oneOf(source.last_run_status, RUN_STATUSES),
    title: str(source.title, TITLE_MAX) ?? '',
    updatedAt: dateTime(source.updated_at),
  };
}

function nextCursor(source: Obj | null): string | null {
  return str(source?.next_cursor, 500);
}

export function sanitizeConversationList(value: unknown) {
  const source = obj(value);
  return {
    items: list(source?.items, 50, sanitizeConversationSummary),
    nextCursor: nextCursor(source),
  };
}

function sanitizeMessage(value: unknown) {
  const source = obj(value);
  const id = uuid(source?.id);

  if (!source || !id) {
    return null;
  }

  return {
    actionRequests: list(source.action_requests, LIST_MAX, sanitizeActionRequest),
    // user 메시지만. 대화 목록·상세는 그 직원 자기 대화만 온다(명세, 남의 대화는 404).
    actorName: str(source.actor_name, 100),
    clarification: sanitizeClarification(source.clarification),
    content: str(source.content, MARKDOWN_MAX) ?? '',
    createdAt: dateTime(source.created_at),
    id,
    kind: oneOf(source.kind, MESSAGE_KINDS),
    queries: list(source.queries, LIST_MAX, (query) => sanitizeQuery(query, false)),
    role: oneOf(source.role, MESSAGE_ROLES),
    runId: uuid(source.run_id),
    seq: int(source.seq),
  };
}

export function sanitizeConversationDetail(value: unknown) {
  const source = obj(value);
  return {
    conversation: sanitizeConversationSummary(source?.conversation),
    messages: list(source?.messages, 1000, sanitizeMessage),
  };
}

export function sanitizeRun(value: unknown) {
  const source = obj(value);

  return {
    actionRequests: list(source?.action_requests, LIST_MAX, sanitizeActionRequest),
    answer: str(source?.answer, MARKDOWN_MAX),
    clarification: sanitizeClarification(source?.clarification),
    conversationId: uuid(source?.conversation_id),
    error: str(source?.error, TEXT_MAX),
    id: uuid(source?.id),
    progress: str(source?.progress, TEXT_MAX) ?? '',
    queries: list(source?.queries, LIST_MAX, (query) => sanitizeQuery(query, false)),
    startedAt: dateTime(source?.started_at),
    status: oneOf(source?.status, RUN_STATUSES),
    updatedAt: dateTime(source?.updated_at),
  };
}

/** POST /runs/{id}/cancel 200 */
export function sanitizeCancel(value: unknown) {
  const source = obj(value);
  return {
    error: str(source?.error, TEXT_MAX),
    id: uuid(source?.id),
    status: oneOf(source?.status, RUN_STATUSES),
  };
}

/** POST /action-requests/{id}/approve 200. 실행 실패도 200 + error(사용자용 문장). */
export function sanitizeApprove(value: unknown) {
  const source = obj(value);
  return {
    changes: sanitizeChanges(source?.changes),
    error: str(source?.error, TEXT_MAX),
    id: uuid(source?.id),
    irreversible: bool(source?.irreversible) ?? false,
    status: oneOf(source?.status, ACTION_REQUEST_STATUSES),
    summary: str(source?.summary, TEXT_MAX),
    target: sanitizeTarget(source?.target),
  };
}

/** POST /action-requests/{id}/reject 200 */
export function sanitizeReject(value: unknown) {
  const source = obj(value);
  return {
    changes: sanitizeChanges(source?.changes),
    id: uuid(source?.id),
    irreversible: bool(source?.irreversible) ?? false,
    status: oneOf(source?.status, ACTION_REQUEST_STATUSES),
    target: sanitizeTarget(source?.target),
  };
}

/** GET /me. 연동·고객사 이름, 직원 id·역할은 넘기지 않는다. */
export function sanitizeMe(value: unknown) {
  const source = obj(value);
  const actor = obj(source?.actor);
  const limits = obj(source?.limits);

  return {
    actor: { name: str(actor?.name, 100), profile: oneOf(actor?.profile, PROFILES) },
    limits: {
      actorMessagesPerMinute: int(limits?.actor_messages_per_minute),
      concurrentRuns: int(limits?.concurrent_runs),
      dailyTokens: int(limits?.daily_tokens),
      messagesPerMinute: int(limits?.messages_per_minute),
      requestsPerMinute: int(limits?.requests_per_minute),
    },
    scopes: list(source?.scopes, 10, (scope) => oneOf(scope, SCOPES)),
    todayTokensUsed: int(source?.today_tokens_used),
  };
}

// ─────────────────────────────── 후속 평가 ───────────────────────────────

function sanitizeFollowUpSummary(value: unknown) {
  const source = obj(value);
  const id = uuid(source?.id);

  if (!source || !id) {
    return null;
  }

  const action = obj(source.action);

  return {
    action: action
      ? {
          actionLabel: actionLabel(action),
          actorName: str(action.actor_name, 100),
          executedAt: dateTime(action.executed_at),
          summary: str(action.summary, TEXT_MAX),
          type: str(action.type, TITLE_MAX) ?? '',
        }
      : null,
    evaluatedAt: dateTime(source.evaluated_at),
    goal: str(source.goal, TEXT_MAX) ?? '',
    id,
    metricSummary: str(source.metric_summary, TEXT_MAX) ?? '',
    observeDays: int(source.observe_days),
    observeUntil: dateTime(source.observe_until),
    status: oneOf(source.status, FOLLOW_UP_STATUSES),
  };
}

export function sanitizeFollowUpList(value: unknown) {
  const source = obj(value);
  return {
    items: list(source?.items, 50, sanitizeFollowUpSummary),
    nextCursor: nextCursor(source),
  };
}

/**
 * 후속 평가 상세. 단델리온 액션 로그 id·추천 id·자동화 정보(action_context)·직원 외부 id는 넘기지 않는다.
 * metric·result.data·affected_objects·factors는 표시용 자유 객체라 크기만 제한해 넘긴다.
 */
export function sanitizeFollowUpDetail(value: unknown) {
  const source = obj(value);
  const actionLog = obj(source?.action_log);
  const result = obj(source?.result);

  return {
    actionLog: actionLog
      ? {
          actionLabel: actionLabel(actionLog),
          actionType: str(actionLog.action_type, TITLE_MAX) ?? '',
          actorKind: oneOf(actionLog.actor_kind, ACTOR_KINDS),
          actorName: str(actionLog.actor_name, 100),
          affectedObjects: Array.isArray(actionLog.affected_objects)
            ? boundedJson(actionLog.affected_objects)
            : [],
          executedAt: dateTime(actionLog.executed_at),
          keyDecision: bool(actionLog.key_decision),
          parameters: obj(actionLog.parameters) ? boundedJson(actionLog.parameters) : {},
          summary: str(actionLog.summary, TEXT_MAX),
        }
      : null,
    observations: list(source?.observations, 1000, (item) => {
      const observation = obj(item);
      return observation
        ? { observedAt: dateTime(observation.observed_at), value: num(observation.value) }
        : null;
    }),
    result: result
      ? {
          briefing: str(result.briefing, MARKDOWN_MAX),
          data: obj(result.data) ? boundedJson(result.data) : {},
          evaluatedAt: dateTime(result.evaluated_at),
          factors: Array.isArray(result.factors) ? boundedJson(result.factors) : [],
          verdict: str(result.verdict, TEXT_MAX),
        }
      : null,
    target: sanitizeFollowUpTarget(source?.target),
  };
}

/**
 * 평가 대상(FollowUpTarget). 상세·시작(F3)·등록됨 시작(F4) 응답이 같이 쓴다.
 * action_log_id(단델리온 액션 로그 id)는 넘기지 않는다(ADR-0023 4-1: 후보 응답에만 넘김).
 */
export function sanitizeFollowUpTarget(value: unknown) {
  const target = obj(value);

  return {
    background: str(target?.background, TEXT_MAX),
    baseline: num(target?.baseline),
    createdAt: dateTime(target?.created_at),
    error: str(target?.error, TEXT_MAX),
    goal: str(target?.goal, TEXT_MAX) ?? '',
    id: uuid(target?.id),
    metric: obj(target?.metric) ? boundedJson(target?.metric) : null,
    observationDays: int(target?.observation_days),
    observationInterval: oneOf(target?.observation_interval, OBSERVATION_INTERVALS),
    observeUntil: dateTime(target?.observe_until),
    status: str(target?.status, 40),
    targetValue: num(target?.target_value),
    updatedAt: dateTime(target?.updated_at),
  };
}

// ─────────────────────────────── 후속 평가 시작 (ADR-0023 4) ───────────────────────────────

/**
 * 액션 한글 표시 이름 → soine `actionLabel`. 단델리온 필드 이름이 아직 확정되지 않았다(ADR-0023 4-3).
 * TODO(단델리온 배포 뒤): 확정된 필드 이름 하나만 남긴다. 지금은 후보 이름을 차례로 본다.
 * 화면은 actionLabel → summary → actionType 순으로 고른다(브라우저 followUpActionTitle).
 */
const ACTION_LABEL_FIELDS = ['action_label', 'action_display_name', 'display_name', 'label'];

export function actionLabel(source: Obj): string | null {
  for (const field of ACTION_LABEL_FIELDS) {
    const value = str(source[field], TITLE_MAX)?.trim();

    if (value) {
      return value;
    }
  }

  return null;
}

/** 지표 속성 이름(보이는 ASCII 1~100자). 틀리면 null(자르면 다른 이름이 되므로 자르지 않는다). */
function propertyName(value: unknown): string | null {
  return typeof value === 'string' && FOLLOW_UP_PROPERTY_PATTERN.test(value) ? value : null;
}

/** 조건 값: 문자열(200자)·유한한 숫자·참거짓·null. 그 밖은 undefined(깨진 값). */
function filterValue(value: unknown): string | number | boolean | null | undefined {
  if (value === null || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  return typeof value === 'string' && value.length <= FOLLOW_UP_FILTER_VALUE_MAX_LENGTH
    ? value
    : undefined;
}

/**
 * F1 후보. 단델리온 액션 로그 id를 브라우저에 넘기는 유일한 곳이다(ADR-0023 4-1, 사람이 확정함).
 * id가 UUID가 아닌 항목은 버린다. 100개까지.
 */
export function sanitizeFollowUpCandidates(value: unknown) {
  const source = obj(value);

  return {
    items: list(source?.items, FOLLOW_UP_CANDIDATES_MAX, (item) => {
      const candidate = obj(item);
      const actionLogId = uuid(candidate?.action_log_id);

      if (!candidate || !actionLogId) {
        return null;
      }

      return {
        actionLabel: actionLabel(candidate),
        actionLogId,
        actionType: str(candidate.action_type, TITLE_MAX) ?? '',
        executedAt: dateTime(candidate.executed_at),
        summary: str(candidate.summary, TEXT_MAX),
      };
    }),
  };
}

/** F2 지표 객체·속성. 객체 200개, 객체당 속성 300개. label이 없으면 null(테이블 이름이면 그대로). */
export function sanitizeMetricObjects(value: unknown) {
  const source = obj(value);

  return {
    objectTypes: list(source?.object_types, FOLLOW_UP_METRIC_OBJECTS_MAX, (item) => {
      const objectType = obj(item);
      const id = uuid(objectType?.id);

      if (!objectType || !id) {
        return null;
      }

      return {
        id,
        label: str(objectType.label, TITLE_MAX),
        properties: list(objectType.properties, FOLLOW_UP_METRIC_PROPERTIES_MAX, (entry) => {
          const property = obj(entry);
          const name = propertyName(property?.name);

          if (!property || !name) {
            return null;
          }

          return {
            baseType: str(property.base_type, 40) ?? '',
            description: str(property.description, TEXT_MAX) ?? '',
            displayName: str(property.display_name, TITLE_MAX) ?? '',
            name,
          };
        }),
      };
    }),
  };
}

/**
 * F5 지표 자동 생성 결과. 단델리온 #63 응답(구현 중, 가정한 형식):
 * { metric:{label, object_type_id, aggregation, property, filters, time_property, compare_before},
 *   target_value, observation_days(1~365|null), observation_interval(none|daily|weekly|null), reason }.
 * TODO(#63 배포 뒤): 확정 응답 예시로 필드 이름·null 규칙을 맞춘다.
 * metric이 깨졌으면(필수 칸 없음, 합계·평균에 속성 없음, 조건 형식 틀림) 502 agent_upstream_error.
 * 목표값·기간·주기는 틀리면 null(화면이 채우지 않는다).
 */
export function sanitizeMetricSuggestion(value: unknown) {
  const source = obj(value);
  const metric = obj(source?.metric);
  const label = str(metric?.label, FOLLOW_UP_METRIC_LABEL_MAX_LENGTH)?.trim() ?? '';
  const objectTypeId = uuid(metric?.object_type_id);
  const aggregation = oneOf(metric?.aggregation, FOLLOW_UP_AGGREGATIONS);

  if (!metric || !label || !objectTypeId || !aggregation) {
    throw new AgentError('agent_upstream_error');
  }

  const property = propertyName(metric.property);

  if (aggregation !== 'count' && !property) {
    throw new AgentError('agent_upstream_error');
  }

  const rawFilters = metric.filters ?? [];

  if (!Array.isArray(rawFilters) || rawFilters.length > FOLLOW_UP_FILTERS_MAX) {
    throw new AgentError('agent_upstream_error');
  }

  const filters = rawFilters.map((item) => {
    const filter = obj(item);
    const name = propertyName(filter?.property);
    const filterVal = filterValue(filter?.value);

    if (!filter || !name || filterVal === undefined) {
      throw new AgentError('agent_upstream_error');
    }

    return { property: name, value: filterVal };
  });
  const timeProperty = propertyName(metric.time_property);
  const days = int(source?.observation_days);

  return {
    metric: {
      aggregation,
      compareBefore: timeProperty !== null && bool(metric.compare_before) === true,
      filters,
      label,
      objectTypeId,
      property: aggregation === 'count' ? null : property,
      timeProperty,
    },
    observationDays:
      days !== null && days >= 1 && days <= FOLLOW_UP_OBSERVATION_DAYS_MAX ? days : null,
    observationInterval: oneOf(source?.observation_interval, OBSERVATION_INTERVALS),
    reason: str(source?.reason, FOLLOW_UP_SUGGESTION_REASON_MAX_LENGTH) ?? '',
    targetValue: num(source?.target_value),
  };
}

/** F3·F4 응답 { target } */
export function sanitizeFollowUpStart(value: unknown) {
  return { target: sanitizeFollowUpTarget(obj(value)?.target) };
}

// ─────────────────────────────── SSE 이벤트 ───────────────────────────────

/** 브라우저로 보내는 이벤트 종류(soine 계약). error는 중계가 따로 만든다. */
export const RELAYED_EVENT_TYPES = [
  'snapshot',
  'status',
  'query',
  'action_request',
  'clarification',
  'answer',
  'done',
] as const;
export type RelayedEventType = (typeof RELAYED_EVENT_TYPES)[number];

/** 위쪽 이벤트 하나 → 아래쪽 이벤트 data. 모르는 종류·깨진 data는 null(버린다). */
export function sanitizeEvent(type: string, data: unknown): Obj | null {
  const source = obj(data);

  if (!source) {
    return null;
  }

  switch (type) {
    case 'snapshot':
      return {
        actionRequests: list(source.action_requests, LIST_MAX, sanitizeActionRequest),
        progress: str(source.progress, TEXT_MAX) ?? '',
        status: oneOf(source.status, RUN_STATUSES),
      };
    case 'status':
      return { progress: str(source.progress, TEXT_MAX) ?? '' };
    case 'query':
      return sanitizeQuery(source, true);
    case 'action_request':
      return sanitizeActionRequest(source);
    case 'clarification':
      return sanitizeClarification(source);
    case 'answer':
      return {
        actionRequests: list(source.action_requests, LIST_MAX, sanitizeActionRequest),
        answer: str(source.answer, MARKDOWN_MAX) ?? '',
        clarification: sanitizeClarification(source.clarification),
        messageId: uuid(source.message_id),
        queries: list(source.queries, LIST_MAX, (query) => sanitizeQuery(query, false)),
      };
    case 'done':
      return { status: oneOf(source.status, RUN_STATUSES) ?? 'failed' };
    default:
      return null;
  }
}
