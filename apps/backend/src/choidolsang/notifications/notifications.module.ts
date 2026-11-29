import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangNotificationsController } from './notifications.controller';
import { ChoidolsangNotificationsService } from './notifications.service';

@Module({
  controllers: [ChoidolsangNotificationsController],
  imports: [AdminAuthModule],
  providers: [ChoidolsangNotificationsService],
})
export class ChoidolsangNotificationsModule {}
