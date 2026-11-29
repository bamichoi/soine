import { IsString, MaxLength, MinLength } from 'class-validator';
import { ADMIN_PASSWORD_MAX_LENGTH, ADMIN_PASSWORD_MIN_LENGTH } from '../admin-password';

/** 내 비밀번호 바꾸기 */
export class ChangeOwnPasswordDto {
  /** 지금 비밀번호. 맞아야 바꾼다. */
  @IsString()
  @MinLength(1)
  @MaxLength(ADMIN_PASSWORD_MAX_LENGTH)
  currentPassword!: string;

  @IsString()
  @MinLength(ADMIN_PASSWORD_MIN_LENGTH)
  @MaxLength(ADMIN_PASSWORD_MAX_LENGTH)
  newPassword!: string;
}
