import { Transform } from 'class-transformer';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { PhoneField, RequiredText, trimToNull } from '../../../goodplace/common/goodplace-fields';
import { ExpectedUpdatedAtField, KeyRequired } from './dandelion-fields';

/** 고객 메모 최대 글자 수(화면 CustomerDto와 같다) */
export const DANDELION_CUSTOMER_MEMO_MAX_LENGTH = 5000;

/**
 * G2 고객 수정(전체 교체). memo 키를 꼭 보내야 한다(값은 null 가능, ADR-0022 G-7).
 * 화면 CustomerDto를 상속하지 않는다(상속하면 memo의 IsOptional이 키 필수 검사를 건너뛴다).
 * 연락처가 다른 고객과 겹치면 409 ALREADY_EXISTS.
 */
export class DandelionUpdateCustomerDto {
  @RequiredText(100)
  name!: string;

  /** 연락처(010 휴대폰). 하이픈·공백은 지운다. */
  @PhoneField()
  phone!: string;

  /** 고객 메모 또는 null. 비우면 null로 저장한다. */
  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsString()
  @MaxLength(DANDELION_CUSTOMER_MEMO_MAX_LENGTH)
  memo!: string | null;

  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}
