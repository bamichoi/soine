import { Logger, Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module';
import { ChoidolsangNotificationsModule } from '../choidolsang/notifications/notifications.module';
import { GoodplaceModule } from '../goodplace/goodplace.module';
import { AdminPushController } from './admin-push.controller';
import { AdminPushService } from './admin-push.service';
import { loadPushConfig } from './push-config';
import { PushDispatchJob } from './push-dispatch.job';
import { PushDispatchService } from './push-dispatch.service';
import { PUSH_CONFIG, PUSH_SENDER, webPushSender } from './push-sender';

/** VAPID 설정을 읽는다. 없거나 틀리면 푸시만 끄고 앱은 그대로 시작한다(값은 로그에 쓰지 않는다). */
function createPushConfig() {
  const result = loadPushConfig(process.env);

  if (result.kind === 'enabled') {
    return result.config;
  }

  const logger = new Logger('AdminPushModule');

  if (result.reason === 'missing') {
    logger.log('web push disabled: VAPID keys are not set');
  } else {
    logger.error(`web push disabled: VAPID keys are ${result.reason}`);
  }

  return null;
}

/**
 * 백오피스 웹 푸시 (ADR-0027). 기기 구독 API(admin/push)와 10분 예약 발송 작업.
 * 관리자별 받을 서비스는 계정 API(admin/accounts/:id/push-settings/:service)에 있다.
 */
@Module({
  controllers: [AdminPushController],
  imports: [AdminAuthModule, ChoidolsangNotificationsModule, GoodplaceModule],
  providers: [
    { provide: PUSH_CONFIG, useFactory: createPushConfig },
    { provide: PUSH_SENDER, useValue: webPushSender },
    AdminPushService,
    PushDispatchService,
    PushDispatchJob,
  ],
})
export class AdminPushModule {}
