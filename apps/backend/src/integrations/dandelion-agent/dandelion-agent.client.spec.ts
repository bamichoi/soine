// biome-ignore-all lint/style/useNamingConvention: 단델리온 응답 필드(snake_case)와 HTTP 헤더 이름을 그대로 쓴다.
// 단델리온 HTTP 클라이언트 시험. 실제 단델리온은 부르지 않고 fetch 대역을 쓴다.
import { type AgentCall, type AgentFetch, DandelionAgentClient } from './dandelion-agent.client';
import type { DandelionAgentConfig } from './dandelion-agent-config';
import { AgentError } from './dandelion-agent-errors';
import { redactHeaders } from './dandelion-agent-log';

const KEY_CURRENT = `dek_curcurcurcur_${'C'.repeat(43)}`;
const KEY_PREVIOUS = `dek_prvprvprvprv_${'P'.repeat(43)}`;
const KEY_GOODPLACE = `dek_gpgpgpgpgpgp_${'G'.repeat(43)}`;
const BASE_URL = 'https://agent.example.test/external/v1';
const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const IDEMPOTENCY_KEY = '2b0c6c4e-3c1f-4c55-9f58-5f2d7f0f6a10';

type Recorded = { url: string; init: RequestInit; headers: Record<string, string> };

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    headers: { 'content-type': 'application/json', ...headers },
    status,
  });
}

function fakeFetch(...responses: (Response | Error | (() => Promise<Response>))[]) {
  const calls: Recorded[] = [];
  const fn: AgentFetch = (url, init) => {
    calls.push({ headers: { ...(init.headers as Record<string, string>) }, init, url });
    const next = responses.shift();

    if (!next) {
      throw new Error('unexpected call');
    }

    if (next instanceof Error) {
      return Promise.reject(next);
    }

    return typeof next === 'function' ? next() : Promise.resolve(next);
  };

  return { calls, fn };
}

const config: DandelionAgentConfig = {
  baseUrl: BASE_URL,
  keys: { choidolsang: [KEY_CURRENT, KEY_PREVIOUS], goodplace: [KEY_GOODPLACE] },
};

function call(overrides: Partial<AgentCall> = {}): AgentCall {
  return {
    actor: { id: ADMIN_ID, name: '홍길동' },
    method: 'GET',
    op: 'test',
    path: '/conversations',
    service: 'choidolsang',
    ...overrides,
  };
}

describe('DandelionAgentClient', () => {
  let output: string;
  let write: jest.SpyInstance;
  let sleep: jest.Mock;

  beforeEach(() => {
    output = '';
    write = jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });
    sleep = jest.fn(() => Promise.resolve());
  });

  afterEach(() => {
    write.mockRestore();
  });

  function client(fetchFn: AgentFetch, cfg = config) {
    return new DandelionAgentClient(cfg, fetchFn, sleep, () => 1_000_000);
  }

  function expectNoSecretsInOutput() {
    for (const secret of [KEY_CURRENT, KEY_PREVIOUS, KEY_GOODPLACE, BASE_URL, 'agent.example']) {
      expect(output).not.toContain(secret);
    }
  }

  it('sends the service key, fresh actor headers and no role header', async () => {
    const fake = fakeFetch(json(200, { items: [], next_cursor: null }));

    await client(fake.fn).json(
      call({ query: { cursor: undefined, limit: 20 }, service: 'choidolsang' }),
    );

    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].url).toBe(`${BASE_URL}/conversations?limit=20`);
    expect(fake.calls[0].init.redirect).toBe('manual');
    expect(fake.calls[0].headers).toEqual({
      accept: 'application/json',
      authorization: `Bearer ${KEY_CURRENT}`,
      'X-Dandelion-Actor-Id': ADMIN_ID,
      'X-Dandelion-Actor-Name': '%ED%99%8D%EA%B8%B8%EB%8F%99',
    });
    expect(Object.keys(fake.calls[0].headers).join(',')).not.toMatch(/role/i);
  });

  it('uses the goodplace key for goodplace calls only', async () => {
    const fake = fakeFetch(json(200, {}));

    await client(fake.fn).json(call({ service: 'goodplace' }));

    expect(fake.calls[0].headers.authorization).toBe(`Bearer ${KEY_GOODPLACE}`);
  });

  it('sends a JSON body with the idempotency key as given', async () => {
    const fake = fakeFetch(json(201, { conversation: {} }));

    const result = await client(fake.fn).json(
      call({
        body: { message: '안녕' },
        idempotencyKey: IDEMPOTENCY_KEY,
        method: 'POST',
        path: '/conversations',
      }),
    );

    expect(result.status).toBe(201);
    expect(fake.calls[0].init.body).toBe('{"message":"안녕"}');
    expect(fake.calls[0].headers['content-type']).toBe('application/json');
    expect(fake.calls[0].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);
  });

  it('fails with agent_unavailable without calling when the service has no key', async () => {
    const fake = fakeFetch();

    await expect(
      client(fake.fn, { baseUrl: BASE_URL, keys: {} }).json(call()),
    ).rejects.toMatchObject({ code: 'agent_unavailable', status: 503 });
    expect(fake.calls).toHaveLength(0);
  });

  it('retries once with the previous key on 401 and logs the fallback', async () => {
    const fake = fakeFetch(
      json(401, { error: { code: 'unauthenticated', message: '키가 틀립니다' } }),
      json(200, { ok: true }),
    );

    const result = await client(fake.fn).json(
      call({ idempotencyKey: IDEMPOTENCY_KEY, method: 'POST', path: '/action-requests/x/approve' }),
    );

    expect(result.body).toEqual({ ok: true });
    expect(fake.calls.map((c) => c.headers.authorization)).toEqual([
      `Bearer ${KEY_CURRENT}`,
      `Bearer ${KEY_PREVIOUS}`,
    ]);
    expect(fake.calls[1].headers['idempotency-key']).toBe(IDEMPOTENCY_KEY);
    expect(output).toContain('"event":"dandelion_agent.key_fallback"');
    expect(output).toContain('"slot":1');
    expectNoSecretsInOutput();
  });

  it('turns 401 with both keys into 503 agent_auth_failed and logs it once', async () => {
    const fake = fakeFetch(
      json(401, { error: { code: 'unauthenticated', message: 'x' } }),
      json(401, { error: { code: 'unauthenticated', message: 'x' } }),
      json(401, {}),
      json(401, {}),
    );
    const agent = client(fake.fn);

    await expect(agent.json(call())).rejects.toMatchObject({
      code: 'agent_auth_failed',
      status: 503,
    });
    await expect(agent.json(call())).rejects.toMatchObject({ code: 'agent_auth_failed' });

    expect(output.match(/dandelion_agent\.auth_failed/g)).toHaveLength(1);
    expectNoSecretsInOutput();
  });

  it('does not retry 401 when there is no previous key', async () => {
    const fake = fakeFetch(json(401, {}));

    await expect(client(fake.fn).json(call({ service: 'goodplace' }))).rejects.toMatchObject({
      code: 'agent_auth_failed',
    });
    expect(fake.calls).toHaveLength(1);
  });

  it('retries a GET once after Retry-After on 429', async () => {
    const fake = fakeFetch(
      json(429, { error: { code: 'rate_limited', message: 'x' } }, { 'retry-after': '3' }),
      json(200, { items: [] }),
    );

    await expect(client(fake.fn).json(call())).resolves.toMatchObject({ status: 200 });
    expect(sleep).toHaveBeenCalledWith(3000);
    expect(fake.calls).toHaveLength(2);
  });

  it('passes 429 with Retry-After when the GET retry also fails', async () => {
    const fake = fakeFetch(
      json(429, { error: { code: 'rate_limited' } }, { 'retry-after': '2' }),
      json(429, { error: { code: 'rate_limited' } }, { 'retry-after': '4' }),
    );

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({
      code: 'agent_rate_limited',
      retryAfterSeconds: 4,
      status: 429,
    });
  });

  it('does not wait longer than 10 seconds for a GET retry', async () => {
    const fake = fakeFetch(json(429, { error: { code: 'rate_limited' } }, { 'retry-after': '60' }));

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({ retryAfterSeconds: 60 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('does not retry a POST on 429', async () => {
    const fake = fakeFetch(json(429, { error: { code: 'rate_limited' } }, { 'retry-after': '1' }));

    await expect(
      client(fake.fn).json(call({ idempotencyKey: IDEMPOTENCY_KEY, method: 'POST' })),
    ).rejects.toMatchObject({ code: 'agent_rate_limited' });
    expect(fake.calls).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('refuses to follow a redirect', async () => {
    const fake = fakeFetch(
      new Response(null, { headers: { location: 'https://evil.test/' }, status: 302 }),
    );

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({
      code: 'agent_upstream_error',
      status: 502,
    });
    expect(fake.calls).toHaveLength(1);
  });

  it('maps a network error to 502 without logging the error object', async () => {
    const fake = fakeFetch(new TypeError(`fetch failed ${BASE_URL} ${KEY_CURRENT}`));

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({
      code: 'agent_upstream_error',
    });
    expect(output).toContain('"reason":"network"');
    expectNoSecretsInOutput();
  });

  it('maps a 5xx to 502 and keeps keys out of the logs', async () => {
    const fake = fakeFetch(json(500, { error: { code: 'internal_error', message: KEY_CURRENT } }));

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({
      code: 'agent_upstream_error',
    });
    expectNoSecretsInOutput();
  });

  it('times out after 10 seconds with 504', async () => {
    jest.useFakeTimers();

    try {
      const fake = fakeFetch(
        () =>
          new Promise<Response>((_resolve, reject) => {
            const signal = fake.calls[0].init.signal!;
            signal.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );
      const pending = client(fake.fn).json(call());
      const assertion = expect(pending).rejects.toMatchObject({
        code: 'agent_timeout',
        status: 504,
      });

      await jest.advanceTimersByTimeAsync(10_000);
      await assertion;
      expect(output).toContain('"reason":"timeout"');
      expectNoSecretsInOutput();
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses a per-call time limit (30 seconds for the metric suggestion) without retrying', async () => {
    jest.useFakeTimers();

    try {
      const fake = fakeFetch(
        () =>
          new Promise<Response>((_resolve, reject) => {
            const signal = fake.calls[0].init.signal!;
            signal.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      );
      let settled = false;
      const pending = client(fake.fn)
        .json(
          call({
            body: { goal: '목표' },
            method: 'POST',
            path: '/follow-ups/metric-suggestion',
            timeoutMs: 30_000,
          }),
        )
        .finally(() => {
          settled = true;
        });
      const assertion = expect(pending).rejects.toMatchObject({ code: 'agent_timeout' });

      await jest.advanceTimersByTimeAsync(10_000);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(20_000);
      await assertion;
      expect(fake.calls).toHaveLength(1);
      expect(fake.calls[0].headers['idempotency-key']).toBeUndefined();
      expect(output).not.toContain('목표');
    } finally {
      jest.useRealTimers();
    }
  });

  it('applies a per-call error mapping first and logs only the op and code of a 400', async () => {
    const fake = fakeFetch(
      json(409, { error: { code: 'conflict', message: 'x' } }),
      json(400, { error: { code: 'invalid_request', message: 'metric.property 틀림' } }),
    );
    const mapError = (status: number) =>
      status === 409 ? new AgentError('follow_up_exists') : null;
    const agent = client(fake.fn);

    await expect(
      agent.json(call({ mapError, method: 'POST', op: 'follow_ups.create' })),
    ).rejects.toMatchObject({ code: 'follow_up_exists', status: 409 });
    await expect(
      agent.json(
        call({ body: { goal: '비밀 목표' }, mapError, method: 'POST', op: 'follow_ups.create' }),
      ),
    ).rejects.toMatchObject({ code: 'agent_invalid_request', status: 400 });

    expect(output).toContain('"event":"dandelion_agent.invalid_request"');
    expect(output).toContain('"code":"invalid_request"');
    expect(output).not.toContain('metric.property');
    expect(output).not.toContain('비밀 목표');
    expect(fake.calls).toHaveLength(2);
  });

  it('rejects a response body over 1 MiB', async () => {
    const fake = fakeFetch(json(200, { big: 'x'.repeat(1024 * 1024 + 10) }));

    await expect(client(fake.fn).json(call())).rejects.toMatchObject({
      code: 'agent_upstream_error',
    });
  });

  it('reports a replayed idempotent response', async () => {
    const fake = fakeFetch(json(200, {}, { 'idempotent-replayed': 'true' }));

    await expect(client(fake.fn).json(call())).resolves.toMatchObject({ replayed: true });
  });

  it('opens a stream and turns a non-200 into a JSON error before any SSE header', async () => {
    const fake = fakeFetch(json(404, { error: { code: 'not_found', message: 'x' } }));

    await expect(client(fake.fn).openStream(call({ path: '/runs/x/events' }))).rejects.toEqual(
      expect.objectContaining({ code: 'agent_not_found' }),
    );
    expect(fake.calls[0].headers.accept).toBe('text/event-stream');
  });

  it('throws AgentError instances', async () => {
    const fake = fakeFetch(json(403, { error: { code: 'forbidden' } }));
    await expect(client(fake.fn).json(call())).rejects.toBeInstanceOf(AgentError);
  });
});

describe('redactHeaders', () => {
  it('hides authorization, cookies and dandelion headers', () => {
    expect(
      redactHeaders({
        Accept: 'application/json',
        Authorization: `Bearer ${KEY_CURRENT}`,
        Cookie: 'soine.admin.sid=abc',
        'X-Dandelion-Actor-Id': ADMIN_ID,
      }),
    ).toEqual({
      accept: 'application/json',
      authorization: '[REDACTED]',
      cookie: '[REDACTED]',
      'x-dandelion-actor-id': '[REDACTED]',
    });
    expect(redactHeaders(new Headers({ authorization: 'Bearer x', 'set-cookie': 'a=b' }))).toEqual({
      authorization: '[REDACTED]',
      'set-cookie': '[REDACTED]',
    });
  });
});
