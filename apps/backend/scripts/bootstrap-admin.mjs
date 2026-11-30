// 인증 로직: 사람이 확정해야 함 (ADR-0017 6절). 방향은 사용자가 정했고, 구현은 PR에서 사람이 검토해 확정한다.
//
// 최초 관리자 계정을 만든다. 배포 때 마이그레이션 뒤 일회성 명령으로 돌린다(앱 시작 때 돌리지 않는다).
// 사용법: pnpm --filter @soine/backend admin:bootstrap  (운영 이미지 안에서는 node scripts/bootstrap-admin.mjs)
//
// - admin.admins에 행이 하나라도 있으면 아무것도 바꾸지 않고 종료 코드 0으로 끝낸다(멱등).
//   이때는 입력값을 보지 않는다. 계정을 만든 뒤 INITIAL_ADMIN_* 값을 지워도 배포가 실패하지 않는다.
// - 관리자가 없으면 입력값을 검증하고, advisory lock을 잡은 트랜잭션 안에서 다시 확인한 뒤
//   admin.admins + admin.admin_service_access를 한 번에 넣는다(동시에 두 번 돌아도 하나만 만든다).
// - 검증·해시 규칙은 scripts/create-admin.mjs와 같다(이메일 형식·254자, 이름 1~100자, 서비스 허용 목록,
//   비밀번호 12~128자, argon2id). 두 스크립트를 함께 고친다.
// - 이메일·비밀번호·해시는 출력하지 않는다.
//
// 입력(환경변수):
//   DATABASE_URL            접속 문자열
//   INITIAL_ADMIN_EMAIL     로그인 이메일. 저장소에 적지 않고 SSM에만 둔다
//   INITIAL_ADMIN_NAME      표시 이름(1~100자)
//   INITIAL_ADMIN_PASSWORD  12~128자. 계정을 만든 뒤 SSM에서 지운다
//   INITIAL_ADMIN_SERVICES  쉼표로 구분한 서비스. 없으면 choidolsang,goodplace(두 서비스 모두)
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import 'dotenv/config';
import argon2 from 'argon2';
import pg from 'pg';

export const ALLOWED_SERVICES = ['choidolsang', 'goodplace'];
export const DEFAULT_SERVICES = 'choidolsang,goodplace';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// 최초 관리자 생성을 한 번에 하나만 하도록 잡는 트랜잭션 잠금 번호. 다른 곳에서 쓰지 않는다.
export const BOOTSTRAP_LOCK_KEY = 170_017_001;

/**
 * 환경변수에서 최초 관리자 입력값을 읽고 검증한다. 오류 메시지에 입력값을 넣지 않는다.
 * @returns {{ ok: true, value: { email: string, name: string, password: string, services: string[] } } | { ok: false, error: string }}
 */
export function readBootstrapInput(env) {
  const email = env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const name = env.INITIAL_ADMIN_NAME?.trim();
  const password = env.INITIAL_ADMIN_PASSWORD;
  const services = [
    ...new Set(
      (env.INITIAL_ADMIN_SERVICES?.trim() || DEFAULT_SERVICES)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      error: 'INITIAL_ADMIN_EMAIL must be a valid email of up to 254 characters.',
    };
  }
  if (!name || name.length > 100) {
    return { ok: false, error: 'INITIAL_ADMIN_NAME must be 1-100 characters.' };
  }
  if (services.length === 0 || !services.every((service) => ALLOWED_SERVICES.includes(service))) {
    return {
      ok: false,
      error: 'INITIAL_ADMIN_SERVICES must be choidolsang, goodplace, or both separated by a comma.',
    };
  }
  if (password === undefined || password === '') {
    return { ok: false, error: 'INITIAL_ADMIN_PASSWORD is required when no admin exists.' };
  }
  if (password.length < 12 || password.length > 128) {
    return { ok: false, error: 'INITIAL_ADMIN_PASSWORD must be 12-128 characters.' };
  }

  return { ok: true, value: { email, name, password, services } };
}

async function countAdmins(client) {
  const result = await client.query('SELECT count(*)::int AS "count" FROM "admin"."admins"');

  return result.rows[0].count;
}

/**
 * 최초 관리자를 만든다. 실제 DB 대신 가짜 client를 넣어 시험할 수 있게 의존성을 받는다.
 * @param {{ env: Record<string, string | undefined>, client: { query: Function }, hashPassword?: (password: string) => Promise<string>, out?: (line: string) => void, err?: (line: string) => void }} options
 * @returns {Promise<'created' | 'skipped' | 'invalid'>}
 */
export async function bootstrapAdmin({
  env,
  client,
  hashPassword = (password) => argon2.hash(password, { type: argon2.argon2id }),
  out = (line) => process.stdout.write(`${line}\n`),
  err = (line) => process.stderr.write(`${line}\n`),
}) {
  // 잠금 없이 먼저 본다. 이미 있으면 입력값을 보지 않고 끝낸다(평소 배포는 여기서 끝난다).
  const existingCount = await countAdmins(client);

  if (existingCount > 0) {
    out(`Initial admin skipped: ${existingCount} admin(s) already exist.`);
    return 'skipped';
  }

  const input = readBootstrapInput(env);

  if (!input.ok) {
    err(input.error);
    return 'invalid';
  }

  const { email, name, password, services } = input.value;
  const passwordHash = await hashPassword(password);

  try {
    await client.query('BEGIN');
    // 트랜잭션이 끝나면 풀리는 잠금. 동시에 돈 다른 실행은 여기서 기다렸다가 아래 확인에서 건너뛴다.
    await client.query('SELECT pg_advisory_xact_lock($1)', [BOOTSTRAP_LOCK_KEY]);
    const lockedCount = await countAdmins(client);

    if (lockedCount > 0) {
      await client.query('ROLLBACK');
      out(`Initial admin skipped: ${lockedCount} admin(s) already exist.`);
      return 'skipped';
    }

    const adminId = randomUUID();

    await client.query(
      'INSERT INTO "admin"."admins" ("id", "email", "name", "passwordHash", "updatedAt") VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)',
      [adminId, email, name, passwordHash],
    );
    // services는 위에서 허용 목록으로 검증했다. 값은 매개변수로 넘기고 enum으로 바꾼다.
    for (const service of services) {
      await client.query(
        'INSERT INTO "admin"."admin_service_access" ("adminId", "service") VALUES ($1, $2::"admin"."admin_service")',
        [adminId, service],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }

  out(`Initial admin created. Services: ${services.join(', ')}`);
  return 'created';
}

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    process.stderr.write('DATABASE_URL is not defined.\n');
    return 1;
  }

  const pool = new pg.Pool({ connectionString, max: 1 });

  try {
    const client = await pool.connect();

    try {
      const result = await bootstrapAdmin({ env: process.env, client });

      return result === 'invalid' ? 1 : 0;
    } finally {
      client.release();
    }
  } catch (error) {
    // 쿼리 매개변수(이메일·해시)는 오류 메시지에 들어가지 않는다. 메시지만 남긴다.
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Initial admin bootstrap failed: ${message}\n`);
    return 1;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
