import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
import type { ChoidolsangDashboard } from './dashboard.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangDashboardService } from './dashboard.service';

/** 대시보드: 올해 달별 상담 대비 예약 전환·중복 예약률(일정 중복 거절 ÷ 전환) (Issue #67) */
@Controller('admin/choidolsang/dashboard')
@RequireAdminService('choidolsang')
@UseGuards(AdminSessionGuard)
export class ChoidolsangDashboardController {
  constructor(private readonly dashboardService: ChoidolsangDashboardService) {}

  @Get()
  get(): Promise<ChoidolsangDashboard> {
    return this.dashboardService.get();
  }
}
