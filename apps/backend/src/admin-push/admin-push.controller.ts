import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminSessionGuard, RequireAnyAdminService } from '../admin-auth/admin-session.guard';
import type { PushSubscriptionState } from './admin-push.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { AdminPushService } from './admin-push.service';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { PushEndpointDto, PushSubscriptionDto } from './dto/push-subscription.dto';

function getAdminId(request: Request): string {
  const adminId = request.session?.adminId;

  // 가드가 먼저 확인하므로 정상이면 여기 오지 않는다.
  if (!adminId) {
    throw new UnauthorizedException('Login required');
  }

  return adminId;
}

// 기기 웹 푸시 구독 API (ADR-0027 3절). 서비스 공통이라 admin/<service>/ 밖에 두고,
// 로그인했고 어느 서비스든 권한이 있는 관리자면 통과한다(controller-guards.spec.ts가 확인한다).
// 모든 동작은 세션 관리자 본인의 구독만 다룬다. 받을 서비스 설정은 계정 API(push-settings)에서 바꾼다.
// 사람이 확정해야 함: 구독 API 권한(본인 제한)과 endpoint 검증.
@Controller('admin/push')
@RequireAnyAdminService()
@UseGuards(AdminSessionGuard)
export class AdminPushController {
  constructor(private readonly pushService: AdminPushService) {}

  /** VAPID 공개키. 설정이 없으면 503 push_unavailable */
  @Get('config')
  getConfig(): { publicKey: string } {
    return this.pushService.getConfig();
  }

  /** 이 기기 구독 저장. 허용 안 된 endpoint·틀린 키는 400, 기기 10대가 넘으면 409 */
  @Put('subscription')
  subscribe(
    @Body() body: PushSubscriptionDto,
    @Req() request: Request,
  ): Promise<PushSubscriptionState> {
    return this.pushService.subscribe(getAdminId(request), body, request.headers['user-agent']);
  }

  /** 이 기기 구독 상태. 내 구독이 아니면 404 */
  @Post('subscription/status')
  @HttpCode(HttpStatus.OK)
  status(@Body() body: PushEndpointDto, @Req() request: Request): Promise<PushSubscriptionState> {
    return this.pushService.status(getAdminId(request), body.endpoint);
  }

  /** 이 기기에서 끄기. 없어도 204 */
  @Post('subscription/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Body() body: PushEndpointDto, @Req() request: Request): Promise<void> {
    return this.pushService.unsubscribe(getAdminId(request), body.endpoint);
  }

  /** 이 기기에만 시험 알림. 내 구독이 아니면 404, 10초 안에 다시 누르면 429 */
  @Post('subscription/test')
  @HttpCode(HttpStatus.ACCEPTED)
  test(@Body() body: PushEndpointDto, @Req() request: Request): Promise<void> {
    return this.pushService.sendTest(getAdminId(request), body.endpoint);
  }
}
