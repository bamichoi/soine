import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangDashboardController } from './dashboard.controller';
import { ChoidolsangDashboardService } from './dashboard.service';

@Module({
  controllers: [ChoidolsangDashboardController],
  imports: [AdminAuthModule],
  providers: [ChoidolsangDashboardService],
})
export class ChoidolsangDashboardModule {}
