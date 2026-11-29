import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';

/** 관리자 계정 메뉴 API (서비스 공통, ADR-0015) */
@Module({
  controllers: [AdminAccountsController],
  imports: [AdminAuthModule],
  providers: [AdminAccountsService],
})
export class AdminAccountsModule {}
