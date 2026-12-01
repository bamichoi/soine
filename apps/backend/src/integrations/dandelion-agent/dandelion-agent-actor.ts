// 직원 정보 헤더 (ADR-0021 2-3). // 사람이 확정해야 함: 단델리온에 보내는 직원 정보.
// - X-Dandelion-Actor-Id: 세션 adminId(= admin.admins.id)
// - X-Dandelion-Actor-Name: admin.admins.name을 encodeURIComponent로 인코딩
// 둘 다 로그인 세션에서 꺼낸다. 브라우저가 보낸 헤더·본문 값은 읽지 않는다.
// X-Dandelion-Actor-Role은 보내지 않는다(단델리온 팀장 확정, 없으면 approver).
import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
import { ACTOR_ID_HEADER, ACTOR_ID_PATTERN, ACTOR_NAME_HEADER } from './dandelion-agent-constants';
import { AgentError } from './dandelion-agent-errors';

export type AgentActor = {
  /** admin.admins.id */
  id: string;
  /** admin.admins.name(그때 이름) */
  name: string;
};

// 명세: 디코딩 후 1~100자, 제어 문자 없음
// biome-ignore lint/suspicious/noControlCharactersInRegex: 제어 문자를 지우려고 일부러 쓴다.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;
const FALLBACK_NAME = '관리자';

/** 단델리온 직원 헤더 두 개. 이 함수 밖에서 헤더 값을 만들지 않는다. */
export function buildActorHeaders(actor: AgentActor): Record<string, string> {
  if (!ACTOR_ID_PATTERN.test(actor.id)) {
    // 세션 id는 UUID라 여기 오지 않는다. 오면 요청을 보내지 않는다.
    throw new AgentError('login_required');
  }

  const name = actor.name.replace(CONTROL_CHARACTERS, ' ').trim().slice(0, 100) || FALLBACK_NAME;

  return {
    [ACTOR_ID_HEADER]: actor.id.toLowerCase(),
    [ACTOR_NAME_HEADER]: encodeURIComponent(name),
  };
}

@Injectable()
export class DandelionAgentActorResolver {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 가드(AdminSessionGuard)를 통과한 요청의 직원. 세션의 adminId로 admin.admins를 한 번 읽는다.
   * 이름이 바뀌면 다음 요청부터 반영된다. 계정이 없으면 401.
   */
  async resolve(request: Request): Promise<AgentActor> {
    const adminId = request.session?.adminId;

    if (!adminId) {
      throw new AgentError('login_required');
    }

    const admin = await this.prisma.admin.findUnique({
      select: { id: true, name: true },
      where: { id: adminId },
    });

    if (!admin) {
      throw new AgentError('login_required');
    }

    return { id: admin.id, name: admin.name };
  }
}
