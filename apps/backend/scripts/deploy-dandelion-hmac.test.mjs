// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
// deploy/deploy.sh의 단델리온 비밀 단계(append_dandelion_hmac, ADR-0020 3-3) 시험.
// 스크립트 전체는 root·docker가 있어야 돌므로, 표시(# >>> dandelion-hmac ~ # <<< dandelion-hmac) 구간만 떼어
// 가짜 aws 명령(SSM 응답을 흉내 냄)으로 돌린다. 비밀 값은 모두 가짜다.
// 실행: pnpm --filter @soine/backend test (node --test)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const DEPLOY_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../deploy/deploy.sh');
const PREFIX = '/soine/prod/dandelion/webhook-hmac/';
const SECRET_A = 'a1'.repeat(32);
const SECRET_B = 'b2'.repeat(32);
const SECRET_C = 'c3'.repeat(32);

function extractStep() {
  const source = readFileSync(DEPLOY_SCRIPT, 'utf8');
  const start = source.indexOf('# >>> dandelion-hmac');
  const end = source.indexOf('# <<< dandelion-hmac');

  assert.ok(start >= 0 && end > start, 'deploy.sh must keep the dandelion-hmac markers');
  return source.slice(start, end);
}

const workDir = mkdtempSync(join(tmpdir(), 'soine-deploy-test-'));
after(() => rmSync(workDir, { force: true, recursive: true }));

/** parameters: [이름, 값][] — aws ssm get-parameters-by-path --output text 처럼 "이름<TAB>값" 줄로 돌려준다. */
function run(parameters) {
  const caseDir = mkdtempSync(join(workDir, 'case-'));
  const ssmFile = join(caseDir, 'ssm.txt');
  const argsFile = join(caseDir, 'args.txt');
  const envFile = join(caseDir, 'backend.env.tmp');
  const fakeAws = join(caseDir, 'aws');

  writeFileSync(ssmFile, parameters.map(([name, value]) => `${name}\t${value}\n`).join(''));
  writeFileSync(envFile, "DATABASE_URL='postgresql://example'\n");
  writeFileSync(fakeAws, `#!/bin/sh\necho "$@" > "${argsFile}"\ncat "${ssmFile}"\n`);
  chmodSync(fakeAws, 0o755);

  const script = [
    'set -euo pipefail',
    'readonly AWS_REGION=ap-northeast-2',
    'readonly SSM_PREFIX=/soine/prod',
    `log() { printf '[deploy] %s\\n' "$*"; }`,
    `die() { printf '[deploy] error: %s\\n' "$*" >&2; exit 1; }`,
    extractStep(),
    `append_dandelion_hmac '${envFile}'`,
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

function assertNoSecretsIn(text) {
  for (const secret of [SECRET_A, SECRET_B, SECRET_C]) {
    assert.ok(!text.includes(secret), 'a secret value was printed');
  }
}

describe('deploy.sh append_dandelion_hmac', () => {
  it('reads the dandelion path and writes DANDELION_HMAC_* names after the backend values', () => {
    const result = run([
      [`${PREFIX}dnd-choidolsang-01`, SECRET_A],
      [`${PREFIX}dnd-choidolsang-01-previous`, SECRET_B],
      [`${PREFIX}dnd-goodplace-01`, SECRET_C],
    ]);

    assert.equal(result.status, 0, result.output);
    assert.match(result.args, /ssm get-parameters-by-path/);
    assert.match(result.args, /--path \/soine\/prod\/dandelion\/webhook-hmac\//);
    assert.match(result.args, /--with-decryption/);
    assert.equal(
      result.env,
      [
        "DATABASE_URL='postgresql://example'",
        `DANDELION_HMAC_DND_CHOIDOLSANG_01='${SECRET_A}'`,
        `DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS='${SECRET_B}'`,
        `DANDELION_HMAC_DND_GOODPLACE_01='${SECRET_C}'`,
        '',
      ].join('\n'),
    );
    assert.match(result.output, /dnd-choidolsang-01 dnd-goodplace-01 \(1 previous\)/);
    assertNoSecretsIn(result.output);
  });

  it('keeps deploying with the integration disabled when there is no parameter', () => {
    const result = run([]);

    assert.equal(result.status, 0, result.output);
    assert.equal(result.env, "DATABASE_URL='postgresql://example'\n");
    assert.match(result.output, /integration disabled/);
  });

  for (const [label, parameters, message] of [
    ['an unknown key id', [[`${PREFIX}dnd-other-01`, SECRET_A]], /invalid dandelion key id/],
    [
      'a key id without two digits',
      [[`${PREFIX}dnd-choidolsang-1`, SECRET_A]],
      /invalid dandelion key id/,
    ],
    [
      'a value that is not 64 hex characters',
      [[`${PREFIX}dnd-choidolsang-01`, 'not-hex']],
      /must be 64 lowercase hex characters/,
    ],
    [
      'an uppercase hex value',
      [[`${PREFIX}dnd-choidolsang-01`, SECRET_A.toUpperCase()]],
      /must be 64 lowercase hex characters/,
    ],
    [
      'a nested parameter path',
      [[`${PREFIX}extra/dnd-choidolsang-01`, SECRET_A]],
      /unexpected SSM parameter path/,
    ],
    [
      'only a previous value',
      [[`${PREFIX}dnd-choidolsang-01-previous`, SECRET_A]],
      /is set without dnd-choidolsang-01/,
    ],
    [
      'the same current and previous value',
      [
        [`${PREFIX}dnd-choidolsang-01`, SECRET_A],
        [`${PREFIX}dnd-choidolsang-01-previous`, SECRET_A],
      ],
      /must differ/,
    ],
  ]) {
    it(`stops the deploy for ${label} without printing the value`, () => {
      const result = run(parameters);

      assert.notEqual(result.status, 0);
      assert.match(result.output, message);
      assertNoSecretsIn(result.output);
    });
  }

  it('refuses DANDELION_HMAC_* keys under the backend path', () => {
    const source = readFileSync(DEPLOY_SCRIPT, 'utf8');

    assert.match(source, /\[\[ "\$key" != DANDELION_HMAC_\* \]\] \|\| die/);
    assert.match(
      source,
      /if \[\[ "\$section" == backend \]\]; then\n\s+append_dandelion_hmac "\$tmp"/,
    );
  });
});
