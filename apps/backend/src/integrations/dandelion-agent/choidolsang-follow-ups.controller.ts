import { Controller, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
import { FollowUpsControllerBase } from './agent-controller-base';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAgentService } from './dandelion-agent.service';
import { AgentNoStoreInterceptor, DandelionAgentExceptionFilter } from './dandelion-agent-http';

/** 초이돌상 후속 평가 (ADR-0021 U-2 A, 시작은 ADR-0023). 단델리온에서 그때그때 가져오고 soine에 저장하지 않는다. */
@Controller('admin/choidolsang/follow-ups')
@RequireAdminService('choidolsang')
@UseGuards(AdminSessionGuard)
@UseFilters(DandelionAgentExceptionFilter)
@UseInterceptors(AgentNoStoreInterceptor)
export class ChoidolsangFollowUpsController extends FollowUpsControllerBase {
  protected readonly service = 'choidolsang' as const;

  // biome-ignore lint/complexity/noUselessConstructor: Nest DI가 이 클래스의 생성자 타입 정보(design:paramtypes)를 읽는다.
  constructor(agent: DandelionAgentService) {
    super(agent);
  }
}
