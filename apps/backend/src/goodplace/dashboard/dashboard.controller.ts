import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
import type { GoodplaceDashboard } from './dashboard.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceDashboardService } from './dashboard.service';

/** 대시보드: 올해 달별 미팅 대비 계약 성사, 전체 미팅 유입 경로 (Issue #67) */
@Controller('admin/goodplace/dashboard')
@RequireAdminService('goodplace')
@UseGuards(AdminSessionGuard)
export class GoodplaceDashboardController {
  constructor(private readonly dashboardService: GoodplaceDashboardService) {}

  @Get()
  get(): Promise<GoodplaceDashboard> {
    return this.dashboardService.get();
  }
}
