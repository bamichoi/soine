// biome-ignore-all lint/style/useNamingConvention: 단델리온 지표 필드(snake_case)를 그대로 쓴다.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  FOLLOW_UP_IN_PROGRESS_TEXT,
  FOLLOW_UP_INVALID_TEXT,
  FOLLOW_UP_MISMATCH_TEXT,
  FOLLOW_UP_SEND_FAILED_TEXT,
  FOLLOW_UP_WRITE_DISABLED_TEXT,
  followUpLoadFailure,
  followUpSubmitOutcome,
  SUGGESTION_FAILED_TEXT,
  SUGGESTION_INVALID_TEXT,
  SUGGESTION_QUOTA_TEXT,
  suggestionOutcome,
} from './agent-errors.ts';
import {
  applySuggestion,
  buildCreateInput,
  changeMetricObject,
  characterCount,
  detailMetricView,
  emptyStartDraft,
  followUpActionTitle,
  formatEndDate,
  isRawName,
  keepIdempotencyKey,
  metricSummaryText,
  missingFields,
  missingFieldsText,
  newFilterDraft,
  observationEnd,
  type StartDraft,
  validateStartDraft,
} from './agent-follow-up-start.ts';
import type { MetricObjectType, MetricSuggestion } from './agent-types.ts';

const OBJECT_ID = '55555555-5555-4555-8555-555555555555';
const OTHER_ID = '66666666-6666-4666-8666-666666666666';
const ACTION_LOG_ID = '44444444-4444-4444-8444-444444444444';

const OBJECTS: MetricObjectType[] = [
  {
    id: OBJECT_ID,
    label: '예약',
    properties: [
      { baseType: 'decimal', description: '', displayName: '결제 금액', name: 'amount' },
      { baseType: 'string', description: '', displayName: '요일 구분', name: 'weekday_kind' },
      { baseType: 'date', description: '', displayName: '예약일', name: 'reserved_on' },
      { baseType: 'boolean', description: '', displayName: '결제함', name: 'paid' },
      { baseType: 'integer', description: '', displayName: '', name: 'guest_count' },
    ],
  },
  { id: OTHER_ID, label: 'reservation_payments', properties: [] },
];

function filledDraft(overrides: Partial<StartDraft> = {}): StartDraft {
  return {
    ...emptyStartDraft(),
    background: '주말 예약이 줄었다',
    goal: '주말 예약을 늘린다',
    metric: {
      aggregation: 'count',
      compareBefore: true,
      filters: [newFilterDraft('weekday_kind', '주말')],
      label: '주말 예약 건수',
      objectTypeId: OBJECT_ID,
      property: '',
      timeProperty: 'reserved_on',
    },
    observationDays: '30',
    ...overrides,
  };
}

const suggestion = (overrides: Partial<MetricSuggestion> = {}): MetricSuggestion => ({
  metric: {
    aggregation: 'sum',
    compareBefore: true,
    filters: [{ property: 'paid', value: true }],
    label: '결제 금액 합계',
    objectTypeId: OBJECT_ID,
    property: 'amount',
    timeProperty: 'reserved_on',
  },
  observationDays: 14,
  observationInterval: 'daily',
  reason: '목표가 매출이라서',
  targetValue: 500000,
  ...overrides,
});

describe('액션 이름 고르기', () => {
  test('한글 표시 이름 → 요약 → 액션 이름 순', () => {
    assert.deepEqual(
      followUpActionTitle({ actionLabel: '가격 내리기', actionType: 'lower', summary: '요약' }),
      { isCode: false, text: '가격 내리기' },
    );
    assert.deepEqual(
      followUpActionTitle({ actionLabel: ' ', actionType: 'lower', summary: '요약' }),
      {
        isCode: false,
        text: '요약',
      },
    );
    assert.deepEqual(
      followUpActionTitle({ actionLabel: null, actionType: 'lower', summary: null }),
      {
        isCode: true,
        text: 'lower',
      },
    );
    assert.deepEqual(followUpActionTitle(null), { isCode: false, text: '' });
  });
});

describe('지표 한 줄 요약', () => {
  test('건수·조건·기준·비교', () => {
    assert.equal(
      metricSummaryText(filledDraft().metric, OBJECTS),
      '예약 건수 · 요일 구분 = 주말 · 예약일 기준 · 실행 전과 비교',
    );
  });

  test('합계, 조건 3개 이상, 기준 없음, 참거짓·null 표시', () => {
    const metric = {
      ...filledDraft().metric,
      aggregation: 'sum' as const,
      compareBefore: false,
      filters: [newFilterDraft('paid', true), newFilterDraft('weekday_kind', null)],
      property: 'amount',
      timeProperty: '',
    };
    assert.equal(
      metricSummaryText(metric, OBJECTS),
      '예약 결제 금액 합계 · 결제함 = 예, 요일 구분 = 비어 있음 · 지금 값',
    );
    metric.filters.push(newFilterDraft('guest_count', 2));
    assert.equal(metricSummaryText(metric, OBJECTS), '예약 결제 금액 합계 · 조건 3개 · 지금 값');
  });

  test('대상을 안 골랐으면 null', () => {
    assert.equal(metricSummaryText(emptyStartDraft().metric, OBJECTS), null);
  });

  test('상세 지표는 표시 이름으로 대상을 찾고, 못 찾으면 이름만', () => {
    const metric = {
      aggregation: 'avg',
      compare_before: false,
      filters: [{ property: 'paid', value: false }],
      label: '평균 금액',
      object: '예약',
      property: 'amount',
      time_property: null,
    };
    assert.deepEqual(detailMetricView(metric, OBJECTS), {
      label: '평균 금액',
      summary: '예약 결제 금액 평균 · 결제함 = 아니오 · 지금 값',
    });
    assert.deepEqual(detailMetricView(metric, null), { label: '평균 금액', summary: null });
    assert.deepEqual(detailMetricView({ ...metric, object: '없음' }, OBJECTS), {
      label: '평균 금액',
      summary: null,
    });
    assert.equal(detailMetricView(null, OBJECTS), null);
  });

  test('표시 이름 없음 판별', () => {
    assert.equal(isRawName('reservation_payments'), true);
    assert.equal(isRawName('예약'), false);
    assert.equal(isRawName(null), true);
  });
});

describe('관찰 끝 날짜', () => {
  test('실행 시각 + 기간', () => {
    const end = observationEnd('2026-12-01T05:40:00Z', 30);
    assert.ok(end);
    assert.equal(formatEndDate(end), '2026. 12. 31.');
  });

  test('실행 시각·기간이 없으면 null', () => {
    assert.equal(observationEnd(null, 30), null);
    assert.equal(observationEnd('2026-12-01T05:40:00Z', null), null);
  });
});

describe('폼 검사', () => {
  test('빠진 칸 이름과 문구', () => {
    assert.deepEqual(missingFields(emptyStartDraft()), [
      '목표',
      '실행 배경',
      '지표',
      '지표 이름',
      '관찰 기간',
    ]);
    assert.equal(missingFieldsText(['목표', '실행 배경']), '목표, 실행 배경을 채워 주세요.');
    assert.equal(missingFieldsText(['지표']), '지표를 채워 주세요.');
    assert.equal(
      missingFieldsText(['목표', '실행 배경', '지표', '관찰 기간']),
      '목표, 실행 배경 외 2개를 채워 주세요.',
    );
    assert.equal(missingFieldsText([]), '');
  });

  test('합계에 값 속성 없음, 빈 조건 값', () => {
    const draft = filledDraft();
    draft.metric = { ...draft.metric, aggregation: 'sum', filters: [newFilterDraft('paid', '')] };
    assert.deepEqual(missingFields(draft), ['값 속성', '조건 값']);
  });

  test('기간 1~365, 매주 7일 이상, 목표값 숫자, 글자 수', () => {
    assert.equal(
      validateStartDraft(filledDraft({ observationDays: '0' }), OBJECTS).observationDays,
      '1~365일로 적어 주세요.',
    );
    assert.equal(
      validateStartDraft(filledDraft({ observationDays: '366' }), OBJECTS).observationDays,
      '1~365일로 적어 주세요.',
    );
    assert.equal(
      validateStartDraft(
        filledDraft({ observationDays: '6', observationInterval: 'weekly' }),
        OBJECTS,
      ).observationDays,
      '매주로 보려면 7일 이상으로 해 주세요.',
    );
    assert.equal(
      validateStartDraft(filledDraft({ targetValue: '많이' }), OBJECTS).targetValue,
      '숫자로 적어 주세요.',
    );
    assert.equal(
      validateStartDraft(filledDraft({ goal: 'x'.repeat(2001) }), OBJECTS).goal,
      '2,000자까지 적을 수 있어요.',
    );
    assert.deepEqual(characterCount('x'.repeat(1850), 2000), {
      over: false,
      show: true,
      text: '1,850 / 2,000',
    });
    assert.equal(characterCount('x'.repeat(100), 2000).show, false);
  });

  test('본문은 다듬어서 만들고, 빠진 칸이 있으면 null', () => {
    const input = buildCreateInput(
      filledDraft({ goal: '  목표  ', targetValue: '1,200' }),
      ACTION_LOG_ID,
      OBJECTS,
    );
    assert.deepEqual(input, {
      actionLogId: ACTION_LOG_ID,
      background: '주말 예약이 줄었다',
      goal: '목표',
      metric: {
        aggregation: 'count',
        compareBefore: true,
        filters: [{ property: 'weekday_kind', value: '주말' }],
        label: '주말 예약 건수',
        objectTypeId: OBJECT_ID,
        property: null,
        timeProperty: 'reserved_on',
      },
      observationDays: 30,
      observationInterval: 'none',
      targetValue: 1200,
    });
    assert.equal(
      buildCreateInput(filledDraft({ observationDays: '' }), ACTION_LOG_ID, OBJECTS),
      null,
    );
  });

  test('숫자·참거짓 조건은 그 형식으로 보낸다', () => {
    const draft = filledDraft();
    draft.metric.filters = [newFilterDraft('guest_count', '3'), newFilterDraft('paid', 'false')];
    assert.deepEqual(buildCreateInput(draft, ACTION_LOG_ID, OBJECTS)?.metric.filters, [
      { property: 'guest_count', value: 3 },
      { property: 'paid', value: false },
    ]);
  });

  test('대상을 바꾸면 속성·조건·기준 시각을 비운다', () => {
    const metric = changeMetricObject({ ...filledDraft().metric, property: 'amount' }, OTHER_ID);
    assert.equal(metric.objectTypeId, OTHER_ID);
    assert.equal(metric.property, '');
    assert.deepEqual(metric.filters, []);
    assert.equal(metric.timeProperty, '');
    assert.equal(metric.compareBefore, false);
  });
});

describe('AI 값 채우기', () => {
  const untouched = { observationDays: false, observationInterval: false, targetValue: false };

  test('지표는 바꾸고 안 고친 칸만 채운다', () => {
    const result = applySuggestion(
      filledDraft({ observationDays: '60' }),
      { ...untouched, observationDays: true },
      suggestion(),
      OBJECTS,
    );
    assert.ok(result);
    assert.equal(result.draft.metric.label, '결제 금액 합계');
    assert.equal(result.draft.metric.property, 'amount');
    assert.equal(result.draft.metric.filters[0].text, 'true');
    assert.equal(result.draft.observationDays, '60');
    assert.equal(result.draft.targetValue, '500000');
    assert.equal(result.draft.observationInterval, 'daily');
    assert.deepEqual(result.aiFields, ['targetValue', 'observationInterval']);
  });

  test('AI 값이 null이면 안 고친 칸은 비우고, 고친 칸은 그대로', () => {
    const result = applySuggestion(
      filledDraft({ observationInterval: 'weekly', targetValue: '10' }),
      { ...untouched, targetValue: true },
      suggestion({ observationDays: null, observationInterval: null, targetValue: null }),
      OBJECTS,
    );
    assert.equal(result?.draft.targetValue, '10');
    assert.equal(result?.draft.observationDays, '');
    assert.equal(result?.draft.observationInterval, 'none');
    assert.deepEqual(result?.aiFields, []);
  });

  test('단델리온 확정 예시: 건수·조건·기준 시각·비교, 목표값 20·30일·매주', () => {
    const objects: MetricObjectType[] = [
      {
        id: OBJECT_ID,
        label: '예약',
        properties: [
          { baseType: 'string', description: '', displayName: '세트 이름', name: 'set_name' },
          { baseType: 'timestamp', description: '', displayName: '예약 시각', name: 'reserved_at' },
        ],
      },
    ];
    const result = applySuggestion(
      emptyStartDraft(),
      untouched,
      {
        metric: {
          aggregation: 'count',
          compareBefore: true,
          filters: [{ property: 'set_name', value: '모던돌상' }],
          label: '모던돌상 예약 건수',
          objectTypeId: OBJECT_ID,
          property: null,
          timeProperty: 'reserved_at',
        },
        observationDays: 30,
        observationInterval: 'weekly',
        reason: '이유',
        targetValue: 20,
      },
      objects,
    );
    assert.ok(result);
    assert.equal(
      metricSummaryText(result.draft.metric, objects),
      '예약 건수 · 세트 이름 = 모던돌상 · 예약 시각 기준 · 실행 전과 비교',
    );
    assert.equal(result.draft.targetValue, '20');
    assert.equal(result.draft.observationDays, '30');
    assert.equal(result.draft.observationInterval, 'weekly');
    assert.deepEqual(result.aiFields, ['targetValue', 'observationDays', 'observationInterval']);
  });

  test('F2 목록과 안 맞으면 null', () => {
    const base = suggestion();
    const cases: MetricSuggestion[] = [
      { ...base, metric: { ...base.metric, objectTypeId: '77777777-7777-4777-8777-777777777777' } },
      { ...base, metric: { ...base.metric, property: 'weekday_kind' } },
      { ...base, metric: { ...base.metric, property: 'nope' } },
      { ...base, metric: { ...base.metric, filters: [{ property: 'nope', value: 1 }] } },
      { ...base, metric: { ...base.metric, timeProperty: 'amount' } },
    ];

    for (const item of cases) {
      assert.equal(applySuggestion(filledDraft(), untouched, item, OBJECTS), null);
    }
  });
});

describe('멱등 키 수명', () => {
  test('네트워크·5xx·429·처리 중은 같은 키, 확정 응답은 버림', () => {
    assert.equal(keepIdempotencyKey(0, null), true);
    assert.equal(keepIdempotencyKey(502, 'agent_upstream_error'), true);
    assert.equal(keepIdempotencyKey(504, 'agent_timeout'), true);
    assert.equal(keepIdempotencyKey(429, 'agent_rate_limited'), true);
    assert.equal(keepIdempotencyKey(409, 'request_in_progress'), true);
    assert.equal(keepIdempotencyKey(201, null), false);
    assert.equal(keepIdempotencyKey(400, 'agent_invalid_request'), false);
    assert.equal(keepIdempotencyKey(404, 'agent_not_found'), false);
    assert.equal(keepIdempotencyKey(409, 'follow_up_exists'), false);
    assert.equal(keepIdempotencyKey(422, 'idempotency_mismatch'), false);
  });
});

describe('시작 응답별 화면', () => {
  test('폼(F3)과 상세(F4)', () => {
    assert.deepEqual(followUpSubmitOutcome('create', 404, 'agent_not_found'), {
      flash: 'not-found',
      kind: 'candidates',
    });
    assert.deepEqual(followUpSubmitOutcome('create', 409, 'follow_up_exists'), {
      flash: 'exists',
      kind: 'candidates',
    });
    assert.deepEqual(followUpSubmitOutcome('start', 404, 'agent_not_found'), { kind: 'not-found' });
    assert.deepEqual(followUpSubmitOutcome('start', 409, 'follow_up_not_startable'), {
      kind: 'not-startable',
    });
    assert.deepEqual(followUpSubmitOutcome('create', 409, 'request_in_progress'), {
      kind: 'dialog',
      message: FOLLOW_UP_IN_PROGRESS_TEXT,
    });
    assert.deepEqual(followUpSubmitOutcome('create', 422, 'idempotency_mismatch'), {
      kind: 'dialog',
      message: FOLLOW_UP_MISMATCH_TEXT,
    });
    assert.deepEqual(followUpSubmitOutcome('create', 400, 'agent_invalid_request'), {
      kind: 'dialog',
      message: FOLLOW_UP_INVALID_TEXT,
    });
    assert.deepEqual(followUpSubmitOutcome('start', 403, 'follow_up_write_disabled'), {
      kind: 'dialog',
      message: FOLLOW_UP_WRITE_DISABLED_TEXT,
    });
    assert.deepEqual(followUpSubmitOutcome('create', 0, null), {
      kind: 'dialog',
      message: FOLLOW_UP_SEND_FAILED_TEXT,
    });
    assert.deepEqual(followUpSubmitOutcome('create', 429, 'agent_rate_limited', 5), {
      kind: 'dialog',
      message: '요청이 많아요. 5초 뒤에 다시 보내 주세요.',
    });
    assert.deepEqual(followUpSubmitOutcome('create', 401, 'login_required'), { kind: 'session' });
  });

  test('자동 생성', () => {
    assert.deepEqual(suggestionOutcome(422, 'follow_up_suggestion_not_found'), {
      kind: 'not-matched',
    });
    assert.deepEqual(suggestionOutcome(404, 'agent_not_found'), {
      flash: 'not-found',
      kind: 'candidates',
    });
    assert.deepEqual(suggestionOutcome(400, 'agent_invalid_request'), {
      cooldownSeconds: null,
      disable: false,
      kind: 'error',
      message: SUGGESTION_INVALID_TEXT,
      openEditor: false,
    });
    for (const [status, code] of [
      [504, 'agent_timeout'],
      [502, 'agent_upstream_error'],
      [503, 'agent_busy'],
      [0, null],
    ] as const) {
      assert.deepEqual(suggestionOutcome(status, code), {
        cooldownSeconds: null,
        disable: false,
        kind: 'error',
        message: SUGGESTION_FAILED_TEXT,
        openEditor: false,
      });
    }
    assert.deepEqual(suggestionOutcome(429, 'agent_quota_exceeded', 3600), {
      cooldownSeconds: 3600,
      disable: false,
      kind: 'error',
      message: SUGGESTION_QUOTA_TEXT,
      openEditor: true,
    });
    assert.equal(suggestionOutcome(403, 'follow_up_write_disabled').kind, 'error');
    assert.equal(
      (suggestionOutcome(403, 'follow_up_write_disabled') as { disable: boolean }).disable,
      true,
    );
    assert.equal(
      (suggestionOutcome(429, 'agent_rate_limited', 9) as { cooldownSeconds: number })
        .cooldownSeconds,
      9,
    );
  });

  test('불러오기 실패 자리', () => {
    assert.equal(followUpLoadFailure(403, 'follow_up_write_disabled'), 'disabled');
    assert.equal(followUpLoadFailure(503, 'agent_unavailable'), 'unavailable');
    assert.equal(followUpLoadFailure(401, 'login_required'), 'session');
    assert.equal(followUpLoadFailure(502, 'agent_upstream_error'), 'error');
  });
});
