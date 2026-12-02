// 에이전트·후속 평가 브라우저 계약 타입 (packages/api-contract/openapi.yaml `/admin/{service}/agent/*`,
// `/admin/{service}/follow-ups*`, ADR-0021). 백엔드가 허용 필드만 camelCase로 다시 만들어 준다.
// 이 파일은 타입만 둔다(테스트가 node로 바로 읽는 순수 모듈들이 같이 쓴다).

export type AgentJson =
  | null
  | boolean
  | number
  | string
  | AgentJson[]
  | { [key: string]: AgentJson };

export type AgentRunStatus = 'queued' | 'running' | 'completed' | 'failed';

export type AgentActionRequestStatus = 'pending' | 'completed' | 'rejected';

export type AgentActionTarget = { object: string; key: string; label: string };

export type AgentActionChange = { field: string; before?: AgentJson; after: AgentJson };

/** 승인 카드 (AgentActionRequest) */
export type AgentActionRequest = {
  id: string;
  actionName: string;
  source: 'direct' | 'recommendation' | null;
  recommendation: string;
  parameters: AgentJson;
  target: AgentActionTarget | null;
  changes: AgentActionChange[];
  irreversible: boolean;
  status: AgentActionRequestStatus | null;
  resultSummary: string | null;
  error: string | null;
  createdAt: string | null;
  completedAt: string | null;
};

export type AgentClarification = { question: string; options: string[] };

export type AgentQueryCell = string | number | boolean | null;

export type AgentQuery = {
  queryId: string;
  purpose: string;
  columns: string[];
  rowCount: number | null;
  hasMore: boolean;
  /** SSE query 이벤트에만 온다(대화 상세에는 없음) */
  rows?: AgentQueryCell[][];
  truncated?: boolean;
};

export type AgentConversationSummary = {
  id: string;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastRunStatus: AgentRunStatus | null;
};

export type AgentConversationList = {
  items: AgentConversationSummary[];
  nextCursor: string | null;
};

export type AgentMessage = {
  id: string;
  seq: number | null;
  role: 'user' | 'assistant' | null;
  content: string;
  createdAt: string | null;
  runId: string | null;
  actorName: string | null;
  kind: 'answer' | 'clarification' | 'action_result' | null;
  clarification: AgentClarification | null;
  queries: AgentQuery[];
  actionRequests: AgentActionRequest[];
};

export type AgentConversationDetail = {
  conversation: AgentConversationSummary | null;
  messages: AgentMessage[];
};

export type AgentRunStarted = { id: string | null; status: AgentRunStatus | null };

export type AgentCreateConversationResponse = {
  conversation: { id: string | null; title: string; createdAt: string | null };
  run: AgentRunStarted;
  message: { id: string | null; seq: number | null };
};

export type AgentAddMessageResponse = {
  run: AgentRunStarted;
  message: { id: string | null; seq: number | null };
};

export type AgentDecisionResponse = {
  id: string | null;
  status: AgentActionRequestStatus | null;
  /** 승인만. 실행 실패도 200 + error */
  error?: string | null;
  summary?: string | null;
  target: AgentActionTarget | null;
  changes: AgentActionChange[];
  irreversible: boolean;
};

export type AgentCancelResponse = {
  id: string | null;
  status: AgentRunStatus | null;
  error: string | null;
};

/** SSE error 이벤트 code (AgentStreamError) */
export type AgentStreamErrorCode =
  | 'agent_failed'
  | 'stream_closed'
  | 'agent_auth_failed'
  | 'stream_replaced'
  | 'event_too_large';

/** 스트림 이벤트 (브라우저가 받는 것만) */
export type AgentStreamEvent =
  | {
      type: 'snapshot';
      data: {
        status: AgentRunStatus | null;
        progress: string;
        actionRequests: AgentActionRequest[];
      };
    }
  | { type: 'status'; data: { progress: string } }
  | { type: 'query'; data: AgentQuery }
  | { type: 'action_request'; data: AgentActionRequest }
  | { type: 'clarification'; data: AgentClarification }
  | {
      type: 'answer';
      data: {
        messageId: string | null;
        answer: string;
        clarification: AgentClarification | null;
        actionRequests: AgentActionRequest[];
        queries: AgentQuery[];
      };
    }
  | { type: 'done'; data: { status: AgentRunStatus } }
  | {
      type: 'error';
      data: { code: AgentStreamErrorCode | string; message: string; reconnect: boolean };
    };

// ─────────────────────────────── 후속 평가 ───────────────────────────────

export type FollowUpStatus = 'registered' | 'observing' | 'evaluating' | 'completed' | 'failed';

export type FollowUpSummary = {
  id: string;
  status: FollowUpStatus | null;
  goal: string;
  metricSummary: string;
  observeDays: number | null;
  observeUntil: string | null;
  action: {
    type: string;
    /** 액션 한글 표시 이름(단델리온 필드 확정 전이면 null, ADR-0023 4-3) */
    actionLabel: string | null;
    summary: string | null;
    executedAt: string | null;
    actorName: string | null;
  } | null;
  evaluatedAt: string | null;
};

export type FollowUpList = { items: FollowUpSummary[]; nextCursor: string | null };

export type FollowUpObservationInterval = 'none' | 'daily' | 'weekly';

/** 평가 대상(상세·시작 응답 공통). 단델리온 액션 로그 id는 없다. */
export type FollowUpTarget = {
  id: string | null;
  goal: string;
  background: string | null;
  /** 단델리온 지표 {label, object(표시 이름), aggregation, property, filters, time_property, compare_before} */
  metric: AgentJson;
  targetValue: number | null;
  observationDays: number | null;
  observationInterval: FollowUpObservationInterval | null;
  baseline: number | null;
  status: string | null;
  observeUntil: string | null;
  error: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type FollowUpDetail = {
  target: FollowUpTarget;
  actionLog: {
    actionLabel: string | null;
    actionType: string;
    executedAt: string | null;
    parameters: AgentJson;
    affectedObjects: AgentJson;
    summary: string | null;
    keyDecision: boolean | null;
    actorName: string | null;
    actorKind: 'account' | 'external' | 'system' | null;
  } | null;
  observations: { observedAt: string | null; value: number | null }[];
  result: {
    evaluatedAt: string | null;
    data: AgentJson;
    factors: AgentJson;
    briefing: string | null;
    verdict: string | null;
  } | null;
};

/** GET /agent/me 중 화면이 쓰는 것 */
export type AgentMe = { scopes: string[] };

// ─────────────────────────────── 후속 평가 시작 (ADR-0023) ───────────────────────────────

/** F1 후보. actionLogId는 단델리온 액션 로그 id(이 응답에만 온다) */
export type FollowUpCandidate = {
  actionLogId: string;
  actionType: string;
  actionLabel: string | null;
  summary: string | null;
  executedAt: string | null;
};

export type FollowUpCandidateList = { items: FollowUpCandidate[] };

export type MetricProperty = {
  name: string;
  displayName: string;
  description: string;
  baseType: string;
};

export type MetricObjectType = {
  id: string;
  /** 표시 이름. 없으면 null이거나 테이블 이름 */
  label: string | null;
  properties: MetricProperty[];
};

export type MetricObjects = { objectTypes: MetricObjectType[] };

export type FollowUpAggregation = 'count' | 'sum' | 'avg';

export type FollowUpFilterValue = string | number | boolean | null;

export type FollowUpMetricInput = {
  label: string;
  objectTypeId: string;
  aggregation: FollowUpAggregation;
  property: string | null;
  filters: { property: string; value: FollowUpFilterValue }[];
  timeProperty: string | null;
  compareBefore: boolean;
};

/** F3 본문 */
export type CreateFollowUpInput = {
  actionLogId: string;
  goal: string;
  background: string;
  metric: FollowUpMetricInput;
  targetValue: number | null;
  observationDays: number;
  observationInterval: FollowUpObservationInterval;
};

/** F5 본문 */
export type MetricSuggestionInput = { actionLogId: string; goal: string; background: string };

/** F5 응답 */
export type MetricSuggestion = {
  metric: FollowUpMetricInput;
  targetValue: number | null;
  observationDays: number | null;
  observationInterval: FollowUpObservationInterval | null;
  reason: string;
};

/** F3·F4 응답 */
export type FollowUpStartResponse = { target: FollowUpTarget };
