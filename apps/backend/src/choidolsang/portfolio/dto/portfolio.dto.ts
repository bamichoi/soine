import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const PORTFOLIO_ALT_MAX_LENGTH = 80;
/** 가장 큰 묶음(아카이브 사진)의 최대 장수 */
export const PORTFOLIO_ORDER_MAX_COUNT = 40;

/** 사진 설명·초점 고치기. 보낸 값만 바꾼다. alt를 null이나 빈 글로 보내면 비운다(기본 문구를 쓴다). */
export class UpdatePortfolioPhotoDto {
  @IsOptional()
  @IsString()
  @MaxLength(PORTFOLIO_ALT_MAX_LENGTH)
  alt?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  focalX?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  focalY?: number;
}

/** 묶음 자리 사진 전부의 새 순서 */
export class ReorderPortfolioPhotosDto {
  @IsArray()
  @ArrayMaxSize(PORTFOLIO_ORDER_MAX_COUNT)
  @IsUUID('all', { each: true })
  photoIds!: string[];
}
