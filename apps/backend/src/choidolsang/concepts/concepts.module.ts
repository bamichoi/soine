import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangConceptsController } from './concepts.controller';
import { ChoidolsangConceptsService } from './concepts.service';

@Module({
  controllers: [ChoidolsangConceptsController],
  // 단델리온 연동 API(ADR-0020)가 같은 서비스 계층을 쓴다.
  exports: [ChoidolsangConceptsService],
  imports: [AdminAuthModule],
  providers: [ChoidolsangConceptsService],
})
export class ChoidolsangConceptsModule {}
