// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// scripts/dandelion-sign.mjs 시험. 서버(src/integrations/dandelion/dandelion-signature.ts)와 같은 서명을 내야 한다.
// 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildRequest, formatCurl, secretEnvName, signRequest } from './dandelion-sign.mjs';

// ADR-0020 3-1 맞춰 보기용 예시(테스트 전용 값)
const EXAMPLE = {
  body: Buffer.from(
    '{"status":"rejected","expectedStatus":"pending","reason":"일정이 맞지 않습니다."}',
    'utf8',
  ),
  idempotencyKey: '9f1c2d3e-4b5a-4c6d-8e7f-001122334455',
  method: 'POST',
  pathWithQuery:
    '/integrations/dandelion/v1/choidolsang/inquiries/11111111-1111-4111-8111-111111111111/status',
  timestamp: '1796000000',
};

describe('dandelion-sign', () => {
  it('produces the ADR example signature', () => {
    assert.equal(
      signRequest('test-secret-0123456789abcdef0123456789abcdef', EXAMPLE),
      'v1=b0d6fb64c88029f356ba9240196a93bca0ddfe8528cb973bcc111996b4aa8a19',
    );
  });

  it('reads the secret from the backend variable name for the key id', () => {
    assert.equal(secretEnvName('dnd-goodplace-01'), 'DANDELION_HMAC_DND_GOODPLACE_01');

    const built = buildRequest(
      {
        body: '{"a":1}',
        'idempotency-key': 'key-0001-abcdef',
        'key-id': 'dnd-goodplace-01',
        path: '/integrations/dandelion/v1/ping',
        timestamp: '1796000000',
      },
      { DANDELION_HMAC_DND_GOODPLACE_01: 'f'.repeat(64) },
    );

    assert.equal(built.headers['X-Dandelion-Key-Id'], 'dnd-goodplace-01');
    assert.equal(built.headers['Content-Type'], 'application/json');
    assert.match(built.headers['X-Dandelion-Signature'], /^v1=[0-9a-f]{64}$/);
  });

  it('prints a curl command without the secret', () => {
    const secret = 'e'.repeat(64);
    const built = buildRequest(
      { body: '{"name":"it\'s"}', path: '/integrations/dandelion/v1/choidolsang/concepts' },
      { DANDELION_SIGN_SECRET: secret },
    );
    const command = formatCurl('http://127.0.0.1:4001/', built);

    assert.ok(!command.includes(secret));
    assert.match(command, /--data-binary '\{"name":"it'\\''s"\}'/);
    assert.match(
      command,
      /'http:\/\/127\.0\.0\.1:4001\/integrations\/dandelion\/v1\/choidolsang\/concepts'$/,
    );
  });

  it('signs a GET with the empty body hash and no Content-Type (openapi.json)', () => {
    const built = buildRequest(
      {
        method: 'get',
        path: '/integrations/dandelion/v1/choidolsang/openapi.json',
        timestamp: '1796000000',
      },
      { DANDELION_SIGN_SECRET: 'd'.repeat(64) },
    );
    const command = formatCurl('http://127.0.0.1:4001', built);

    assert.equal(built.request.method, 'GET');
    assert.equal(built.headers['Content-Type'], undefined);
    assert.match(built.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
    assert.ok(!command.includes('--data-binary'));
    assert.match(command, /^curl -sS -i -X GET /);
  });

  it('requires a path and a secret', () => {
    assert.throws(() => buildRequest({}, { DANDELION_SIGN_SECRET: 'x' }), /--path/);
    assert.throws(() => buildRequest({ path: '/x' }, {}), /DANDELION_HMAC_DND_CHOIDOLSANG_01/);
  });
});
