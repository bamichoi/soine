// 서비스별 에이전트·후속 평가 컨트롤러의 공통 처리 (ADR-0021 1-1, 1-2).
// 경로·가드·서비스 상수는 서비스별 컨트롤러(choidolsang-agent.controller.ts 등)가 단다.
// controller-guards.spec.ts가 서비스별 컨트롤러마다 AdminSessionGuard + 경로에 맞는 RequireAdminService를 확인한다.
import { Body, Get, HttpCode, HttpStatus, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AdminService } from '../../admin-session/admin-service';
import type { DandelionAgentService } from './dandelion-agent.service';
import { AgentIdPipe, EmptyBodyPipe, IdempotencyKey } from './dandelion-agent-http';
// biome-ignore lint/style/useImportType: ValidationPipe가 DTO 클래스(design:paramtypes)를 읽어야 검증한다.
import {
  AddAgentMessageDto,
  AgentListQueryDto,
  CreateAgentConversationDto,
} from './dto/agent-request.dto';
// biome-ignore lint/style/useImportType: ValidationPipe가 DTO 클래스(design:paramtypes)를 읽어야 검증한다.
import { CreateFollowUpDto, FollowUpMetricSuggestionDto } from './dto/follow-up-request.dto';

export abstract class AgentControllerBase {
  /** 서비스는 컨트롤러 상수. 요청 경로·본문·헤더에서 읽지 않는다. */
  protected abstract readonly service: AdminService;

  constructor(protected readonly agent: DandelionAgentService) {}

  /** 연결 확인. 키가 없으면 503 agent_unavailable. */
  @Get('me')
  me(@Req() request: Request) {
    return this.agent.me(this.service, request);
  }

  /** 새 대화(첫 질문과 함께) → 201 */
  @Post('conversations')
  @HttpCode(HttpStatus.CREATED)
  createConversation(
    @Req() request: Request,
    @IdempotencyKey() idempotencyKey: string,
    @Body() dto: CreateAgentConversationDto,
  ) {
    return this.agent.createConversation(this.service, request, idempotencyKey, dto);
  }

  /** 내 대화 목록(그 직원의 대화만, 단델리온이 거른다) */
  @Get('conversations')
  listConversations(@Req() request: Request, @Query() query: AgentListQueryDto) {
    return this.agent.listConversations(this.service, request, query);
  }

  @Get('conversations/:conversationId')
  getConversation(
    @Req() request: Request,
    @Param('conversationId', AgentIdPipe) conversationId: string,
  ) {
    return this.agent.getConversation(this.service, request, conversationId);
  }

  /** 다음 질문 → 202 */
  @Post('conversations/:conversationId/messages')
  @HttpCode(HttpStatus.ACCEPTED)
  addMessage(
    @Req() request: Request,
    @Param('conversationId', AgentIdPipe) conversationId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Body() dto: AddAgentMessageDto,
  ) {
    return this.agent.addMessage(this.service, request, conversationId, idempotencyKey, dto);
  }

  @Get('runs/:runId')
  getRun(@Req() request: Request, @Param('runId', AgentIdPipe) runId: string) {
    return this.agent.getRun(this.service, request, runId);
  }

  /** 실행 이벤트(SSE). Express 응답을 직접 쓴다(ADR-0021 4-1). */
  @Get('runs/:runId/events')
  events(
    @Req() request: Request,
    @Res() response: Response,
    @Param('runId', AgentIdPipe) runId: string,
  ): Promise<void> {
    return this.agent.streamEvents(this.service, request, response, runId);
  }

  @Post('runs/:runId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelRun(@Req() request: Request, @Param('runId', AgentIdPipe) runId: string) {
    return this.agent.cancelRun(this.service, request, runId);
  }

  /** 승인. 사람이 확정해야 함 */
  @Post('action-requests/:actionRequestId/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Req() request: Request,
    @Param('actionRequestId', AgentIdPipe) actionRequestId: string,
    @IdempotencyKey() idempotencyKey: string,
  ) {
    return this.agent.decide(this.service, request, actionRequestId, idempotencyKey, 'approve');
  }

  /** 거절(사유는 보내지 않는다). 사람이 확정해야 함 */
  @Post('action-requests/:actionRequestId/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Req() request: Request,
    @Param('actionRequestId', AgentIdPipe) actionRequestId: string,
    @IdempotencyKey() idempotencyKey: string,
  ) {
    return this.agent.decide(this.service, request, actionRequestId, idempotencyKey, 'reject');
  }
}

export abstract class FollowUpsControllerBase {
  protected abstract readonly service: AdminService;

  constructor(protected readonly agent: DandelionAgentService) {}

  /** 후속 평가 목록(사업체 전체, 커서). 결과별 거르기는 화면이 받은 목록에서 한다(명세에 쿼리 없음). */
  @Get()
  list(@Req() request: Request, @Query() query: AgentListQueryDto) {
    return this.agent.listFollowUps(this.service, request, query);
  }

  // 고정 경로(candidates, metric-objects, metric-suggestion)를 :followUpId보다 먼저 선언한다
  // (AgentIdPipe가 UUID가 아니면 400을 내므로 순서가 틀리면 고정 경로가 깨진다. ADR-0023 2).

  /** F1 평가 대상 후보 */
  @Get('candidates')
  candidates(@Req() request: Request) {
    return this.agent.listFollowUpCandidates(this.service, request);
  }

  /** F2 지표에 쓸 객체와 속성 */
  @Get('metric-objects')
  metricObjects(@Req() request: Request) {
    return this.agent.listMetricObjects(this.service, request);
  }

  /** F5 지표 자동 생성 → 200. 멱등 키 없음, 30초 */
  @Post('metric-suggestion')
  @HttpCode(HttpStatus.OK)
  suggestMetric(@Req() request: Request, @Body() dto: FollowUpMetricSuggestionDto) {
    return this.agent.suggestMetric(this.service, request, dto);
  }

  /** F3 평가 시작(등록하고 바로 관찰) → 201. 되돌릴 수 없다. 사람이 확정해야 함 */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Req() request: Request,
    @IdempotencyKey() idempotencyKey: string,
    @Body() dto: CreateFollowUpDto,
  ) {
    return this.agent.createFollowUp(this.service, request, idempotencyKey, dto);
  }

  @Get(':followUpId')
  get(@Req() request: Request, @Param('followUpId', AgentIdPipe) followUpId: string) {
    return this.agent.getFollowUp(this.service, request, followUpId);
  }

  /** F4 '등록됨' 평가 시작 → 200. 본문을 받지 않는다. 사람이 확정해야 함 */
  @Post(':followUpId/start')
  @HttpCode(HttpStatus.OK)
  start(
    @Req() request: Request,
    @Param('followUpId', AgentIdPipe) followUpId: string,
    @IdempotencyKey() idempotencyKey: string,
    @Body(EmptyBodyPipe) _body: undefined,
  ) {
    return this.agent.startFollowUp(this.service, request, followUpId, idempotencyKey);
  }
}
