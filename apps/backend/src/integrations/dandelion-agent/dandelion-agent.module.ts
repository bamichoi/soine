import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { ChoidolsangAgentController } from './choidolsang-agent.controller';
import { ChoidolsangFollowUpsController } from './choidolsang-follow-ups.controller';
import {
  DANDELION_AGENT_CLOCK,
  DANDELION_AGENT_CONFIG,
  DANDELION_AGENT_FETCH,
  DANDELION_AGENT_SLEEP,
  DandelionAgentClient,
  defaultSleep,
} from './dandelion-agent.client';
import { DandelionAgentService } from './dandelion-agent.service';
import { DandelionAgentActorResolver } from './dandelion-agent-actor';
import { loadDandelionAgentConfig } from './dandelion-agent-config';
import { DandelionAgentDecisionsService } from './dandelion-agent-decisions.service';
import {
  AgentStreamLimiter,
  DANDELION_AGENT_STREAM_LIMITER,
} from './dandelion-agent-stream-limiter';
import { GoodplaceAgentController } from './goodplace-agent.controller';
import { GoodplaceFollowUpsController } from './goodplace-follow-ups.controller';

/**
 * 단델리온 에이전트 대화창·후속 평가 (ADR-0021). soine 백엔드가 단델리온 외부 API를 부른다.
 * 경로는 /admin/<service>/agent, /admin/<service>/follow-ups. 세션 가드 + 서비스 권한을 그대로 쓴다.
 * 설정은 시작할 때 읽어 검증한다. 형식이 틀리면 앱이 시작하지 않고, 키가 없으면 그 서비스만 503이다.
 * ADR-0020의 integrations/dandelion(단델리온 → soine 웹훅)과는 인증 방향이 반대라 섞지 않는다.
 */
@Module({
  controllers: [
    ChoidolsangAgentController,
    GoodplaceAgentController,
    ChoidolsangFollowUpsController,
    GoodplaceFollowUpsController,
  ],
  imports: [AdminAuthModule],
  providers: [
    { provide: DANDELION_AGENT_CONFIG, useFactory: () => loadDandelionAgentConfig(process.env) },
    {
      provide: DANDELION_AGENT_FETCH,
      useValue: (url: string, init: RequestInit) => fetch(url, init),
    },
    { provide: DANDELION_AGENT_SLEEP, useValue: defaultSleep },
    { provide: DANDELION_AGENT_CLOCK, useValue: Date.now },
    { provide: DANDELION_AGENT_STREAM_LIMITER, useFactory: () => new AgentStreamLimiter() },
    DandelionAgentClient,
    DandelionAgentActorResolver,
    DandelionAgentDecisionsService,
    DandelionAgentService,
  ],
})
export class DandelionAgentModule {}
