// 에이전트·후속 평가 공통 처리 (ADR-0021 1-1). 서비스 이름은 컨트롤러가 상수로 넘긴다.
// 요청 경로·본문·헤더에서 서비스를 읽지 않는다(키를 고르는 근거가 브라우저 입력이 되지 않게).
// soine은 대화·이벤트·후속 평가를 저장하지 않는다. 승인·거절 기록만 남긴다(6-4).
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminService } from '../../admin-session/admin-service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import {
  type AgentCall,
  type AgentSleep,
  agentPath,
  DANDELION_AGENT_CLOCK,
  DANDELION_AGENT_SLEEP,
  DandelionAgentClient,
} from './dandelion-agent.client';
import type { AgentActor } from './dandelion-agent-actor';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAgentActorResolver } from './dandelion-agent-actor';
import {
  AGENT_RUN_IN_PROGRESS_RETRY_MS,
  AGENT_SUGGESTION_TIMEOUT_MS,
} from './dandelion-agent-constants';
import type { AgentDecision } from './dandelion-agent-decisions.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionAgentDecisionsService } from './dandelion-agent-decisions.service';
import { AgentError, type FollowUpOp, mapFollowUpError } from './dandelion-agent-errors';
import { buildFollowUpInput, buildMetricSuggestionInput } from './dandelion-agent-follow-ups';
import { writeAgentLog } from './dandelion-agent-log';
import {
  sanitizeAddMessage,
  sanitizeApprove,
  sanitizeCancel,
  sanitizeConversationDetail,
  sanitizeConversationList,
  sanitizeCreateConversation,
  sanitizeFollowUpCandidates,
  sanitizeFollowUpDetail,
  sanitizeFollowUpList,
  sanitizeFollowUpStart,
  sanitizeMe,
  sanitizeMetricObjects,
  sanitizeMetricSuggestion,
  sanitizeReject,
  sanitizeRun,
} from './dandelion-agent-sanitize';
import { expressSink, relaySse, SSE_RESPONSE_HEADERS } from './dandelion-agent-sse';
import {
  type AgentStreamLimiter,
  DANDELION_AGENT_STREAM_LIMITER,
} from './dandelion-agent-stream-limiter';
import type {
  AddAgentMessageDto,
  AgentListQueryDto,
  CreateAgentConversationDto,
} from './dto/agent-request.dto';
import type { CreateFollowUpDto, FollowUpMetricSuggestionDto } from './dto/follow-up-request.dto';

@Injectable()
export class DandelionAgentService {
  constructor(
    private readonly client: DandelionAgentClient,
    private readonly actors: DandelionAgentActorResolver,
    private readonly decisions: DandelionAgentDecisionsService,
    @Inject(DANDELION_AGENT_STREAM_LIMITER) private readonly limiter: AgentStreamLimiter,
    @Inject(DANDELION_AGENT_SLEEP) private readonly sleep: AgentSleep,
    @Inject(DANDELION_AGENT_CLOCK) private readonly now: () => number,
  ) {}

  /** 연결 확인(GET /me). 키가 없으면 503 agent_unavailable. */
  async me(service: AdminService, request: Request) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.call(service, actor, 'me', 'GET', agentPath('me')),
    );
    return sanitizeMe(body);
  }

  async createConversation(
    service: AdminService,
    request: Request,
    idempotencyKey: string,
    dto: CreateAgentConversationDto,
  ) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.call(service, actor, 'conversations.create', 'POST', agentPath('conversations')),
      body: dto.title === undefined ? { message: dto.message } : dto,
      idempotencyKey,
    });
    return sanitizeCreateConversation(body);
  }

  /**
   * 다음 질문. 앞 실행이 막 끝난 직후 409 run_in_progress가 올 수 있어(명세 흐름 3)
   * 1.5초 뒤 같은 멱등 키로 한 번만 다시 보낸다. 그래도 409면 브라우저에 그대로 알린다.
   */
  async addMessage(
    service: AdminService,
    request: Request,
    conversationId: string,
    idempotencyKey: string,
    dto: AddAgentMessageDto,
  ) {
    const actor = await this.actorFor(service, request);
    const call: AgentCall = {
      ...this.call(
        service,
        actor,
        'conversations.messages',
        'POST',
        agentPath('conversations', conversationId, 'messages'),
      ),
      body: { message: dto.message },
      idempotencyKey,
    };

    try {
      return sanitizeAddMessage((await this.client.json(call)).body);
    } catch (error) {
      if (!(error instanceof AgentError && error.code === 'run_in_progress')) {
        throw error;
      }
    }

    await this.sleep(AGENT_RUN_IN_PROGRESS_RETRY_MS);
    return sanitizeAddMessage((await this.client.json(call)).body);
  }

  async listConversations(service: AdminService, request: Request, query: AgentListQueryDto) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.call(service, actor, 'conversations.list', 'GET', agentPath('conversations')),
      query: { cursor: query.cursor, limit: query.limit },
    });
    return sanitizeConversationList(body);
  }

  async getConversation(service: AdminService, request: Request, conversationId: string) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.call(
        service,
        actor,
        'conversations.get',
        'GET',
        agentPath('conversations', conversationId),
      ),
    );
    return sanitizeConversationDetail(body);
  }

  async getRun(service: AdminService, request: Request, runId: string) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.call(service, actor, 'runs.get', 'GET', agentPath('runs', runId)),
    );
    return sanitizeRun(body);
  }

  /** 중지. 이미 실행된 액션은 되돌려지지 않는다(화면이 안내). 자동 재시도 없음. */
  async cancelRun(service: AdminService, request: Request, runId: string) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.call(service, actor, 'runs.cancel', 'POST', agentPath('runs', runId, 'cancel')),
    );
    return sanitizeCancel(body);
  }

  /**
   * 승인·거절 (ADR-0021 5, 6-4). // 사람이 확정해야 함: 서비스 권한이 있는 관리자 누구나 승인할 수 있다(U-16 A).
   * 브라우저의 Idempotency-Key를 그대로 넘기고 자동 재시도하지 않는다(401 이전 키 한 번은 예외).
   * 거절 사유는 보내지 않는다(디자인 결정). 결과와 상관없이 soine 기록을 한 줄 남긴다.
   */
  async decide(
    service: AdminService,
    request: Request,
    actionRequestId: string,
    idempotencyKey: string,
    decision: AgentDecision,
  ) {
    const actor = await this.actorFor(service, request);
    const startedAt = this.now();
    const base = {
      actionRequestId,
      adminId: actor.id,
      adminName: actor.name,
      decision,
      idempotencyKey,
      requestId: randomUUID(),
      service,
    };

    try {
      const { body } = await this.client.json({
        ...this.call(
          service,
          actor,
          `action_requests.${decision}`,
          'POST',
          agentPath('action-requests', actionRequestId, decision),
        ),
        idempotencyKey,
      });
      const result = decision === 'approve' ? sanitizeApprove(body) : sanitizeReject(body);
      // 승인은 실행이 실패해도 200 + error(사용자용 문장)로 온다.
      const failed = 'error' in result && result.error !== null;

      await this.decisions.record({
        ...base,
        durationMs: this.now() - startedAt,
        errorCode: failed ? 'action_failed' : null,
        outcome: failed ? 'failed' : 'succeeded',
        statusCode: 200,
      });
      return result;
    } catch (error) {
      const agentError = error instanceof AgentError ? error : new AgentError('internal_error');

      await this.decisions.record({
        ...base,
        durationMs: this.now() - startedAt,
        errorCode: agentError.code,
        outcome: agentError.status >= 500 ? 'failed' : 'rejected',
        statusCode: agentError.status,
      });
      throw error;
    }
  }

  async listFollowUps(service: AdminService, request: Request, query: AgentListQueryDto) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.call(service, actor, 'follow_ups.list', 'GET', agentPath('follow-ups')),
      query: { cursor: query.cursor, limit: query.limit },
    });
    return sanitizeFollowUpList(body);
  }

  async getFollowUp(service: AdminService, request: Request, followUpId: string) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.call(service, actor, 'follow_ups.get', 'GET', agentPath('follow-ups', followUpId)),
    );
    return sanitizeFollowUpDetail(body);
  }

  // ── 후속 평가 시작 (ADR-0023). soine DB에 아무것도 쓰지 않는다(누가 시작했는지도 남기지 않음, 결정 6 R-A).
  // 사람이 확정해야 함: 서비스 권한이 있는 관리자 누구나 시작할 수 있다(역할 검사 없음, 사용자 결정).

  /** F1 평가 대상 후보(최근 실행 100개). GET이라 429는 한 번 다시. */
  async listFollowUpCandidates(service: AdminService, request: Request) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.followUpCall(service, actor, 'candidates', 'GET', agentPath('follow-ups', 'candidates')),
    );
    return sanitizeFollowUpCandidates(body);
  }

  /** F2 지표에 쓸 객체와 속성 */
  async listMetricObjects(service: AdminService, request: Request) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json(
      this.followUpCall(
        service,
        actor,
        'metric_objects',
        'GET',
        agentPath('follow-ups', 'metric-objects'),
      ),
    );
    return sanitizeMetricObjects(body);
  }

  /**
   * F3 평가 시작(등록하고 바로 관찰). 되돌릴 수 없다(화면이 확인 창으로 묻는다).
   * 브라우저 Idempotency-Key를 그대로 넘기고 자동 재시도하지 않는다(401 이전 키 한 번은 예외).
   */
  async createFollowUp(
    service: AdminService,
    request: Request,
    idempotencyKey: string,
    dto: CreateFollowUpDto,
  ) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.followUpCall(service, actor, 'create', 'POST', agentPath('follow-ups')),
      body: buildFollowUpInput(dto),
      idempotencyKey,
    });
    return sanitizeFollowUpStart(body);
  }

  /** F4 '등록됨' 평가 시작. 본문은 보내지 않는다. 자동 재시도 없음. */
  async startFollowUp(
    service: AdminService,
    request: Request,
    followUpId: string,
    idempotencyKey: string,
  ) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.followUpCall(
        service,
        actor,
        'start',
        'POST',
        agentPath('follow-ups', followUpId, 'start'),
      ),
      idempotencyKey,
    });
    return sanitizeFollowUpStart(body);
  }

  /**
   * F5 지표 자동 생성(단델리온 #63). 저장이 없어 멱등 키를 보내지 않는다. 시간 한도 30초, 자동 재시도 없음.
   * AI 토큰을 쓴다(단델리온 하루 한도 429는 그대로 넘긴다).
   */
  async suggestMetric(service: AdminService, request: Request, dto: FollowUpMetricSuggestionDto) {
    const actor = await this.actorFor(service, request);
    const { body } = await this.client.json({
      ...this.followUpCall(
        service,
        actor,
        'suggest',
        'POST',
        agentPath('follow-ups', 'metric-suggestion'),
      ),
      body: buildMetricSuggestionInput(dto),
      timeoutMs: AGENT_SUGGESTION_TIMEOUT_MS,
    });
    return sanitizeMetricSuggestion(body);
  }

  /**
   * 실행 이벤트 SSE 중계 (ADR-0021 4). 위쪽 연결이 200이 아니면 SSE 헤더를 쓰기 전에 JSON 오류로 끝낸다.
   * 연결 한도: 1인·서비스당 3개(넘으면 가장 오래된 연결을 닫음), 전체 25개(넘으면 503 agent_busy).
   */
  async streamEvents(service: AdminService, request: Request, res: Response, runId: string) {
    const actor = await this.actorFor(service, request);
    const downstreamGone = new AbortController();
    let kickRelay: (() => void) | null = null;
    let kicked = false;
    const slot = this.limiter.acquire(service, actor.id, () => {
      kicked = true;
      kickRelay?.();
      downstreamGone.abort();
    });
    const onClose = () => downstreamGone.abort();
    res.on('close', onClose);

    try {
      const stream = await this.client.openStream(
        this.call(service, actor, 'runs.events', 'GET', agentPath('runs', runId, 'events')),
        downstreamGone.signal,
      );
      res.off('close', onClose);

      if (res.destroyed || res.writableEnded) {
        stream.abort();
        return;
      }

      res.status(200);

      for (const [name, value] of Object.entries(SSE_RESPONSE_HEADERS)) {
        res.setHeader(name, value);
      }

      res.flushHeaders();
      res.socket?.setNoDelay(true);
      writeAgentLog('dandelion_agent.stream_open', {
        adminId: actor.id,
        open: this.limiter.open,
        service,
      });

      const startedAt = this.now();
      const result = await relaySse({
        abortUpstream: stream.abort,
        onAuthFailure: () =>
          this.client.reportAuthFailure(service, 'runs.events', 'unauthenticated'),
        registerKick: (kick) => {
          kickRelay = kick;

          if (kicked) {
            kick();
          }
        },
        sink: expressSink(res),
        upstream: stream.response.body!,
      });

      writeAgentLog('dandelion_agent.stream_closed', {
        adminId: actor.id,
        durationMs: this.now() - startedAt,
        events: result.events,
        reason: result.reason,
        service,
      });
    } finally {
      res.off('close', onClose);
      slot.release();
    }
  }

  /** 키가 없으면 DB를 읽기 전에 503. 그다음 세션 직원(admin.admins)을 읽는다. */
  private actorFor(service: AdminService, request: Request): Promise<AgentActor> {
    if (!this.client.isAvailable(service)) {
      return Promise.reject(new AgentError('agent_unavailable'));
    }

    return this.actors.resolve(request);
  }

  /** 후속 평가 호출: 로그 op는 follow_ups.<op>, 오류는 op별 대응(ADR-0023 8)을 먼저 본다. */
  private followUpCall(
    service: AdminService,
    actor: AgentActor,
    op: FollowUpOp,
    method: 'GET' | 'POST',
    path: string,
  ): AgentCall {
    return {
      ...this.call(service, actor, `follow_ups.${op}`, method, path),
      mapError: (status, code) => mapFollowUpError(op, status, code),
    };
  }

  private call(
    service: AdminService,
    actor: AgentActor,
    op: string,
    method: 'GET' | 'POST',
    path: string,
  ): AgentCall {
    return { actor, method, op, path, service };
  }
}
