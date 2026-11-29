import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { ADMIN_SERVICES, type AdminService } from '../../admin-session/admin-service';

export class AdminLoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  /** 로그인 화면에서 고른 서비스. 이 서비스 권한이 없으면 403이고 세션을 만들지 않는다. */
  @IsIn(ADMIN_SERVICES)
  service!: AdminService;
}
