import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ChoidolsangConceptsModule } from '../../choidolsang/concepts/concepts.module';
import { ChoidolsangInquiriesModule } from '../../choidolsang/inquiries/inquiries.module';
import { ChoidolsangReservationsModule } from '../../choidolsang/reservations/reservations.module';
import { GoodplaceModule } from '../../goodplace/goodplace.module';
import { DandelionChoidolsangActions } from './choidolsang/dandelion-choidolsang.actions';
import { DandelionConceptsController } from './choidolsang/dandelion-concepts.controller';
import { DandelionInquiriesController } from './choidolsang/dandelion-inquiries.controller';
import { DandelionReservationsController } from './choidolsang/dandelion-reservations.controller';
import {
  DANDELION_ACTOR_CONFIG,
  DandelionActorGuard,
  loadDandelionActorConfig,
} from './dandelion-actor';
import { DandelionAuditLogService } from './dandelion-audit-log.service';
import { DandelionExceptionFilter } from './dandelion-exception.filter';
import { DandelionIdempotencyService } from './dandelion-idempotency.service';
import { loadDandelionKeyConfig } from './dandelion-keys';
import { DandelionRateLimiter } from './dandelion-rate-limiter';
import {
  DANDELION_CLOCK,
  DANDELION_KEY_CONFIG,
  DANDELION_RATE_LIMITER,
  DandelionSignatureGuard,
} from './dandelion-signature.guard';
import {
  DandelionChoidolsangOpenApiController,
  DandelionGoodplaceOpenApiController,
} from './openapi.controller';
import { DandelionGoodplaceActions } from './goodplace/dandelion-goodplace.actions';
import { DandelionGoodplaceContractsController } from './goodplace/dandelion-goodplace-contracts.controller';
import { DandelionGoodplaceCustomersController } from './goodplace/dandelion-goodplace-customers.controller';
import { DandelionGoodplaceListingsController } from './goodplace/dandelion-goodplace-listings.controller';
import { DandelionGoodplaceMeetingsController } from './goodplace/dandelion-goodplace-meetings.controller';
import { DandelionPingController } from './ping.controller';

/**
 * 단델리온 연동 API (ADR-0020, ADR-0022). 접두사 /integrations/dandelion/v1.
 * 초이돌상(C1~C12)과 굿플레이스(G1~G16), 공용 P1을 연다. 서명·멱등·키별 서비스 구분은 두 서비스 공통이다.
 * 서비스 작업은 /v1/<서비스>/... 아래에 두고(Issue #57), 공용 ping만 /v1/ping이다.
 * GET /v1/<서비스>/openapi.json은 그 서비스 작업과 ping만 든 연동 명세를 돌려준다(Issue #54·#57).
 * 데이터를 바꾸는 요청은 본문 actor(실행한 직원)를 검증해 감사 로그에 남긴다(ADR-0021 결정 7).
 * 연동 키 설정은 시작할 때 읽어 검증한다. 형식이 틀리면 앱이 시작하지 않는다.
 */
@Module({
  controllers: [
    DandelionPingController,
    DandelionChoidolsangOpenApiController,
    DandelionGoodplaceOpenApiController,
    DandelionInquiriesController,
    DandelionReservationsController,
    DandelionConceptsController,
    DandelionGoodplaceCustomersController,
    DandelionGoodplaceListingsController,
    DandelionGoodplaceMeetingsController,
    DandelionGoodplaceContractsController,
  ],
  imports: [
    ChoidolsangInquiriesModule,
    ChoidolsangReservationsModule,
    ChoidolsangConceptsModule,
    GoodplaceModule,
  ],
  providers: [
    { provide: DANDELION_KEY_CONFIG, useFactory: () => loadDandelionKeyConfig(process.env) },
    { provide: DANDELION_RATE_LIMITER, useFactory: () => new DandelionRateLimiter() },
    { provide: DANDELION_CLOCK, useValue: Date.now },
    // actor 필수 전환 설정(ADR-0021 7-3). 값이 true·false가 아니면 앱이 시작하지 않는다.
    { provide: DANDELION_ACTOR_CONFIG, useFactory: () => loadDandelionActorConfig(process.env) },
    DandelionAuditLogService,
    DandelionIdempotencyService,
    DandelionChoidolsangActions,
    DandelionGoodplaceActions,
    DandelionSignatureGuard,
    DandelionActorGuard,
    // 전역 필터지만 연동 접두사 아래 요청만 연동 오류 형식으로 바꾼다. 나머지는 Nest 기본 처리 그대로.
    { provide: APP_FILTER, useClass: DandelionExceptionFilter },
  ],
})
export class DandelionModule {}
