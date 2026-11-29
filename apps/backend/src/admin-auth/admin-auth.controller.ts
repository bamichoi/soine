import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ADMIN_SESSION_COOKIE_NAME } from '../admin-session/admin-session';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { AdminAuthService, type AdminProfile } from './admin-auth.service';
import { AdminSessionGuard, RequireAnyAdminService } from './admin-session.guard';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { AdminLoginDto } from './dto/admin-login.dto';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { ChangeOwnPasswordDto } from './dto/change-own-password.dto';

function regenerateSession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

function saveSession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.save((error) => (error ? reject(error) : resolve()));
  });
}

function destroySession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

// 관리자 로그인은 하나다(ADR-0014). 세션 미들웨어는 admin/* 전체에 하나만 붙는다. app.module.ts 참고.
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly adminAuthService: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() body: AdminLoginDto, @Req() request: Request): Promise<AdminProfile> {
    // 실패(401·429·403)하면 여기서 예외가 나가므로 세션을 만들지 않는다.
    const admin = await this.adminAuthService.login(body.email, body.password, body.service);

    // 세션 고정 공격을 막기 위해 로그인 성공 시 세션 ID를 새로 발급한다.
    await regenerateSession(request);
    request.session.adminId = admin.id;
    await saveSession(request);

    return admin;
  }

  @Get('me')
  async me(@Req() request: Request): Promise<AdminProfile> {
    const adminId = request.session.adminId;

    if (!adminId) {
      throw new UnauthorizedException('Login required');
    }

    const admin = await this.adminAuthService.findProfile(adminId);

    if (!admin) {
      await destroySession(request);
      throw new UnauthorizedException('Login required');
    }

    return admin;
  }

  /**
   * 내 비밀번호 바꾸기 (ADR-0015). 이 컨트롤러는 공개 경로지만 이 메서드만 로그인을 확인한다.
   * 현재 비밀번호가 틀리면 400. 바꾸면 지금 세션만 남기고 이 계정의 다른 세션을 지운다.
   */
  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireAnyAdminService()
  @UseGuards(AdminSessionGuard)
  async changePassword(@Body() body: ChangeOwnPasswordDto, @Req() request: Request): Promise<void> {
    const adminId = request.session.adminId;

    if (!adminId) {
      throw new UnauthorizedException('Login required');
    }

    await this.adminAuthService.changeOwnPassword(
      adminId,
      body.currentPassword,
      body.newPassword,
      request.sessionID,
    );
  }

  // 세션이 하나이므로 모든 서비스에서 함께 로그아웃된다.
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await destroySession(request);
    response.clearCookie(ADMIN_SESSION_COOKIE_NAME, { path: '/' });
  }
}
