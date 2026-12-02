import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { GoodplaceContractsController } from './contracts/contracts.controller';
import { GoodplaceContractsService } from './contracts/contracts.service';
import { GoodplaceCustomersController } from './customers/customers.controller';
import { GoodplaceCustomersService } from './customers/customers.service';
import { GoodplaceDashboardController } from './dashboard/dashboard.controller';
import { GoodplaceDashboardService } from './dashboard/dashboard.service';
import { GoodplaceIncomeController } from './income/income.controller';
import { GoodplaceIncomeService } from './income/income.service';
import { GoodplaceListingsController } from './listings/listings.controller';
import { GoodplaceListingsService } from './listings/listings.service';
import { GoodplaceMeetingsController } from './meetings/meetings.controller';
import { GoodplaceMeetingsService } from './meetings/meetings.service';
import { GoodplaceNotificationsController } from './notifications/notifications.controller';
import { GoodplaceNotificationsService } from './notifications/notifications.service';
import { GoodplaceScheduleController } from './schedule/schedule.controller';
import { GoodplaceScheduleService } from './schedule/schedule.service';

/** 굿플레이스(부동산 중개) 백오피스 API */
@Module({
  controllers: [
    GoodplaceContractsController,
    GoodplaceCustomersController,
    GoodplaceDashboardController,
    GoodplaceIncomeController,
    GoodplaceListingsController,
    GoodplaceMeetingsController,
    GoodplaceNotificationsController,
    GoodplaceScheduleController,
  ],
  // 단델리온 연동 API(ADR-0022 결정 4)가 같은 서비스 계층을 쓴다.
  // 웹 푸시 예약 작업(ADR-0027 4절)은 알림 맞추기 함수를 쓴다.
  exports: [
    GoodplaceContractsService,
    GoodplaceCustomersService,
    GoodplaceListingsService,
    GoodplaceMeetingsService,
    GoodplaceNotificationsService,
  ],
  imports: [AdminAuthModule],
  providers: [
    GoodplaceContractsService,
    GoodplaceCustomersService,
    GoodplaceDashboardService,
    GoodplaceIncomeService,
    GoodplaceListingsService,
    GoodplaceMeetingsService,
    GoodplaceNotificationsService,
    GoodplaceScheduleService,
  ],
})
export class GoodplaceModule {}
