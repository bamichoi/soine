import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangNotificationsController } from './notifications.controller';
import { ChoidolsangNotificationsService } from './notifications.service';

@Module({
  controllers: [ChoidolsangNotificationsController],
  // 웹 푸시 예약 작업(ADR-0027 4절)이 같은 맞추기 함수를 쓴다.
  exports: [ChoidolsangNotificationsService],
  imports: [AdminAuthModule],
  providers: [ChoidolsangNotificationsService],
})
export class ChoidolsangNotificationsModule {}
