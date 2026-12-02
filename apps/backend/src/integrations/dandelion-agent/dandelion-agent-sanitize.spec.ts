// biome-ignore-all lint/style/useNamingConvention: 단델리온 응답 필드(snake_case)와 HTTP 헤더 이름을 그대로 쓴다.
import {
  boundedJson,
  MARKDOWN_MAX,
  sanitizeActionRequest,
  sanitizeApprove,
  sanitizeConversationList,
  sanitizeEvent,
  sanitizeFollowUpCandidates,
  sanitizeFollowUpDetail,
  sanitizeFollowUpList,
  sanitizeFollowUpStart,
  sanitizeMe,
  sanitizeMetricObjects,
  sanitizeMetricSuggestion,
  sanitizeQuery,
  TITLE_MAX,
} from './dandelion-agent-sanitize';

const ID = '11111111-1111-4111-8111-111111111111';

const card = {
  action_log_id: 'internal-log-id',
  action_name: '예약 상태 바꾸기',
  changes: [
    { after: '확정', before: '대기', field: '예약 상태', sql: 'UPDATE …' },
    { after: '전화 확인', field: '처리 메모' },
  ],
  completed_at: null,
  created_at: '2026-12-01T05:00:00.000Z',
  error: null,
  id: ID.toUpperCase(),
  internal_plan: '도구 호출 계획',
  irreversible: false,
  parameters: { '예약 번호': 'R-1', prompt: 'system prompt', 금액: 50000 },
  recommendation: '예약을 확정할까요?',
  result_summary: null,
  source: 'recommendation',
  status: 'pending',
  target: { extra: 'x', key: 'R-2026-0012', label: '김민지 · 12월 7일 돌상', object: '예약' },
  tenant_id: 'tenant-1',
};

describe('sanitizeActionRequest', () => {
  it('keeps only the allowed fields and the new target, changes, irreversible fields', () => {
    expect(sanitizeActionRequest(card)).toEqual({
      actionName: '예약 상태 바꾸기',
      changes: [
        { after: '확정', before: '대기', field: '예약 상태' },
        { after: '전화 확인', field: '처리 메모' },
      ],
      completedAt: null,
      createdAt: '2026-12-01T05:00:00.000Z',
      error: null,
      id: ID,
      irreversible: false,
      parameters: { '예약 번호': 'R-1', 금액: 50000 },
      recommendation: '예약을 확정할까요?',
      resultSummary: null,
      source: 'recommendation',
      status: 'pending',
      target: { key: 'R-2026-0012', label: '김민지 · 12월 7일 돌상', object: '예약' },
    });
  });

  it('fills null target, empty changes and false irreversible for an old card without them', () => {
    const { target, changes, irreversible, ...rest } = card;
    const result = sanitizeActionRequest(rest);

    expect(result).toMatchObject({ changes: [], irreversible: false, target: null });
    expect(target && changes && irreversible === false).toBe(true);
  });

  it('keeps a delete change with a null after value', () => {
    const result = sanitizeActionRequest({
      ...card,
      changes: [{ after: null, before: '돌잔치 A', field: '콘셉트 삭제' }],
      irreversible: true,
    });

    expect(result).toMatchObject({
      changes: [{ after: null, before: '돌잔치 A', field: '콘셉트 삭제' }],
      irreversible: true,
    });
  });

  it('drops a card without a valid id and unknown status values', () => {
    expect(sanitizeActionRequest({ ...card, id: '../x' })).toBeNull();
    expect(sanitizeActionRequest({ ...card, status: 'hacked' })?.status).toBeNull();
  });

  it('cuts long strings', () => {
    const result = sanitizeActionRequest({ ...card, action_name: 'x'.repeat(1000) });
    expect(result?.actionName).toHaveLength(TITLE_MAX);
  });
});

describe('boundedJson', () => {
  it('drops denied keys, functions and deep nesting', () => {
    expect(
      boundedJson({
        a: { b: { c: { d: { e: { f: 'deep' } } } } },
        api_key: 'secret',
        fn: () => 1,
        list: [1, 'two', null, Number.NaN],
        ok: true,
      }),
    ).toEqual({
      a: { b: { c: { d: { e: null } } } },
      fn: null,
      list: [1, 'two', null, null],
      ok: true,
    });
  });
});

describe('sanitizeQuery', () => {
  it('keeps up to 500 primitive rows and marks truncation', () => {
    const rows = Array.from({ length: 501 }, (_, index) => [
      index,
      { nested: true },
      'x'.repeat(2000),
    ]);
    const result = sanitizeQuery(
      {
        columns: ['번호', '객체', '설명'],
        has_more: true,
        purpose: '취소 건수',
        query_id: 'Q1',
        row_count: 501,
        rows,
        sql: 'SELECT 1',
      },
      true,
    );

    expect(result?.rows).toHaveLength(500);
    expect(result?.rows?.[0]).toEqual([0, null, 'x'.repeat(1000)]);
    expect(result?.truncated).toBe(true);
    expect(result).not.toHaveProperty('sql');
  });

  it('leaves rows out of summaries', () => {
    expect(sanitizeQuery({ columns: [], rows: [[1]] }, false)).not.toHaveProperty('rows');
  });
});

describe('sanitizeEvent', () => {
  it('rebuilds each event type with camelCase fields', () => {
    expect(
      sanitizeEvent('snapshot', {
        action_requests: [card],
        debug: 'x',
        progress: '조회 중',
        status: 'running',
      }),
    ).toEqual({
      actionRequests: [expect.objectContaining({ id: ID })],
      progress: '조회 중',
      status: 'running',
    });
    expect(sanitizeEvent('status', { progress: '데이터 조회 중', tool: 'sql' })).toEqual({
      progress: '데이터 조회 중',
    });
    expect(
      sanitizeEvent('clarification', { options: ['예', 1, '아니오'], question: '어느 달?' }),
    ).toEqual({
      options: ['예', '아니오'],
      question: '어느 달?',
    });
    expect(
      sanitizeEvent('answer', {
        action_requests: [],
        answer: 'x'.repeat(MARKDOWN_MAX + 5),
        clarification: null,
        message_id: ID,
        queries: [{ columns: ['a'], query_id: 'Q1', rows: [[1]] }],
      }),
    ).toMatchObject({
      answer: 'x'.repeat(MARKDOWN_MAX),
      messageId: ID,
      queries: [expect.not.objectContaining({ rows: expect.anything() })],
    });
    expect(sanitizeEvent('done', { status: 'completed' })).toEqual({ status: 'completed' });
    expect(sanitizeEvent('done', { status: 'weird' })).toEqual({ status: 'failed' });
  });

  it('drops unknown event types and broken data', () => {
    expect(sanitizeEvent('tool_call', { sql: 'SELECT 1' })).toBeNull();
    expect(sanitizeEvent('status', 'not an object')).toBeNull();
  });
});

describe('response sanitizers', () => {
  it('turns list cursors into camelCase', () => {
    expect(
      sanitizeConversationList({
        items: [
          {
            created_at: '2026-12-01T00:00:00Z',
            id: ID,
            last_run_status: 'running',
            title: '취소',
            updated_at: '2026-12-01T00:01:00Z',
            actor_id: 'other',
          },
          { id: 'bad' },
        ],
        next_cursor: 'abc',
      }),
    ).toEqual({
      items: [
        {
          createdAt: '2026-12-01T00:00:00Z',
          id: ID,
          lastRunStatus: 'running',
          title: '취소',
          updatedAt: '2026-12-01T00:01:00Z',
        },
      ],
      nextCursor: 'abc',
    });
  });

  it('keeps the approve error sentence and drops action_log_id', () => {
    expect(
      sanitizeApprove({
        action_log_id: 'x',
        error: '예약을 찾지 못했습니다.',
        id: ID,
        status: 'completed',
        summary: null,
      }),
    ).toEqual({
      changes: [],
      error: '예약을 찾지 못했습니다.',
      id: ID,
      irreversible: false,
      status: 'completed',
      summary: null,
      target: null,
    });
  });

  it('drops integration names and actor ids from /me', () => {
    const me = sanitizeMe({
      actor: { id: 'x', name: '홍길동', profile: 'approver', role: null },
      client: { name: '고객사' },
      integration: { name: 'soine' },
      limits: { requests_per_minute: 120 },
      scopes: ['agent.chat', 'admin.all'],
      today_tokens_used: 10,
    });

    expect(me).toEqual({
      actor: { name: '홍길동', profile: 'approver' },
      limits: {
        actorMessagesPerMinute: null,
        concurrentRuns: null,
        dailyTokens: null,
        messagesPerMinute: null,
        requestsPerMinute: 120,
      },
      scopes: ['agent.chat'],
      todayTokensUsed: 10,
    });
  });

  it('drops internal ids from follow-up details', () => {
    const detail = sanitizeFollowUpDetail({
      action_log: {
        action_context: { recommendation_id: 'r', request_id: 'q' },
        action_type: '예약 취소',
        actor_external_id: 'other-admin-id',
        actor_kind: 'external',
        actor_name: '김직원',
        id: ID,
      },
      observations: [{ observed_at: '2026-12-01T00:00:00Z', value: 3 }],
      result: { briefing: '좋아졌습니다', data: { change: 1, sql: 'x' }, verdict: '좋음' },
      target: {
        action_log_id: ID,
        goal: '취소 줄이기',
        id: ID,
        metric: { label: '취소 수', table: 'x' },
      },
    });

    expect(detail.actionLog).toEqual(
      expect.not.objectContaining({ actionContext: expect.anything(), id: expect.anything() }),
    );
    expect(JSON.stringify(detail)).not.toContain('other-admin-id');
    expect(detail.result?.data).toEqual({ change: 1 });
    expect(detail.target).not.toHaveProperty('actionLogId');
  });
});

describe('follow-up start sanitizers (ADR-0023 4)', () => {
  const OBJECT_ID = '22222222-2222-4222-8222-222222222222';

  it('keeps only allowed candidate fields, drops non-UUID ids and stops at 100', () => {
    const items = [
      {
        action_label: '주말 가격 내리기',
        action_log_id: ID.toUpperCase(),
        action_type: 'lower_weekend_price',
        executed_at: '2026-12-01T05:40:00Z',
        internal: 'x',
        summary: '주말 콘셉트 가격을 10% 내림',
      },
      { action_log_id: 'not-a-uuid', action_type: 'x', executed_at: null, summary: null },
      ...Array.from({ length: 120 }, () => ({ action_log_id: ID, action_type: 'y' })),
    ];
    const result = sanitizeFollowUpCandidates({ items, secret: 'x' });

    expect(result.items[0]).toEqual({
      actionLabel: '주말 가격 내리기',
      actionLogId: ID,
      actionType: 'lower_weekend_price',
      executedAt: '2026-12-01T05:40:00Z',
      summary: '주말 콘셉트 가격을 10% 내림',
    });
    expect(result.items).toHaveLength(99);
    expect(result).toEqual({ items: expect.any(Array) });
  });

  it('reads the candidate label only from action_label (null when the action is gone)', () => {
    const read = (extra: Record<string, unknown>) =>
      sanitizeFollowUpCandidates({ items: [{ action_log_id: ID, action_type: 'a', ...extra }] })
        .items[0].actionLabel;

    expect(read({ action_label: ' 가격 내리기 ' })).toBe('가격 내리기');
    expect(read({ action_label: null })).toBeNull();
    expect(read({ action_label: '  ' })).toBeNull();
    expect(read({ label: '다른 필드' })).toBeNull();
    expect(read({})).toBeNull();
  });

  it('adds actionLabel to list actions and detail action logs', () => {
    const list = sanitizeFollowUpList({
      items: [{ action: { label: '가격 내리기', type: 'x' }, id: ID, status: 'observing' }],
    });
    const detail = sanitizeFollowUpDetail({
      action_log: { action_label: '가격 내리기', action_type: 'x', id: ID },
      target: { id: ID },
    });

    expect(list.items[0].action?.actionLabel).toBe('가격 내리기');
    expect(detail.actionLog?.actionLabel).toBe('가격 내리기');
    // 목록은 action.label, 상세는 action_log.action_label만 읽는다(단델리온 확정 이름)
    expect(
      sanitizeFollowUpList({ items: [{ action: { action_label: 'x', type: 'x' }, id: ID }] })
        .items[0].action?.actionLabel,
    ).toBeNull();
    expect(
      sanitizeFollowUpDetail({ action_log: { action_type: 'x', label: 'x' }, target: {} }).actionLog
        ?.actionLabel,
    ).toBeNull();
  });

  it('limits metric objects and properties and drops unknown fields', () => {
    const result = sanitizeMetricObjects({
      object_types: [
        {
          id: OBJECT_ID,
          label: null,
          properties: [
            {
              base_type: 'integer',
              description: '결제 금액',
              display_name: '금액',
              name: 'amount',
              sql: 'x',
            },
            { base_type: 'string', display_name: '한글', name: '한글이름' },
            ...Array.from({ length: 400 }, (_, index) => ({
              base_type: 'date',
              name: `p${index}`,
            })),
          ],
          schema: 'goodplace',
          table: 'reservation_payments',
        },
        { id: 'bad', label: 'x', properties: [] },
        ...Array.from({ length: 250 }, () => ({ id: OBJECT_ID, label: '예약', properties: [] })),
      ],
    });

    expect(result.objectTypes).toHaveLength(199);
    expect(result.objectTypes[0]).toEqual({
      id: OBJECT_ID,
      label: null,
      properties: expect.any(Array),
    });
    expect(result.objectTypes[0].properties[0]).toEqual({
      baseType: 'integer',
      description: '결제 금액',
      displayName: '금액',
      name: 'amount',
    });
    // 한글 이름은 버리고, 300개까지 자른 뒤 남는 것만
    expect(result.objectTypes[0].properties).toHaveLength(299);
    expect(JSON.stringify(result)).not.toContain('reservation_payments');
  });

  it('turns a metric suggestion into camelCase and keeps only allowed fields', () => {
    const result = sanitizeMetricSuggestion({
      metric: {
        aggregation: 'count',
        compare_before: true,
        filters: [
          { property: 'weekday_kind', value: '주말' },
          { property: 'paid', value: null },
        ],
        label: '주말 예약 건수',
        object_type_id: OBJECT_ID.toUpperCase(),
        property: 'amount',
        time_property: 'reserved_on',
        table: 'x',
      },
      observation_days: 30,
      observation_interval: 'weekly',
      reason: '목표가 주말 예약이라서',
      sql: 'x',
      target_value: 120,
    });

    expect(result).toEqual({
      metric: {
        aggregation: 'count',
        compareBefore: true,
        filters: [
          { property: 'weekday_kind', value: '주말' },
          { property: 'paid', value: null },
        ],
        label: '주말 예약 건수',
        objectTypeId: OBJECT_ID,
        property: null,
        timeProperty: 'reserved_on',
      },
      observationDays: 30,
      observationInterval: 'weekly',
      reason: '목표가 주말 예약이라서',
      targetValue: 120,
    });
  });

  it('nulls out-of-range suggestion values and compareBefore without a time property', () => {
    const result = sanitizeMetricSuggestion({
      metric: {
        aggregation: 'sum',
        compare_before: true,
        label: '합계',
        object_type_id: OBJECT_ID,
        property: 'amount',
      },
      observation_days: 400,
      observation_interval: 'monthly',
      target_value: 'many',
    });

    expect(result.metric.compareBefore).toBe(false);
    expect(result.observationDays).toBeNull();
    expect(result.observationInterval).toBeNull();
    expect(result.targetValue).toBeNull();
    expect(result.reason).toBe('');
  });

  it.each([
    ['no metric', {}],
    ['no label', { metric: { aggregation: 'count', object_type_id: OBJECT_ID } }],
    ['bad object id', { metric: { aggregation: 'count', label: 'a', object_type_id: 'x' } }],
    ['bad aggregation', { metric: { aggregation: 'max', label: 'a', object_type_id: OBJECT_ID } }],
    [
      'sum without property',
      { metric: { aggregation: 'sum', label: 'a', object_type_id: OBJECT_ID } },
    ],
    [
      'broken filter',
      {
        metric: {
          aggregation: 'count',
          filters: [{ property: 'a', value: { x: 1 } }],
          label: 'a',
          object_type_id: OBJECT_ID,
        },
      },
    ],
    [
      'too many filters',
      {
        metric: {
          aggregation: 'count',
          filters: Array.from({ length: 21 }, () => ({ property: 'a', value: 1 })),
          label: 'a',
          object_type_id: OBJECT_ID,
        },
      },
    ],
  ])('answers 502 for a broken suggestion (%s)', (_label, body) => {
    expect(() => sanitizeMetricSuggestion(body)).toThrow(
      expect.objectContaining({ code: 'agent_upstream_error', status: 502 }),
    );
  });

  it('drops action_log_id from start responses', () => {
    const result = sanitizeFollowUpStart({
      target: { action_log_id: ID, goal: '목표', id: ID, status: 'observing' },
    });

    expect(result.target).toMatchObject({ goal: '목표', id: ID, status: 'observing' });
    expect(JSON.stringify(result)).not.toContain('action_log_id');
    expect(result.target).not.toHaveProperty('actionLogId');
  });

  it('passes the follow_ups.write scope from /me', () => {
    expect(sanitizeMe({ scopes: ['follow_ups.read', 'follow_ups.write'] }).scopes).toEqual([
      'follow_ups.read',
      'follow_ups.write',
    ]);
  });
});
