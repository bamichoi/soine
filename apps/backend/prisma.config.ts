import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const localDatabaseUrl = 'postgresql://soine:soine_local@localhost:5433/soine?schema=public';

// 운영 DATABASE_URL은 RDS CA로 인증서를 검증하도록 pg(libpq) 방식으로 적는다 (ADR-0017 5절):
//   ...?sslmode=verify-full&sslrootcert=/app/certs/rds-global-bundle.pem
// 앱(Prisma adapter, 세션 저장소)과 스크립트는 pg가 이 값을 그대로 읽는다.
// prisma CLI(마이그레이션 엔진)는 verify-full·sslrootcert를 모르고 검증 없는 TLS로 넘어가므로,
// 같은 뜻의 엔진 형식(sslmode=require&sslaccept=strict&sslcert=<CA 파일>)으로 바꿔 넘긴다.
// 엔진은 sslcert 파일의 첫 인증서만 읽는다. 전체 묶음(114개)의 첫 인증서는 다른 리전 루트라 검증에 실패하므로,
// MIGRATION_SSL_CERT가 있으면 그 파일(RDS 인스턴스 CA의 리전 루트 하나, Dockerfile에서 만든다)을 대신 쓴다.
// SSL 설정이 없는 로컬 주소는 그대로 쓴다.
export function toMigrationEngineUrl(
  databaseUrl: string,
  migrationSslCert = process.env.MIGRATION_SSL_CERT,
): string {
  const url = new URL(databaseUrl);
  const rootCert = url.searchParams.get('sslrootcert');

  if (url.searchParams.get('sslmode') !== 'verify-full' || !rootCert) {
    return databaseUrl;
  }

  url.searchParams.delete('sslrootcert');
  url.searchParams.set('sslmode', 'require');
  url.searchParams.set('sslaccept', 'strict');
  url.searchParams.set('sslcert', migrationSslCert || rootCert);

  return url.toString();
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: toMigrationEngineUrl(process.env.DATABASE_URL ?? localDatabaseUrl),
  },
});
