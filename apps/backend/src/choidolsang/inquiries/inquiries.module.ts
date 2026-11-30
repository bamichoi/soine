import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangInquiriesController } from './inquiries.controller';
import { ChoidolsangInquiriesService } from './inquiries.service';

@Module({
  controllers: [ChoidolsangInquiriesController],
  // 단델리온 연동 API(ADR-0020)가 같은 서비스 계층을 쓴다.
  exports: [ChoidolsangInquiriesService],
  imports: [AdminAuthModule],
  providers: [ChoidolsangInquiriesService],
})
export class ChoidolsangInquiriesModule {}
