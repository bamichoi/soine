import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  ManwonField,
  PhoneField,
  RequiredText,
  trimToNull,
} from '../../../goodplace/common/goodplace-fields';
import { ExpectedUpdatedAtField, KeyRequired } from './dandelion-fields';

/** 매물 특징 최대 글자 수(화면 ListingDto와 같다) */
export const DANDELION_LISTING_FEATURES_MAX_LENGTH = 5000;

/**
 * G4 매물 수정(전체 교체). 선택 항목(hasParking, restroomCount, features)도 키를 꼭 보내야 한다
 * (값은 null 가능, ADR-0022 G-7). 화면 ListingDto를 상속하지 않는다(상속하면 IsOptional이 키 필수 검사를 건너뛴다).
 * 항목과 범위는 ListingDto와 같다. 금액은 만원 단위다. 상태는 계약에 따라 바뀌므로 받지 않는다.
 */
export class DandelionUpdateListingDto {
  @RequiredText(100)
  name!: string;

  @RequiredText(300)
  address!: string;

  /** 면적(㎡, 소수 둘째 자리까지) */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000)
  areaM2!: number;

  @RequiredText(50)
  floor!: string;

  /** 임대료(만원) */
  @ManwonField()
  rent!: number;

  /** 보증금(만원) */
  @ManwonField()
  deposit!: number;

  /** 권리금(만원) */
  @ManwonField()
  premium!: number;

  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @IsBoolean()
  hasParking!: boolean | null;

  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(100)
  restroomCount!: number | null;

  @KeyRequired()
  @ValidateIf((_object, value) => value !== null)
  @Transform(trimToNull)
  @IsString()
  @MaxLength(DANDELION_LISTING_FEATURES_MAX_LENGTH)
  features!: string | null;

  @RequiredText(100)
  clientName!: string;

  @PhoneField()
  clientPhone!: string;

  @ExpectedUpdatedAtField()
  expectedUpdatedAt!: string;
}
