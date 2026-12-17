import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import session from 'express-session';
import { AdminAccountsModule } from './admin-accounts/admin-accounts.module';
import { AdminAuthModule } from './admin-auth/admin-auth.module';
import { AdminPushModule } from './admin-push/admin-push.module';
import {
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE_MS,
  getAdminSessionSecret,
} from './admin-session/admin-session';
import { AdminSessionModule } from './admin-session/admin-session.module';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { AdminSessionStoreService } from './admin-session/admin-session-store.service';
import { ChoidolsangConceptsModule } from './choidolsang/concepts/concepts.module';
import { ChoidolsangDashboardModule } from './choidolsang/dashboard/dashboard.module';
import { ChoidolsangInquiriesModule } from './choidolsang/inquiries/inquiries.module';
import { ChoidolsangNotificationsModule } from './choidolsang/notifications/notifications.module';
import { ChoidolsangPortfolioModule } from './choidolsang/portfolio/portfolio.module';
import { ChoidolsangReservationsModule } from './choidolsang/reservations/reservations.module';
import { ChoidolsangSalesModule } from './choidolsang/sales/sales.module';
import { AppValidationPipe } from './common/validation-pipe';
import { GoodplaceModule } from './goodplace/goodplace.module';
import { HealthController } from './health.controller';
import { DandelionModule } from './integrations/dandelion/dandelion.module';
import { DandelionAgentModule } from './integrations/dandelion-agent/dandelion-agent.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // 예약 작업(웹 푸시 10분 발송, ADR-0027 4절). 백엔드 첫 예약 작업이다.
    ScheduleModule.forRoot(),
    PrismaModule,
    AdminSessionModule,
    AdminAuthModule,
    AdminAccountsModule,
    ChoidolsangConceptsModule,
    ChoidolsangInquiriesModule,
    GoodplaceModule,
    ChoidolsangReservationsModule,
    ChoidolsangSalesModule,
    ChoidolsangNotificationsModule,
    ChoidolsangDashboardModule,
    // 포트폴리오 사진 관리 /admin/choidolsang/portfolio, 공개 /choidolsang/public/* (ADR-0031).
    ChoidolsangPortfolioModule,
    // 단델리온 연동 API /integrations/dandelion/v1 (ADR-0020). 세션 미들웨어(admin/*)는 붙지 않는다.
    DandelionModule,
    // 단델리온 에이전트 대화창·후속 평가 /admin/<service>/agent, /admin/<service>/follow-ups (ADR-0021).
    DandelionAgentModule,
    // 백오피스 웹 푸시: 기기 구독 /admin/push, 10분 예약 발송 (ADR-0027).
    AdminPushModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new AppValidationPipe({
        forbidNonWhitelisted: true,
        transform: true,
        whitelist: true,
      }),
    },
  ],
})
export class AppModule implements NestModule {
  constructor(private readonly adminSessionStore: AdminSessionStoreService) {}

  configure(consumer: MiddlewareConsumer) {
    const isProduction = process.env.NODE_ENV === 'production';

    // 관리자 세션은 하나다(쿠키 soine.admin.sid, 테이블 admin.admin_sessions). ADR-0014.
    // 세션이 경로에 묶이지 않으므로 서비스 경계는 컨트롤러의 RequireAdminService + AdminSessionGuard가 강제한다.
    consumer
      .apply(
        session({
          cookie: {
            httpOnly: true,
            maxAge: ADMIN_SESSION_MAX_AGE_MS,
            // 백오피스는 /api/admin/* 를 rewrite로 넘기므로 브라우저 기준 경로 전체에 쿠키를 둔다.
            path: '/',
            sameSite: 'lax',
            secure: isProduction,
          },
          name: ADMIN_SESSION_COOKIE_NAME,
          proxy: isProduction,
          resave: false,
          rolling: false,
          saveUninitialized: false,
          secret: getAdminSessionSecret(),
          store: this.adminSessionStore.getStore(),
        }),
      )
      .forRoutes({ method: RequestMethod.ALL, path: 'admin/{*splat}' });
  }
}
