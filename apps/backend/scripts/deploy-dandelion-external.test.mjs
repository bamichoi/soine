// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_AGENT_*)을 그대로 쓴다.
// deploy/deploy.sh의 단델리온 외부 API 키·주소 단계(append_dandelion_external, ADR-0021 3-2) 시험.
// 표시(# >>> dandelion-external ~ # <<< dandelion-external) 구간만 떼어 가짜 aws 명령(SSM 응답 흉내)으로 돌린다.
// 키·주소 값은 모두 가짜다. 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const DEPLOY_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy/deploy.sh');
const KEY_PREFIX = '/soine/prod/dandelion/external-key/';
const API_PREFIX = '/soine/prod/dandelion/external-api/';
const KEY_A = `dek_aaaaaaaaaaaa_${'A'.repeat(43)}`;
const KEY_B = `dek_bbbbbbbbbbbb_${'B'.repeat(43)}`;
const KEY_C = `dek_cccccccccccc_${'C'.repeat(43)}`;
const BASE_URL = 'https://agent.example.test/external/v1';

function extractStep() {
  const source = readFileSync(DEPLOY_SCRIPT, 'utf8');
  const start = source.indexOf('# >>> dandelion-external');
  const end = source.indexOf('# <<< dandelion-external');

  assert.ok(start >= 0 && end > start, 'deploy.sh must keep the dandelion-external markers');
  return source.slice(start, end);
}

const workDir = mkdtempSync(join(tmpdir(), 'soine-deploy-external-test-'));
after(() => rmSync(workDir, { force: true, recursive: true }));

/** keys, api: [이름, 종류, 값][] — 경로(--path)에 따라 "이름<TAB>종류<TAB>값" 줄을 돌려준다. */
function run(keys, api = []) {
  const caseDir = mkdtempSync(join(workDir, 'case-'));
  const keyFile = join(caseDir, 'keys.txt');
  const apiFile = join(caseDir, 'api.txt');
  const argsFile = join(caseDir, 'args.txt');
  const envFile = join(caseDir, 'backend.env.tmp');
  const fakeAws = join(caseDir, 'aws');
  const lines = (rows) => rows.map((row) => `${row.join('\t')}\n`).join('');

  writeFileSync(keyFile, lines(keys));
  writeFileSync(apiFile, lines(api));
  writeFileSync(envFile, "DATABASE_URL='postgresql://example'\n");
  writeFileSync(
    fakeAws,
    [
      '#!/bin/sh',
      `echo "$@" >> "${argsFile}"`,
      'case "$*" in',
      `  *external-key/*) cat "${keyFile}" ;;`,
      `  *external-api/*) cat "${apiFile}" ;;`,
      'esac',
      '',
    ].join('\n'),
  );
  chmodSync(fakeAws, 0o755);

  const script = [
    'set -euo pipefail',
    'readonly AWS_REGION=ap-northeast-2',
    'readonly SSM_PREFIX=/soine/prod',
    `log() { printf '[deploy] %s\\n' "$*"; }`,
    `die() { printf '[deploy] error: %s\\n' "$*" >&2; exit 1; }`,
    extractStep(),
    `append_dandelion_external '${envFile}'`,
  ].join('\n');
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${caseDir}:${process.env.PATH}` },
  });

  return {
    args: (() => {
      try {
        return readFileSync(argsFile, 'utf8');
      } catch {
        return '';
      }
    })(),
    env: readFileSync(envFile, 'utf8'),
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
  };
}

function assertNoValuesIn(text) {
  for (const value of [KEY_A, KEY_B, KEY_C, BASE_URL, 'agent.example']) {
    assert.ok(!text.includes(value), 'a key or the base url was printed');
  }
}

describe('deploy.sh append_dandelion_external', () => {
  it('writes DANDELION_AGENT_* keys and the base url after the backend values', () => {
    const result = run(
      [
        [`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A],
        [`${KEY_PREFIX}choidolsang-previous`, 'SecureString', KEY_B],
        [`${KEY_PREFIX}goodplace`, 'SecureString', KEY_C],
      ],
      [[`${API_PREFIX}BASE_URL`, 'String', BASE_URL]],
    );

    assert.equal(result.status, 0, result.output);
    assert.match(result.args, /--path \/soine\/prod\/dandelion\/external-key\/ --with-decryption/);
    assert.match(result.args, /--path \/soine\/prod\/dandelion\/external-api\//);
    assert.equal(
      result.env,
      [
        "DATABASE_URL='postgresql://example'",
        `DANDELION_AGENT_KEY_CHOIDOLSANG='${KEY_A}'`,
        `DANDELION_AGENT_KEY_CHOIDOLSANG_PREVIOUS='${KEY_B}'`,
        `DANDELION_AGENT_KEY_GOODPLACE='${KEY_C}'`,
        `DANDELION_AGENT_BASE_URL='${BASE_URL}'`,
        '',
      ].join('\n'),
    );
    assert.match(result.output, /choidolsang goodplace \(1 previous\), base url: set/);
    assertNoValuesIn(result.output);
  });

  it('keeps deploying with the agent disabled when there is no parameter', () => {
    const result = run([]);

    assert.equal(result.status, 0, result.output);
    assert.equal(result.env, "DATABASE_URL='postgresql://example'\n");
    assert.match(result.output, /agent disabled\), base url: none/);
  });

  const url = [[`${API_PREFIX}BASE_URL`, 'String', BASE_URL]];

  for (const [label, keys, api, message] of [
    ['an unknown name', [[`${KEY_PREFIX}other`, 'SecureString', KEY_A]], url, /invalid name/],
    [
      'a nested path',
      [[`${KEY_PREFIX}x/choidolsang`, 'SecureString', KEY_A]],
      url,
      /unexpected SSM parameter path/,
    ],
    [
      'a key that is not a SecureString',
      [[`${KEY_PREFIX}choidolsang`, 'String', KEY_A]],
      url,
      /must be a SecureString/,
    ],
    [
      'a key with the wrong format',
      [[`${KEY_PREFIX}choidolsang`, 'SecureString', 'not-a-key']],
      url,
      /must look like dek_/,
    ],
    [
      'only a previous key',
      [[`${KEY_PREFIX}goodplace-previous`, 'SecureString', KEY_A]],
      url,
      /goodplace-previous is set without goodplace/,
    ],
    [
      'the same current and previous key',
      [
        [`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A],
        [`${KEY_PREFIX}choidolsang-previous`, 'SecureString', KEY_A],
      ],
      url,
      /must differ/,
    ],
    [
      'a key without a base url',
      [[`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A]],
      [],
      /BASE_URL is required/,
    ],
    [
      'an http base url',
      [[`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A]],
      [[`${API_PREFIX}BASE_URL`, 'String', 'http://agent.example.test/external/v1']],
      /must be an https:\/\/ URL/,
    ],
    [
      'a base url with a trailing slash',
      [[`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A]],
      [[`${API_PREFIX}BASE_URL`, 'String', `${BASE_URL}/`]],
      /without a trailing/,
    ],
    [
      'a SecureString base url',
      [[`${KEY_PREFIX}choidolsang`, 'SecureString', KEY_A]],
      [[`${API_PREFIX}BASE_URL`, 'SecureString', BASE_URL]],
      /must be a String/,
    ],
    [
      'another name under external-api',
      [],
      [[`${API_PREFIX}OTHER`, 'String', BASE_URL]],
      /only BASE_URL is allowed/,
    ],
  ]) {
    it(`stops the deploy for ${label} without printing the value`, () => {
      const result = run(keys, api);

      assert.notEqual(result.status, 0);
      assert.match(result.output, message);
      assertNoValuesIn(result.output);
    });
  }

  it('refuses DANDELION_AGENT_* keys under the backend path and runs after the hmac step', () => {
    const source = readFileSync(DEPLOY_SCRIPT, 'utf8');

    assert.match(source, /\[\[ "\$key" != DANDELION_AGENT_\* \]\] \|\| die/);
    assert.match(source, /append_dandelion_hmac "\$tmp"\n\s+append_dandelion_external "\$tmp"/);
  });
});
