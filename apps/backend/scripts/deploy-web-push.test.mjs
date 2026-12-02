// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(VAPID_*)을 그대로 쓴다.
// deploy/deploy.sh의 웹 푸시 VAPID 키 단계(append_web_push, ADR-0027 9절) 시험.
// 표시(# >>> web-push ~ # <<< web-push) 구간만 떼어 가짜 aws 명령(SSM 응답 흉내)으로 돌린다.
// 키 값은 모두 길이만 맞춘 가짜다. 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const DEPLOY_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy/deploy.sh');
const PREFIX = '/soine/prod/web-push/';
const PUBLIC_KEY = `B${'p'.repeat(86)}`;
const PRIVATE_KEY = `s${'k'.repeat(42)}`;

function extractStep() {
  const source = readFileSync(DEPLOY_SCRIPT, 'utf8');
  const start = source.indexOf('# >>> web-push');
  const end = source.indexOf('# <<< web-push');

  assert.ok(start >= 0 && end > start, 'deploy.sh must keep the web-push markers');
  return source.slice(start, end);
}

const workDir = mkdtempSync(join(tmpdir(), 'soine-deploy-web-push-test-'));
after(() => rmSync(workDir, { force: true, recursive: true }));

/** rows: [이름, 종류, 값][] — "이름<TAB>종류<TAB>값" 줄로 돌려준다. */
function run(rows) {
  const caseDir = mkdtempSync(join(workDir, 'case-'));
  const paramFile = join(caseDir, 'params.txt');
  const argsFile = join(caseDir, 'args.txt');
  const envFile = join(caseDir, 'backend.env.tmp');
  const fakeAws = join(caseDir, 'aws');

  writeFileSync(paramFile, rows.map((row) => `${row.join('\t')}\n`).join(''));
  writeFileSync(envFile, "DATABASE_URL='postgresql://example'\n");
  writeFileSync(
    fakeAws,
    ['#!/bin/sh', `echo "$@" >> "${argsFile}"`, `cat "${paramFile}"`, ''].join('\n'),
  );
  chmodSync(fakeAws, 0o755);

  const script = [
    'set -euo pipefail',
    'readonly AWS_REGION=ap-northeast-2',
    'readonly SSM_PREFIX=/soine/prod',
    `log() { printf '[deploy] %s\\n' "$*"; }`,
    `die() { printf '[deploy] error: %s\\n' "$*" >&2; exit 1; }`,
    extractStep(),
    `append_web_push '${envFile}'`,
  ].join('\n');
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${caseDir}:${process.env.PATH}` },
  });

  return {
    args: readFileSync(argsFile, 'utf8'),
    env: readFileSync(envFile, 'utf8'),
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
  };
}

function assertNoValuesIn(text) {
  for (const value of [PUBLIC_KEY, PRIVATE_KEY]) {
    assert.ok(!text.includes(value), 'a VAPID key was printed');
  }
}

const PRIVATE_ROW = [`${PREFIX}VAPID_PRIVATE_KEY`, 'SecureString', PRIVATE_KEY];
const PUBLIC_ROW = [`${PREFIX}VAPID_PUBLIC_KEY`, 'String', PUBLIC_KEY];

describe('deploy.sh append_web_push', () => {
  it('writes both VAPID keys after the backend values', () => {
    const result = run([PRIVATE_ROW, PUBLIC_ROW]);

    assert.equal(result.status, 0, result.output);
    assert.match(result.args, /--path \/soine\/prod\/web-push\/ --with-decryption/);
    assert.equal(
      result.env,
      [
        "DATABASE_URL='postgresql://example'",
        `VAPID_PUBLIC_KEY='${PUBLIC_KEY}'`,
        `VAPID_PRIVATE_KEY='${PRIVATE_KEY}'`,
        '',
      ].join('\n'),
    );
    assert.match(result.output, /web push keys: set/);
    assertNoValuesIn(result.output);
  });

  it('keeps deploying with push disabled when there is no parameter', () => {
    const result = run([]);

    assert.equal(result.status, 0, result.output);
    assert.equal(result.env, "DATABASE_URL='postgresql://example'\n");
    assert.match(result.output, /push disabled/);
  });

  for (const [label, rows, message] of [
    ['only the private key', [PRIVATE_ROW], /VAPID_PUBLIC_KEY is required/],
    ['only the public key', [PUBLIC_ROW], /VAPID_PRIVATE_KEY is required/],
    [
      'a private key that is not a SecureString',
      [[`${PREFIX}VAPID_PRIVATE_KEY`, 'String', PRIVATE_KEY], PUBLIC_ROW],
      /must be a SecureString/,
    ],
    [
      'a public key that is not a String',
      [PRIVATE_ROW, [`${PREFIX}VAPID_PUBLIC_KEY`, 'SecureString', PUBLIC_KEY]],
      /must be a String/,
    ],
    [
      'a private key with the wrong length',
      [[`${PREFIX}VAPID_PRIVATE_KEY`, 'SecureString', `${PRIVATE_KEY}x`], PUBLIC_ROW],
      /43 base64url characters/,
    ],
    [
      'a public key with the wrong characters',
      [PRIVATE_ROW, [`${PREFIX}VAPID_PUBLIC_KEY`, 'String', `${PUBLIC_KEY.slice(1)}=`]],
      /87 base64url characters/,
    ],
    [
      'another name under web-push',
      [PRIVATE_ROW, PUBLIC_ROW, [`${PREFIX}VAPID_SUBJECT`, 'String', 'mailto:x@example.test']],
      /only VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY/,
    ],
    [
      'a nested path',
      [[`${PREFIX}x/VAPID_PRIVATE_KEY`, 'SecureString', PRIVATE_KEY], PUBLIC_ROW],
      /unexpected SSM parameter path/,
    ],
  ]) {
    it(`stops the deploy for ${label} without printing the value`, () => {
      const result = run(rows);

      assert.notEqual(result.status, 0);
      assert.match(result.output, message);
      assertNoValuesIn(result.output);
    });
  }

  it('refuses VAPID_* keys under the backend path and runs after the dandelion steps', () => {
    const source = readFileSync(DEPLOY_SCRIPT, 'utf8');

    assert.match(source, /\[\[ "\$key" != VAPID_\* \]\] \|\| die/);
    assert.match(source, /append_dandelion_external "\$tmp"\n\s+append_web_push "\$tmp"/);
  });
});
