// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(INITIAL_ADMIN_*)을 그대로 키로 쓴다.
// scripts/bootstrap-admin.mjs 시험 (ADR-0017 6절). DB 대신 쿼리를 기록하는 가짜 client를 쓴다.
// 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import argon2 from 'argon2';
import { BOOTSTRAP_LOCK_KEY, bootstrapAdmin, readBootstrapInput } from './bootstrap-admin.mjs';

const VALID_ENV = {
  INITIAL_ADMIN_EMAIL: 'First.Admin@Example.test',
  INITIAL_ADMIN_NAME: '관리자',
  INITIAL_ADMIN_PASSWORD: 'correct-horse-battery',
};

/** counts: count(*) 쿼리마다 돌려줄 값(차례대로). */
function createFakeClient(counts) {
  const queries = [];
  const remaining = [...counts];

  return {
    queries,
    query(text, values) {
      queries.push({ text, values });

      if (text.includes('count(*)')) {
        return Promise.resolve({ rows: [{ count: remaining.shift() ?? 0 }] });
      }

      return Promise.resolve({ rows: [], rowCount: 1 });
    },
  };
}

function createOutput() {
  const lines = [];

  return { lines, write: (line) => lines.push(line) };
}

async function run(env, counts, hashPassword = () => Promise.resolve('hashed-value')) {
  const client = createFakeClient(counts);
  const out = createOutput();
  const err = createOutput();
  const result = await bootstrapAdmin({
    env,
    client,
    hashPassword,
    out: out.write,
    err: err.write,
  });

  return { result, client, out: out.lines, err: err.lines };
}

function writes(client) {
  return client.queries.filter((query) => query.text.startsWith('INSERT'));
}

describe('readBootstrapInput', () => {
  it('정상 값을 읽고 이메일을 소문자로, 서비스 기본값을 두 서비스로 둔다', () => {
    assert.deepEqual(readBootstrapInput(VALID_ENV), {
      ok: true,
      value: {
        email: 'first.admin@example.test',
        name: '관리자',
        password: 'correct-horse-battery',
        services: ['choidolsang', 'goodplace'],
      },
    });
  });

  it('서비스를 지정하면 그 값만 쓴다', () => {
    const input = readBootstrapInput({ ...VALID_ENV, INITIAL_ADMIN_SERVICES: 'goodplace' });

    assert.equal(input.ok, true);
    assert.deepEqual(input.value.services, ['goodplace']);
  });

  const invalidCases = [
    ['이메일 없음', { INITIAL_ADMIN_EMAIL: undefined }],
    ['이메일 형식 틀림', { INITIAL_ADMIN_EMAIL: 'not-an-email' }],
    ['이메일 254자 초과', { INITIAL_ADMIN_EMAIL: `${'a'.repeat(250)}@example.test` }],
    ['이름 없음', { INITIAL_ADMIN_NAME: '  ' }],
    ['이름 100자 초과', { INITIAL_ADMIN_NAME: '가'.repeat(101) }],
    ['모르는 서비스', { INITIAL_ADMIN_SERVICES: 'choidolsang,unknown' }],
    ['비밀번호 없음', { INITIAL_ADMIN_PASSWORD: undefined }],
    ['비밀번호 빈 값', { INITIAL_ADMIN_PASSWORD: '' }],
    ['비밀번호 12자 미만', { INITIAL_ADMIN_PASSWORD: 'short-pass1' }],
    ['비밀번호 128자 초과', { INITIAL_ADMIN_PASSWORD: 'p'.repeat(129) }],
  ];

  for (const [label, override] of invalidCases) {
    it(`${label}이면 실패하고 메시지에 입력값을 넣지 않는다`, () => {
      const env = { ...VALID_ENV, ...override };
      const input = readBootstrapInput(env);

      assert.equal(input.ok, false);
      assert.ok(!input.error.includes(VALID_ENV.INITIAL_ADMIN_PASSWORD));
      assert.ok(!input.error.toLowerCase().includes('first.admin'));
    });
  }
});

describe('bootstrapAdmin', () => {
  it('관리자가 없으면 잠금 안에서 계정과 두 서비스 권한을 한 트랜잭션으로 만든다', async () => {
    const { result, client, out, err } = await run(VALID_ENV, [0, 0]);
    const texts = client.queries.map((query) => query.text);

    assert.equal(result, 'created');
    assert.deepEqual(err, []);
    assert.equal(texts[1], 'BEGIN');
    assert.equal(texts[2], 'SELECT pg_advisory_xact_lock($1)');
    assert.deepEqual(client.queries[2].values, [BOOTSTRAP_LOCK_KEY]);
    assert.match(texts[3], /count\(\*\)/);
    assert.equal(texts.at(-1), 'COMMIT');

    const [adminInsert, ...accessInserts] = writes(client);
    assert.match(adminInsert.text, /"admin"\."admins"/);
    assert.deepEqual(adminInsert.values.slice(1), [
      'first.admin@example.test',
      '관리자',
      'hashed-value',
    ]);
    assert.deepEqual(
      accessInserts.map((query) => query.values),
      [
        [adminInsert.values[0], 'choidolsang'],
        [adminInsert.values[0], 'goodplace'],
      ],
    );
    assert.deepEqual(out, ['Initial admin created. Services: choidolsang, goodplace']);
  });

  it('관리자가 한 명이라도 있으면 입력값이 없어도 아무것도 쓰지 않고 건너뛴다', async () => {
    const { result, client, out, err } = await run({}, [1]);

    assert.equal(result, 'skipped');
    assert.equal(client.queries.length, 1);
    assert.deepEqual(err, []);
    assert.deepEqual(out, ['Initial admin skipped: 1 admin(s) already exist.']);
  });

  it('잠금을 기다리는 사이 다른 실행이 만들었으면 되돌리고 건너뛴다', async () => {
    const { result, client } = await run(VALID_ENV, [0, 1]);

    assert.equal(result, 'skipped');
    assert.deepEqual(writes(client), []);
    assert.equal(client.queries.at(-1).text, 'ROLLBACK');
  });

  it('관리자가 없는데 비밀번호가 없으면 아무것도 쓰지 않고 실패한다', async () => {
    const { result, client, err } = await run(
      { ...VALID_ENV, INITIAL_ADMIN_PASSWORD: undefined },
      [0],
    );

    assert.equal(result, 'invalid');
    assert.equal(client.queries.length, 1);
    assert.deepEqual(err, ['INITIAL_ADMIN_PASSWORD is required when no admin exists.']);
  });

  it('잘못된 입력이면 트랜잭션을 열지 않는다', async () => {
    const { result, client } = await run({ ...VALID_ENV, INITIAL_ADMIN_EMAIL: 'bad' }, [0]);

    assert.equal(result, 'invalid');
    assert.ok(!client.queries.some((query) => query.text === 'BEGIN'));
  });

  it('쓰다가 실패하면 되돌리고 오류를 다시 던진다', async () => {
    const client = createFakeClient([0, 0]);
    const original = client.query;
    client.query = (text, values) => {
      if (text.includes('admin_service_access')) {
        return Promise.reject(new Error('insert failed'));
      }
      return original(text, values);
    };

    await assert.rejects(
      bootstrapAdmin({
        env: VALID_ENV,
        client,
        hashPassword: () => Promise.resolve('hashed-value'),
        out: () => undefined,
        err: () => undefined,
      }),
      /insert failed/,
    );
    assert.equal(client.queries.at(-1).text, 'ROLLBACK');
  });

  it('기본 해시는 argon2id이고 출력에 이메일·비밀번호·해시가 없다', async () => {
    const client = createFakeClient([0, 0]);
    const lines = [];

    await bootstrapAdmin({
      env: VALID_ENV,
      client,
      out: (line) => lines.push(line),
      err: (line) => lines.push(line),
    });

    const passwordHash = writes(client)[0].values[3];
    assert.match(passwordHash, /^\$argon2id\$/);
    assert.equal(await argon2.verify(passwordHash, VALID_ENV.INITIAL_ADMIN_PASSWORD), true);

    const output = lines.join('\n');
    assert.ok(!output.includes(VALID_ENV.INITIAL_ADMIN_PASSWORD));
    assert.ok(!output.includes(passwordHash));
    assert.ok(!output.toLowerCase().includes('first.admin@example.test'));
  });
});
