import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangReservationsController } from './reservations.controller';
import { ChoidolsangReservationsService } from './reservations.service';

@Module({
  controllers: [ChoidolsangReservationsController],
  // 단델리온 연동 API(ADR-0020)가 같은 서비스 계층을 쓴다.
  exports: [ChoidolsangReservationsService],
  imports: [AdminAuthModule],
  providers: [ChoidolsangReservationsService],
})
export class ChoidolsangReservationsModule {}
