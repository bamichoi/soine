// 브라우저 → soine 요청 본문·쿼리 (ADR-0021 1-2, 9-1). 전역 ValidationPipe(whitelist, forbidNonWhitelisted)가
// 모르는 필드(actor, service, 키, 주소 등)를 400으로 막는다. 단델리온으로는 이 필드만 다시 만들어 보낸다.
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AGENT_CURSOR_MAX_LENGTH,
  AGENT_LIST_LIMIT_MAX,
  AGENT_MESSAGE_MAX_LENGTH,
  AGENT_TITLE_MAX_LENGTH,
} from '../dandelion-agent-constants';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** 새 대화(첫 질문과 함께). 단델리온 POST /conversations {message, title?} */
export class CreateAgentConversationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(AGENT_MESSAGE_MAX_LENGTH)
  message!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(AGENT_TITLE_MAX_LENGTH)
  title?: string;
}

/** 다음 질문. 단델리온 POST /conversations/{id}/messages {message}. history는 보내지 않는다. */
export class AddAgentMessageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(AGENT_MESSAGE_MAX_LENGTH)
  message!: string;
}

/** 목록 쿼리(커서 방식). 단델리온에 넘기는 쿼리는 이 두 개뿐이다. */
export class AgentListQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(AGENT_CURSOR_MAX_LENGTH)
  // 커서는 단델리온이 준 불투명한 값. 보이는 ASCII만 받는다(주소 조작 방지).
  @Matches(/^[\x21-\x7e]+$/)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(AGENT_LIST_LIMIT_MAX)
  limit?: number;
}
