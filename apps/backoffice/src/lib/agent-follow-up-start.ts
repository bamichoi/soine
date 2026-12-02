// 후속 평가 시작 화면 규칙 (docs/design/follow-up-start.md, ADR-0023 3·5·9).
// 폼 검사, 지표 한 줄 요약, 관찰 끝 날짜, AI 값 채우기, 액션 이름 고르기, 멱등 키 수명.
// 순수 모듈: node --test가 바로 읽는다(경로 별칭·값 import 금지, 타입만).
import type {
  AgentJson,
  CreateFollowUpInput,
  FollowUpAggregation,
  FollowUpFilterValue,
  FollowUpObservationInterval,
  MetricObjectType,
  MetricProperty,
  MetricSuggestion,
} from './agent-types';

// ─────────────────────────────── 한도 (백엔드 DTO와 같다) ───────────────────────────────

export const GOAL_MAX = 2000;
export const BACKGROUND_MAX = 4000;
export const METRIC_LABEL_MAX = 100;
export const FILTERS_MAX = 20;
export const FILTER_VALUE_MAX = 200;
export const OBSERVATION_DAYS_MAX = 365;
export const WEEKLY_MIN_DAYS = 7;

export const AGGREGATION_LABELS: Record<FollowUpAggregation, string> = {
  avg: '평균',
  count: '건수',
  sum: '합계',
};

/** 관찰 주기 이름. 상세 화면과 같은 말(디자인 확정: 한 번/매일/매주) */
export const INTERVAL_LABELS: Record<FollowUpObservationInterval, string> = {
  daily: '매일',
  none: '한 번',
  weekly: '매주',
};

// ─────────────────────────────── 액션 이름 ───────────────────────────────

type ActionNameSource = {
  actionLabel?: string | null;
  summary?: string | null;
  actionType?: string | null;
};

/**
 * 결정(액션) 이름: 한글 표시 이름 → 요약 → 액션 이름 순으로 처음 비지 않은 값(ADR-0023 4-3).
 * isCode는 영문 액션 이름으로 떨어졌는지(화면이 고정폭 글꼴로 보인다).
 */
export function followUpActionTitle(source: ActionNameSource | null | undefined): {
  text: string;
  isCode: boolean;
} {
  const label = source?.actionLabel?.trim();

  if (label) {
    return { isCode: false, text: label };
  }

  const summary = source?.summary?.trim();

  if (summary) {
    return { isCode: false, text: summary };
  }

  const type = source?.actionType?.trim();
  return type ? { isCode: true, text: type } : { isCode: false, text: '' };
}

// ─────────────────────────────── 지표 객체 이름 ───────────────────────────────

/** 표시 이름이 없는 이름(테이블·열 이름: 영문 소문자·숫자·밑줄·점, 한글 없음) */
export function isRawName(name: string | null | undefined): boolean {
  return !name || /^[a-z0-9_.]+$/.test(name);
}

export function objectDisplayName(object: MetricObjectType): string {
  return object.label?.trim() || '이름 없는 대상';
}

export function propertyDisplayName(property: MetricProperty): string {
  return property.displayName.trim() || property.name;
}

const NUMERIC_TYPES = new Set([
  'integer',
  'int',
  'long',
  'short',
  'byte',
  'bigint',
  'smallint',
  'double',
  'float',
  'real',
  'decimal',
  'numeric',
  'number',
]);

/** 합계·평균에 쓸 수 있는 숫자 속성 */
export function isNumericProperty(property: MetricProperty): boolean {
  return NUMERIC_TYPES.has(property.baseType.toLowerCase());
}

/** 기준 시각에 쓸 수 있는 날짜·시각 속성 */
export function isTimeProperty(property: MetricProperty): boolean {
  const type = property.baseType.toLowerCase();
  return type === 'date' || type === 'datetime' || type.startsWith('timestamp');
}

export function isBooleanProperty(property: MetricProperty): boolean {
  const type = property.baseType.toLowerCase();
  return type === 'boolean' || type === 'bool';
}

/** select 순서: 표시 이름 있는 것 먼저, 없는 것은 뒤(F2 순서 그대로) */
export function splitByDisplayName<T>(items: T[], nameOf: (item: T) => string | null) {
  return {
    named: items.filter((item) => !isRawName(nameOf(item))),
    raw: items.filter((item) => isRawName(nameOf(item))),
  };
}

// ─────────────────────────────── 폼 값 ───────────────────────────────

export type FilterDraft = {
  id: string;
  property: string;
  /** 입력칸 글자. 참거짓 속성은 'true'·'false' */
  text: string;
  /** AI가 준 null 조건("비어 있음"). 화면에서는 만들지 않는다 */
  isNull: boolean;
};

export type MetricDraft = {
  label: string;
  /** '' = 아직 안 고름 */
  objectTypeId: string;
  aggregation: FollowUpAggregation;
  property: string;
  filters: FilterDraft[];
  /** '' = 없음(지금 값) */
  timeProperty: string;
  compareBefore: boolean;
};

export type StartDraft = {
  goal: string;
  background: string;
  metric: MetricDraft;
  targetValue: string;
  observationDays: string;
  observationInterval: FollowUpObservationInterval;
};

/** AI가 채울 수 있는 칸. 직원이 한 번이라도 고치면 touched(지운 것도 고친 것) */
export type AiField = 'targetValue' | 'observationDays' | 'observationInterval';
export type TouchedFields = Record<AiField, boolean>;

export function emptyMetricDraft(): MetricDraft {
  return {
    aggregation: 'count',
    compareBefore: false,
    filters: [],
    label: '',
    objectTypeId: '',
    property: '',
    timeProperty: '',
  };
}

export function emptyStartDraft(): StartDraft {
  return {
    background: '',
    goal: '',
    metric: emptyMetricDraft(),
    observationDays: '',
    observationInterval: 'none',
    targetValue: '',
  };
}

let filterSeq = 0;

export function newFilterDraft(
  property = '',
  value: FollowUpFilterValue | undefined = '',
): FilterDraft {
  filterSeq += 1;
  return {
    id: `filter-${filterSeq}`,
    isNull: value === null,
    property,
    text: value === null || value === undefined ? '' : String(value),
  };
}

export function findObject(objects: MetricObjectType[], id: string): MetricObjectType | null {
  return objects.find((object) => object.id === id) ?? null;
}

export function findProperty(object: MetricObjectType | null, name: string): MetricProperty | null {
  return object?.properties.find((property) => property.name === name) ?? null;
}

/** 대상을 바꾸면 값 속성·조건·기준 시각을 비운다(다른 객체의 속성이므로) */
export function changeMetricObject(metric: MetricDraft, objectTypeId: string): MetricDraft {
  return {
    ...metric,
    compareBefore: false,
    filters: [],
    objectTypeId,
    property: '',
    timeProperty: '',
  };
}

/** 숫자 칸 글자 → 숫자. 쉼표 허용. 틀리면 NaN */
function toNumber(text: string): number {
  const trimmed = text.trim().replace(/,/g, '');
  return trimmed === '' || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(trimmed)
    ? Number.NaN
    : Number(trimmed);
}

/** 목표값: 비우면 null, 숫자가 아니면 undefined */
export function parseTargetValue(text: string): number | null | undefined {
  if (text.trim() === '') {
    return null;
  }

  const value = toNumber(text);
  return Number.isFinite(value) ? value : undefined;
}

/** 관찰 기간: 정수 1~365가 아니면 null */
export function parseObservationDays(text: string): number | null {
  const trimmed = text.trim();

  if (!/^\d{1,3}$/.test(trimmed)) {
    return null;
  }

  const days = Number(trimmed);
  return days >= 1 && days <= OBSERVATION_DAYS_MAX ? days : null;
}

/** 조건 값 글자 → 보낼 값. 틀리면 undefined */
export function filterValueOf(
  filter: FilterDraft,
  property: MetricProperty | null,
): FollowUpFilterValue | undefined {
  if (filter.isNull) {
    return null;
  }

  if (property && isBooleanProperty(property)) {
    return filter.text === 'true' ? true : filter.text === 'false' ? false : undefined;
  }

  if (property && isNumericProperty(property)) {
    const value = toNumber(filter.text);
    return Number.isFinite(value) ? value : undefined;
  }

  return filter.text.trim() !== '' && filter.text.length <= FILTER_VALUE_MAX
    ? filter.text
    : undefined;
}

// ─────────────────────────────── 지표 한 줄 요약 ───────────────────────────────

type SummaryParts = {
  objectName: string;
  aggregation: FollowUpAggregation;
  propertyName: string | null;
  filters: { name: string; value: string }[];
  timeName: string | null;
  compareBefore: boolean;
};

/** 조건 값 표시: 참값 "예", 거짓 "아니오", null "비어 있음" */
export function formatFilterValue(value: FollowUpFilterValue): string {
  if (value === null) {
    return '비어 있음';
  }

  if (typeof value === 'boolean') {
    return value ? '예' : '아니오';
  }

  return typeof value === 'number' ? value.toLocaleString('ko-KR') : value;
}

/** `{대상}{세는 말} · {조건} · {기준} · 실행 전과 비교` (디자인 4-4-1) */
export function summaryFromParts(parts: SummaryParts): string {
  const head =
    parts.aggregation === 'count'
      ? `${parts.objectName} 건수`
      : `${parts.objectName} ${parts.propertyName ?? ''} ${AGGREGATION_LABELS[parts.aggregation]}`.replace(
          /\s+/g,
          ' ',
        );
  const pieces = [head];

  if (parts.filters.length > 0 && parts.filters.length <= 2) {
    pieces.push(parts.filters.map((filter) => `${filter.name} = ${filter.value}`).join(', '));
  } else if (parts.filters.length > 2) {
    pieces.push(`조건 ${parts.filters.length}개`);
  }

  pieces.push(parts.timeName ? `${parts.timeName} 기준` : '지금 값');

  if (parts.compareBefore && parts.timeName) {
    pieces.push('실행 전과 비교');
  }

  return pieces.join(' · ');
}

/** 폼 지표의 한 줄 요약. 대상을 아직 안 골랐거나 F2에 없으면 null */
export function metricSummaryText(metric: MetricDraft, objects: MetricObjectType[]): string | null {
  const object = findObject(objects, metric.objectTypeId);

  if (!object) {
    return null;
  }

  const nameOf = (name: string) => {
    const property = findProperty(object, name);
    return property ? propertyDisplayName(property) : name;
  };

  return summaryFromParts({
    aggregation: metric.aggregation,
    compareBefore: metric.compareBefore,
    filters: metric.filters
      .filter((filter) => filter.property)
      .map((filter) => {
        const property = findProperty(object, filter.property);
        const value = filterValueOf(filter, property);
        return {
          name: nameOf(filter.property),
          value: value === undefined ? filter.text : formatFilterValue(value),
        };
      }),
    objectName: objectDisplayName(object),
    propertyName:
      metric.aggregation === 'count' || !metric.property ? null : nameOf(metric.property),
    timeName: metric.timeProperty ? nameOf(metric.timeProperty) : null,
  });
}

function isJsonObject(value: AgentJson | undefined): value is { [key: string]: AgentJson } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 상세(target.metric)의 지표 이름과 한 줄 요약. metric.object는 표시 이름이라 F2에서 같은 이름의 대상을 찾아
 * 속성 표시 이름을 쓴다. F2가 없거나 맞는 대상이 없으면 요약은 null(이름만 보인다).
 */
export function detailMetricView(
  metric: AgentJson,
  objects: MetricObjectType[] | null,
): { label: string; summary: string | null } | null {
  if (!isJsonObject(metric)) {
    return null;
  }

  const label = typeof metric.label === 'string' ? metric.label : '';
  const objectName = typeof metric.object === 'string' ? metric.object : '';
  const aggregation =
    metric.aggregation === 'count' || metric.aggregation === 'sum' || metric.aggregation === 'avg'
      ? metric.aggregation
      : null;
  const object =
    objects?.find(
      (item) =>
        objectName !== '' && (item.label === objectName || objectDisplayName(item) === objectName),
    ) ?? null;

  if (!object || !aggregation) {
    return label ? { label, summary: null } : null;
  }

  const nameOf = (value: AgentJson | undefined) => {
    if (typeof value !== 'string' || value === '') {
      return null;
    }

    const property = findProperty(object, value);
    return property ? propertyDisplayName(property) : value;
  };
  const filters = Array.isArray(metric.filters) ? metric.filters : [];

  return {
    label: label || objectDisplayName(object),
    summary: summaryFromParts({
      aggregation,
      compareBefore: metric.compare_before === true,
      filters: filters.filter(isJsonObject).map((filter) => {
        const value = filter.value;
        return {
          name: nameOf(filter.property) ?? '',
          value:
            value === null ||
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean'
              ? formatFilterValue(value)
              : '',
        };
      }),
      objectName,
      propertyName: nameOf(metric.property),
      timeName: nameOf(metric.time_property),
    }),
  };
}

// ─────────────────────────────── 관찰 끝 날짜 ───────────────────────────────

const endDateFormat = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  month: 'numeric',
  timeZone: 'Asia/Seoul',
  year: 'numeric',
});

/** 관찰 끝 = 액션 실행 시각 + 기간(일). 실행 시각이나 기간이 없으면 null */
export function observationEnd(
  executedAt: string | null | undefined,
  days: number | null,
): Date | null {
  if (!executedAt || days === null) {
    return null;
  }

  const start = new Date(executedAt);
  return Number.isNaN(start.getTime()) ? null : new Date(start.getTime() + days * 86_400_000);
}

/** '2026. 12. 31.' */
export function formatEndDate(date: Date): string {
  return endDateFormat.format(date);
}

// ─────────────────────────────── 검사 ───────────────────────────────

export type StartErrors = {
  goal?: string;
  background?: string;
  label?: string;
  targetValue?: string;
  observationDays?: string;
  /** 조건 id → 문구(빈 값 제외: 빈 값은 빠진 칸으로 센다) */
  filters: Record<string, string>;
};

function lengthText(max: number): string {
  return `${max.toLocaleString('ko-KR')}자까지 적을 수 있어요.`;
}

function daysError(draft: StartDraft): string | undefined {
  if (draft.observationDays.trim() === '') {
    return undefined;
  }

  const days = parseObservationDays(draft.observationDays);

  if (days === null) {
    return '1~365일로 적어 주세요.';
  }

  return draft.observationInterval === 'weekly' && days < WEEKLY_MIN_DAYS
    ? '매주로 보려면 7일 이상으로 해 주세요.'
    : undefined;
}

/** 조건 값 형식 오류. 빈 값·null 조건은 빠진 칸으로 세므로 여기서는 보지 않는다 */
function filterError(filter: FilterDraft, object: MetricObjectType | null): string | undefined {
  if (filter.isNull || filter.text.trim() === '') {
    return undefined;
  }

  const property = findProperty(object, filter.property);

  if (property && isNumericProperty(property) && filterValueOf(filter, property) === undefined) {
    return '숫자로 적어 주세요.';
  }

  return filter.text.length > FILTER_VALUE_MAX ? lengthText(FILTER_VALUE_MAX) : undefined;
}

function tooLong(value: string, max: number): string | undefined {
  return value.trim().length > max ? lengthText(max) : undefined;
}

export function validateStartDraft(draft: StartDraft, objects: MetricObjectType[]): StartErrors {
  const object = findObject(objects, draft.metric.objectTypeId);
  const filters: Record<string, string> = {};

  for (const filter of draft.metric.filters) {
    const error = filterError(filter, object);

    if (error) {
      filters[filter.id] = error;
    }
  }

  const errors: StartErrors = {
    background: tooLong(draft.background, BACKGROUND_MAX),
    filters,
    goal: tooLong(draft.goal, GOAL_MAX),
    label: tooLong(draft.metric.label, METRIC_LABEL_MAX),
    observationDays: daysError(draft),
    targetValue:
      parseTargetValue(draft.targetValue) === undefined ? '숫자로 적어 주세요.' : undefined,
  };

  return errors;
}

export function hasErrors(errors: StartErrors): boolean {
  return (
    Object.keys(errors.filters).length > 0 ||
    Object.entries(errors).some(([key, value]) => key !== 'filters' && value !== undefined)
  );
}

/** 아직 채우지 않은 칸 이름(디자인 4-6 순서) */
export function missingFields(draft: StartDraft): string[] {
  const missing: string[] = [];
  const { metric } = draft;

  if (draft.goal.trim() === '') {
    missing.push('목표');
  }

  if (draft.background.trim() === '') {
    missing.push('실행 배경');
  }

  if (metric.objectTypeId === '') {
    missing.push('지표');
  }

  if (metric.label.trim() === '') {
    missing.push('지표 이름');
  }

  if (metric.objectTypeId !== '' && metric.aggregation !== 'count' && metric.property === '') {
    missing.push('값 속성');
  }

  if (
    metric.filters.some(
      (filter) => filter.property === '' || (!filter.isNull && filter.text.trim() === ''),
    )
  ) {
    missing.push('조건 값');
  }

  if (draft.observationDays.trim() === '') {
    missing.push('관찰 기간');
  }

  return missing;
}

/** 받침이 있으면 '을', 없으면 '를' */
function objectParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0 ? '을' : '를';
}

/** "목표, 실행 배경을 채워 주세요." / "목표, 실행 배경 외 2개를 채워 주세요." */
export function missingFieldsText(names: string[]): string {
  if (names.length === 0) {
    return '';
  }

  const head = names.slice(0, 2).join(', ');
  const phrase = names.length > 2 ? `${head} 외 ${names.length - 2}개` : head;
  return `${phrase}${objectParticle(phrase)} 채워 주세요.`;
}

/** 글자 수 표시: 한도의 90%를 넘을 때만 */
export function characterCount(value: string, max: number) {
  const length = value.trim().length;
  return {
    over: length > max,
    show: length > max * 0.9,
    text: `${length.toLocaleString('ko-KR')} / ${max.toLocaleString('ko-KR')}`,
  };
}

/** F3 본문. 빠진 칸·오류가 있으면 null */
export function buildCreateInput(
  draft: StartDraft,
  actionLogId: string,
  objects: MetricObjectType[],
): CreateFollowUpInput | null {
  if (missingFields(draft).length > 0 || hasErrors(validateStartDraft(draft, objects))) {
    return null;
  }

  const object = findObject(objects, draft.metric.objectTypeId);
  const days = parseObservationDays(draft.observationDays);
  const targetValue = parseTargetValue(draft.targetValue);
  const filters = draft.metric.filters.map((filter) => ({
    property: filter.property,
    value: filterValueOf(filter, findProperty(object, filter.property)),
  }));

  if (
    !object ||
    days === null ||
    targetValue === undefined ||
    filters.some((f) => f.value === undefined)
  ) {
    return null;
  }

  const { metric } = draft;

  return {
    actionLogId,
    background: draft.background.trim(),
    goal: draft.goal.trim(),
    metric: {
      aggregation: metric.aggregation,
      compareBefore: metric.timeProperty !== '' && metric.compareBefore,
      filters: filters as { property: string; value: FollowUpFilterValue }[],
      label: metric.label.trim(),
      objectTypeId: metric.objectTypeId,
      property: metric.aggregation === 'count' ? null : metric.property,
      timeProperty: metric.timeProperty || null,
    },
    observationDays: days,
    observationInterval: draft.observationInterval,
    targetValue,
  };
}

// ─────────────────────────────── AI 값 채우기 ───────────────────────────────

/** AI 지표가 F2 목록과 맞는지(대상·속성이 있고, 합계·평균은 숫자, 기준 시각은 날짜·시각) */
function suggestionMatches(
  metric: MetricSuggestion['metric'],
  object: MetricObjectType | null,
): object is MetricObjectType {
  if (!object) {
    return false;
  }

  const property = metric.property ? findProperty(object, metric.property) : null;
  const time = metric.timeProperty ? findProperty(object, metric.timeProperty) : null;
  const valueOk =
    metric.aggregation === 'count' || (property !== null && isNumericProperty(property));
  const timeOk = metric.timeProperty === null || (time !== null && isTimeProperty(time));
  const filtersOk = metric.filters.every((filter) => findProperty(object, filter.property));

  return valueOk && timeOk && filtersOk;
}

function metricDraftFrom(metric: MetricSuggestion['metric']): MetricDraft {
  return {
    aggregation: metric.aggregation,
    compareBefore: metric.timeProperty !== null && metric.compareBefore,
    filters: metric.filters.map((filter) => newFilterDraft(filter.property, filter.value)),
    label: metric.label.slice(0, METRIC_LABEL_MAX),
    objectTypeId: metric.objectTypeId,
    property: metric.aggregation === 'count' ? '' : (metric.property ?? ''),
    timeProperty: metric.timeProperty ?? '',
  };
}

/** AI가 비워 둔(null) 칸의 빈 값. 관찰 주기는 기본값(한 번) */
const CLEARED: Pick<StartDraft, AiField> = {
  observationDays: '',
  observationInterval: 'none',
  targetValue: '',
};

/**
 * 자동 생성 결과를 폼에 넣는다(ADR-0023 9). 지표는 늘 새 값으로 바꾼다. 목표값·기간·주기는 직원이 아직
 * 고치지 않은 칸만 바꾸고, AI 값이 null이면 그 칸을 비운다(단델리온 확정, 2026-12-02). 직원이 고친 칸은
 * 그대로 둔다. AI 지표가 F2 목록과 맞지 않으면(없는 객체·속성, 숫자 아닌 속성에 합계·평균,
 * 날짜 아닌 기준 시각) null(422처럼 안내). aiFields는 AI 값으로 채운 칸(AI 태그).
 */
export function applySuggestion(
  draft: StartDraft,
  touched: TouchedFields,
  suggestion: MetricSuggestion,
  objects: MetricObjectType[],
): { draft: StartDraft; aiFields: AiField[] } | null {
  if (!suggestionMatches(suggestion.metric, findObject(objects, suggestion.metric.objectTypeId))) {
    return null;
  }

  const suggested: Pick<StartDraft, AiField> = {
    observationDays: suggestion.observationDays === null ? '' : String(suggestion.observationDays),
    observationInterval: suggestion.observationInterval ?? CLEARED.observationInterval,
    targetValue: suggestion.targetValue === null ? '' : String(suggestion.targetValue),
  };
  const filled: Record<AiField, boolean> = {
    observationDays: suggestion.observationDays !== null,
    observationInterval: suggestion.observationInterval !== null,
    targetValue: suggestion.targetValue !== null,
  };
  const open = (['targetValue', 'observationDays', 'observationInterval'] as const).filter(
    (field) => !touched[field],
  );
  const next: StartDraft = { ...draft, metric: metricDraftFrom(suggestion.metric) };

  for (const field of open) {
    Object.assign(next, { [field]: suggested[field] });
  }

  return { aiFields: open.filter((field) => filled[field]), draft: next };
}

// ─────────────────────────────── 멱등 키 수명 (ADR-0023 5) ───────────────────────────────

/**
 * 응답 뒤 멱등 키를 둘지. 네트워크 오류(0)·5xx·429·409 request_in_progress는 같은 키로 다시 보낸다.
 * 확정 응답(2xx, 400, 404, 409, 422 등)은 키를 버린다. 폼 값을 고치면 부르는 쪽이 따로 버린다.
 */
export function keepIdempotencyKey(status: number, code: string | null): boolean {
  return (
    status === 0 ||
    status >= 500 ||
    status === 429 ||
    (status === 409 && code === 'request_in_progress')
  );
}
