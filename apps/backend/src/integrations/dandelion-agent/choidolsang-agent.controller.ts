import { Controller, UseFilters, UseGuards, UseInterceptors } from '@nestjs/common';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
import { AgentControllerBase } from './agent-controller-base';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAgentService } from './dandelion-agent.service';
import { AgentNoStoreInterceptor, DandelionAgentExceptionFilter } from './dandelion-agent-http';

/** 초이돌상 에이전트 대화창 (ADR-0021). 초이돌상 권한이 있는 관리자만, 초이돌상 키로만 단델리온을 부른다. */
@Controller('admin/choidolsang/agent')
@RequireAdminService('choidolsang')
@UseGuards(AdminSessionGuard)
@UseFilters(DandelionAgentExceptionFilter)
@UseInterceptors(AgentNoStoreInterceptor)
export class ChoidolsangAgentController extends AgentControllerBase {
  protected readonly service = 'choidolsang' as const;

  // biome-ignore lint/complexity/noUselessConstructor: Nest DI가 이 클래스의 생성자 타입 정보(design:paramtypes)를 읽는다.
  constructor(agent: DandelionAgentService) {
    super(agent);
  }
}
