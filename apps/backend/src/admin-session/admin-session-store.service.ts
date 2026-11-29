import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';

const PostgresSessionStore = connectPgSimple(session);
type PostgresSessionStoreInstance = InstanceType<typeof PostgresSessionStore>;

// 공통 admin 스키마의 admin_sessions 테이블 하나에 모든 서비스의 관리자 세션을 저장한다 (ADR-0014).
@Injectable()
export class AdminSessionStoreService implements OnModuleDestroy {
  private readonly store: PostgresSessionStoreInstance;

  constructor() {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error('DATABASE_URL is not defined');
    }

    this.store = new PostgresSessionStore({
      conObject: { connectionString },
      createTableIfMissing: false,
      pruneSessionInterval: 15 * 60,
      schemaName: 'admin',
      tableName: 'admin_sessions',
    });
  }

  getStore(): PostgresSessionStoreInstance {
    return this.store;
  }

  onModuleDestroy() {
    this.store.close();
  }
}
