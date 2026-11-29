// 백오피스 관리자 계정을 만든다 (ADR-0014, ADR-0015). 첫 계정을 만들 때 쓰고, 그 뒤로는 백오피스 '계정' 메뉴를 쓴다.
// 계정은 공통 admin.admins에 저장하고, 쓸 수 있는 서비스를 admin.admin_service_access에 함께 넣는다(한 트랜잭션).
// 사용법: pnpm --filter @soine/backend admin:create -- <services> <email> <name>
//   services: 처음 줄 서비스 권한. choidolsang, goodplace 또는 쉼표로 여러 개 (예: choidolsang,goodplace)
// 이메일이 이미 있으면(대소문자 무시) 실패로 멈춘다(기존 계정에 권한을 더하지 않는다. 권한은 '계정' 메뉴에서 바꾼다).
// ADMIN_PASSWORD 환경변수가 있으면 그 값을 쓰고, 없으면 임시 비밀번호를 생성해 한 번만 출력한다.
import { randomBytes, randomUUID } from 'node:crypto';
import 'dotenv/config';
import argon2 from 'argon2';
import pg from 'pg';

const SERVICES = new Set(['choidolsang', 'goodplace']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const [rawServices, rawEmail, name] = process.argv
  .slice(2)
  .filter((argument) => argument !== '--')
  .map((argument) => argument.trim());
const services = [
  ...new Set(
    (rawServices ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ),
];
const email = rawEmail?.toLowerCase();
const connectionString = process.env.DATABASE_URL;
const providedPassword = process.env.ADMIN_PASSWORD;

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

if (services.length === 0 || !services.every((service) => SERVICES.has(service))) {
  fail(
    'Usage: pnpm --filter @soine/backend admin:create -- <services> <email> <name>\n' +
      'services: choidolsang, goodplace, or both separated by a comma (choidolsang,goodplace)',
  );
} else if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
  fail('A valid email of up to 254 characters is required.');
} else if (!name || name.length > 100) {
  fail('The name must be 1-100 characters.');
} else if (
  providedPassword !== undefined &&
  (providedPassword.length < 12 || providedPassword.length > 128)
) {
  fail('ADMIN_PASSWORD must be 12-128 characters.');
} else if (!connectionString) {
  fail('DATABASE_URL is not defined.');
} else {
  const password = providedPassword ?? `${randomBytes(15).toString('base64url')}aA1!`;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();

  try {
    const adminId = randomUUID();

    await client.query('BEGIN');
    // 옛 데이터에 대소문자만 다른 이메일이 있을 수 있어 소문자로 한 번 더 확인한다.
    const existing = await client.query(
      'SELECT 1 FROM "admin"."admins" WHERE lower("email") = $1 LIMIT 1',
      [email],
    );

    if (existing.rowCount > 0) {
      throw Object.assign(new Error('duplicate email'), { code: '23505' });
    }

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
    process.stdout.write(
      `Admin created.\nServices: ${services.join(', ')}\nEmail: ${email}\nName: ${name}\n`,
    );
    if (providedPassword === undefined) {
      process.stdout.write(
        `Temporary password: ${password}\nStore this password now. It will not be shown again.\n`,
      );
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);

    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      fail(`Admin email "${email}" already exists.`);
    } else {
      throw error;
    }
  } finally {
    client.release();
    await pool.end();
  }
}
