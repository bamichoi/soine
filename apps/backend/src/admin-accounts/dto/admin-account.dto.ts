import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../../admin-auth/admin-password';
import { ADMIN_SERVICES, type AdminService } from '../../admin-session/admin-service';
import { RequiredText } from '../../goodplace/common/goodplace-fields';
import { ListQueryDto } from '../../goodplace/common/list-query';

export const ACCOUNT_SEARCH_FIELDS = ['all', 'name', 'email'] as const;
export type AccountSearchField = (typeof ACCOUNT_SEARCH_FIELDS)[number];
export const ACCOUNT_SORT_FIELDS = ['name', 'email', 'createdAt'] as const;
export type AccountSortField = (typeof ACCOUNT_SORT_FIELDS)[number];

function lowerCaseEmail({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

/** 서비스 권한 목록: 하나 이상, 중복 없이, 아는 서비스만 */
function ServiceList() {
  return applyDecorators(
    IsArray(),
    ArrayMinSize(1),
    ArrayMaxSize(ADMIN_SERVICES.length),
    ArrayUnique(),
    IsIn(ADMIN_SERVICES, { each: true }),
  );
}

/** 새 비밀번호: create-admin 스크립트와 같은 12~128자 */
function NewPassword() {
  return applyDecorators(
    IsString(),
    MinLength(ADMIN_PASSWORD_MIN_LENGTH),
    MaxLength(ADMIN_PASSWORD_MAX_LENGTH),
  );
}

export class ListAccountsQueryDto extends ListQueryDto {
  @IsOptional()
  @IsIn(ACCOUNT_SEARCH_FIELDS)
  field?: AccountSearchField;

  @IsOptional()
  @IsIn(ACCOUNT_SORT_FIELDS)
  sort?: AccountSortField;
}

/** 계정 만들기 */
export class CreateAccountDto {
  /** 소문자로 바꿔 저장한다. 대소문자만 다른 이메일도 중복이다. */
  @Transform(lowerCaseEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @RequiredText(100)
  name!: string;

  /** 임시 비밀번호. 당사자에게 따로 전달한다. */
  @NewPassword()
  password!: string;

  @ServiceList()
  services!: AdminService[];
}

/** 이름 수정 */
export class UpdateAccountDto {
  @RequiredText(100)
  name!: string;
}

/** 서비스 권한 전체 교체 */
export class ReplaceAccountServicesDto {
  @ServiceList()
  services!: AdminService[];

  /**
   * 요청을 보낸 백오피스 서비스(지금 보고 있는 화면). 자기 계정에서 이 권한은 뺄 수 없다
   * (스스로 그 백오피스에서 잠기지 않게).
   */
  @IsIn(ADMIN_SERVICES)
  currentService!: AdminService;
}

/** 비밀번호 재설정 (임시 비밀번호 직접 입력) */
export class ResetAccountPasswordDto {
  @NewPassword()
  password!: string;
}

/** 푸시 받을 서비스 하나 켜기·끄기 (ADR-0027 2-1-1) */
export class UpdateAccountPushSettingDto {
  @IsBoolean()
  enabled!: boolean;
}
