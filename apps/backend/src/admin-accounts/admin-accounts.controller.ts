import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminSessionGuard, RequireAnyAdminService } from '../admin-auth/admin-session.guard';
import { type AdminService, isAdminService } from '../admin-session/admin-service';
import type { AdminAccount, AdminAccountListResponse } from './admin-accounts.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { AdminAccountsService } from './admin-accounts.service';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import {
  CreateAccountDto,
  ListAccountsQueryDto,
  ReplaceAccountServicesDto,
  ResetAccountPasswordDto,
  UpdateAccountDto,
  UpdateAccountPushSettingDto,
} from './dto/admin-account.dto';

/** 주소의 계정 ID. UUID가 아니면 없는 계정과 같게 404 */
const AccountId = () =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/** 주소의 서비스 이름. 모르는 서비스면 404 */
export function parseServiceParam(value: unknown): AdminService {
  if (!isAdminService(value)) {
    throw new NotFoundException('Unknown service');
  }

  return value;
}

const ServiceParam = () => Param('service', { transform: parseServiceParam });

function getActorId(request: Request): string {
  const adminId = request.session?.adminId;

  // 가드가 먼저 확인하므로 정상이면 여기 오지 않는다.
  if (!adminId) {
    throw new UnauthorizedException('Login required');
  }

  return adminId;
}

// 관리자 계정 메뉴 (ADR-0015). 계정은 서비스 공통이라 admin/<service>/ 밖에 두고,
// 로그인했고 어느 서비스든 권한이 있는 관리자면 통과한다(controller-guards.spec.ts가 확인한다).
// 사람이 확정해야 함: 인증·계정·삭제 로직.
@Controller('admin/accounts')
@RequireAnyAdminService()
@UseGuards(AdminSessionGuard)
export class AdminAccountsController {
  constructor(private readonly accountsService: AdminAccountsService) {}

  @Get()
  list(@Query() query: ListAccountsQueryDto): Promise<AdminAccountListResponse> {
    return this.accountsService.list(query);
  }

  /** 이메일이 겹치면 409 */
  @Post()
  create(@Body() body: CreateAccountDto): Promise<AdminAccount> {
    return this.accountsService.create(body);
  }

  @Get(':id')
  findOne(@AccountId() id: string): Promise<AdminAccount> {
    return this.accountsService.findOne(id);
  }

  /** 이름 수정 */
  @Patch(':id')
  update(@AccountId() id: string, @Body() body: UpdateAccountDto): Promise<AdminAccount> {
    return this.accountsService.rename(id, body.name);
  }

  /** 서비스 권한 전체 교체. 자기 계정에서 지금 서비스 권한을 빼면 409 */
  @Put(':id/services')
  replaceServices(
    @AccountId() id: string,
    @Body() body: ReplaceAccountServicesDto,
    @Req() request: Request,
  ): Promise<AdminAccount> {
    return this.accountsService.replaceServices(
      id,
      body.services,
      getActorId(request),
      body.currentService,
    );
  }

  /**
   * 푸시 받을 서비스 하나 켜기·끄기 (ADR-0027 2-1-1). 본인·다른 관리자 모두 이 API로 바꾼다.
   * 그 계정에 그 서비스 권한이 없으면 400, 계정이 없으면 404. 바꾼 사람·시각을 남긴다.
   * 사람이 확정해야 함: 로그인한 관리자 누구나 다른 관리자의 푸시 설정을 바꿀 수 있다(ADR-0015 2절, ADR-0027 8절 D-7).
   */
  @Put(':id/push-settings/:service')
  updatePushSetting(
    @AccountId() id: string,
    @ServiceParam() service: AdminService,
    @Body() body: UpdateAccountPushSettingDto,
    @Req() request: Request,
  ): Promise<AdminAccount> {
    return this.accountsService.setPushEnabled(id, service, body.enabled, getActorId(request));
  }

  /** 비밀번호 재설정. 그 계정의 세션을 모두 지운다. 자기 계정이면 409 */
  @Post(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  resetPassword(
    @AccountId() id: string,
    @Body() body: ResetAccountPasswordDto,
    @Req() request: Request,
  ): Promise<void> {
    return this.accountsService.resetPassword(id, body.password, getActorId(request));
  }

  @Post(':id/unlock')
  @HttpCode(HttpStatus.OK)
  unlock(@AccountId() id: string): Promise<AdminAccount> {
    return this.accountsService.unlock(id);
  }

  /** 계정 삭제(되돌릴 수 없음). 자기 자신이면 409 */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@AccountId() id: string, @Req() request: Request): Promise<void> {
    return this.accountsService.remove(id, getActorId(request));
  }
}
