import { Type } from 'class-transformer';
import { IsNotEmpty, IsObject, IsString, MaxLength, ValidateNested } from 'class-validator';
import { PUSH_ENDPOINT_MAX_LENGTH } from '../push-subscription-rules';

// 기기 구독 API 본문 (ADR-0027 3절). 모양(길이)만 여기서 보고, 허용 호스트·키 바이트 수는 서비스가 확인한다.
// endpoint는 기기를 부르는 열쇠와 같아 주소창에 넣지 않고 늘 본문으로 받는다.

class PushSubscriptionKeysDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  p256dh!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  auth!: string;
}

/** 이 기기 구독 저장 */
export class PushSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PUSH_ENDPOINT_MAX_LENGTH)
  endpoint!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys!: PushSubscriptionKeysDto;
}

/** 이 기기 구독 조회·끄기·시험 */
export class PushEndpointDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PUSH_ENDPOINT_MAX_LENGTH)
  endpoint!: string;
}
