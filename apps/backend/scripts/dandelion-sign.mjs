#!/usr/bin/env node
// 개발용 단델리온 요청 서명 도구 (ADR-0020 3-1). 로컬에서 curl로 연동 API를 시험할 때 쓴다.
// 운영 비밀로 쓰지 않는다. 비밀값은 출력하지 않는다(서명만 출력한다).
//
// 비밀은 환경변수에서 읽는다(명령 인자에 넣지 않는다. 셸 기록에 남지 않게).
//   DANDELION_SIGN_SECRET            있으면 이 값을 쓴다
//   DANDELION_HMAC_<키 id 대문자·_>   없으면 백엔드와 같은 변수(예: DANDELION_HMAC_DND_CHOIDOLSANG_01)
//
// 사용법 (apps/backend에서):
//   node scripts/dandelion-sign.mjs --method POST --path /integrations/dandelion/v1/ping
//   node scripts/dandelion-sign.mjs --method POST --path /integrations/dandelion/v1/choidolsang/inquiries \
//     --body '{"inquiredOn":"2026-11-30","content":"문의"}' --curl http://127.0.0.1:4001
//   node scripts/dandelion-sign.mjs --method GET --path /integrations/dandelion/v1/choidolsang/openapi.json \
//     --curl http://127.0.0.1:4001   # GET은 본문 없이(빈 본문 해시) 서명하고 Content-Type을 붙이지 않는다
//
// 옵션
//   --method <M>             기본 POST
//   --path <경로>            필수. 요청 줄의 경로 그대로(서버는 정규화하지 않는다)
//   --body <JSON 문자열>     본문(보내는 바이트 그대로 서명한다). 없으면 빈 본문
//   --body-file <파일>       본문을 파일에서 읽는다
//   --key-id <id>            기본 dnd-choidolsang-01
//   --idempotency-key <키>   기본 새 UUID
//   --timestamp <초>         기본 지금
//   --curl <기준 주소>       서명한 curl 명령을 출력한다(기본: 헤더만 한 줄씩 출력)
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function buildSigningString({ timestamp, method, pathWithQuery, idempotencyKey, body }) {
  return [
    'v1',
    timestamp,
    method.toUpperCase(),
    pathWithQuery,
    idempotencyKey,
    sha256Hex(body),
  ].join('\n');
}

/** 비밀 문자열의 UTF-8 바이트를 HMAC 키로 쓴다(hex로 풀지 않는다, D-9). */
export function signRequest(secret, request) {
  const signature = createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(Buffer.from(buildSigningString(request), 'utf8'))
    .digest('hex');

  return `v1=${signature}`;
}

export function secretEnvName(keyId) {
  return `DANDELION_HMAC_${keyId.toUpperCase().replace(/-/g, '_')}`;
}

function parseArgs(argv) {
  const options = {};

  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];

    if (!name?.startsWith('--') || value === undefined) {
      throw new Error(`invalid argument near ${name ?? '(end)'}`);
    }

    options[name.slice(2)] = value;
  }

  return options;
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

export function buildRequest(options, env, now = Date.now()) {
  if (!options.path) {
    throw new Error('--path is required');
  }

  const keyId = options['key-id'] ?? 'dnd-choidolsang-01';
  const secret = env.DANDELION_SIGN_SECRET ?? env[secretEnvName(keyId)];

  if (!secret) {
    throw new Error(`set DANDELION_SIGN_SECRET or ${secretEnvName(keyId)}`);
  }

  const body = options['body-file']
    ? readFileSync(options['body-file'])
    : Buffer.from(options.body ?? '', 'utf8');
  const request = {
    body,
    idempotencyKey: options['idempotency-key'] ?? randomUUID(),
    method: (options.method ?? 'POST').toUpperCase(),
    pathWithQuery: options.path,
    timestamp: options.timestamp ?? String(Math.floor(now / 1000)),
  };
  const headers = {
    'Idempotency-Key': request.idempotencyKey,
    'X-Dandelion-Key-Id': keyId,
    'X-Dandelion-Signature': signRequest(secret, request),
    'X-Dandelion-Timestamp': request.timestamp,
  };

  if (body.length > 0) {
    headers['Content-Type'] = 'application/json';
  }

  return { body, headers, request };
}

export function formatCurl(baseUrl, { body, headers, request }) {
  const parts = ['curl', '-sS', '-i', '-X', request.method];

  for (const [name, value] of Object.entries(headers)) {
    parts.push('-H', shellQuote(`${name}: ${value}`));
  }

  if (body.length > 0) {
    parts.push('--data-binary', shellQuote(body.toString('utf8')));
  }

  parts.push(shellQuote(`${baseUrl.replace(/\/+$/, '')}${request.pathWithQuery}`));
  return parts.join(' ');
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const built = buildRequest(options, process.env);

  if (options.curl) {
    process.stdout.write(`${formatCurl(options.curl, built)}\n`);
    return;
  }

  for (const [name, value] of Object.entries(built.headers)) {
    process.stdout.write(`${name}: ${value}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`dandelion-sign: ${error.message}\n`);
    process.exit(1);
  }
}
