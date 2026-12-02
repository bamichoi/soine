import { Body, Controller, Delete, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { LogRecordDto } from '../../../goodplace/common/log-record.dto';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { AddMeetingListingDto } from '../../../goodplace/meetings/dto/meeting.dto';
import { DandelionActorGuard } from '../dandelion-actor';
import { DANDELION_SERVICE_ROUTES } from '../dandelion-constants';
import { DandelionEmptyBodyPipe } from '../dandelion-empty-body.pipe';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionIdempotencyService } from '../dandelion-idempotency.service';
import { sendDandelionReply } from '../dandelion-reply';
import {
  type AuthenticatedDandelionContext,
  DandelionAction,
  DandelionContext,
  DandelionService,
} from '../dandelion-request';
import { DandelionSignatureGuard } from '../dandelion-signature.guard';
import { DandelionUuidPipe } from '../dandelion-uuid.pipe';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import {
  DandelionAddMeetingScheduleDto,
  DandelionCreateMeetingDto,
  DandelionResumeMeetingDto,
  DandelionStopMeetingDto,
  DandelionUpdateMeetingDto,
  DandelionUpdateMeetingRecordDto,
  DandelionUpdateMeetingScheduleDto,
} from '../dto/dandelion-goodplace-meeting.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

// 미팅 삭제, "미팅 결과" 같은 서비스에 없는 동작, 상태 직접 변경은 만들지 않는다(ADR-0022 4-2 고친 점 7).
// 미팅 일정 지우기도 열지 않는다(ADR-0026 결정 7: 외부에서 지우는 동작은 만들지 않는다).
@Controller(`${DANDELION_SERVICE_ROUTES.goodplace}/meetings`)
@DandelionService('goodplace')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionGoodplaceMeetingsController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionGoodplaceActions,
  ) {}

  /** G5 */
  @Post()
  @DandelionAction('meeting.create', { targetType: 'meeting' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: DandelionCreateMeetingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createMeeting(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G6 */
  @Put(':meetingId')
  @DandelionAction('meeting.update', { targetParam: 'meetingId', targetType: 'meeting' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: DandelionUpdateMeetingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateMeeting(tx, meetingId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G17 미팅 일정 더하기 */
  @Post(':meetingId/schedules')
  @DandelionAction('meeting.schedule.add', { targetParam: 'meetingId', targetType: 'meeting' })
  async addSchedule(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: DandelionAddMeetingScheduleDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.addMeetingSchedule(tx, meetingId, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G18 미팅 일정 고치기 */
  @Put(':meetingId/schedules/:scheduleId')
  @DandelionAction('meeting.schedule.update', { targetParam: 'meetingId', targetType: 'meeting' })
  async updateSchedule(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Param('scheduleId', DandelionUuidPipe) scheduleId: string,
    @Body() body: DandelionUpdateMeetingScheduleDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateMeetingSchedule(tx, meetingId, scheduleId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G7 */
  @Post(':meetingId/records')
  @DandelionAction('meeting.record.add', { targetParam: 'meetingId', targetType: 'meeting' })
  async addRecord(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: LogRecordDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.addMeetingRecord(tx, meetingId, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G8 */
  @Put(':meetingId/records/:recordId')
  @DandelionAction('meeting.record.update', { targetParam: 'meetingId', targetType: 'meeting' })
  async updateRecord(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Param('recordId', DandelionUuidPipe) recordId: string,
    @Body() body: DandelionUpdateMeetingRecordDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateMeetingRecord(tx, meetingId, recordId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G9 (이미 있는 매물이면 그대로 두고 added: false). 동작이라 200이다. */
  @Post(':meetingId/listings')
  @DandelionAction('meeting.listing.add', { targetParam: 'meetingId', targetType: 'meeting' })
  async addListing(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: AddMeetingListingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.addMeetingListing(tx, meetingId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /**
   * G10 빈 본문 DELETE(actor·context만 보낼 수 있다). 연결 행 물리 삭제.
   * 사람이 확정해야 함: 데이터 삭제(ADR-0022 G-5).
   */
  @Delete(':meetingId/listings/:listingId')
  @DandelionAction('meeting.listing.remove', { targetParam: 'meetingId', targetType: 'meeting' })
  async removeListing(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Param('listingId', DandelionUuidPipe) listingId: string,
    @Body(DandelionEmptyBodyPipe) _body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.removeMeetingListing(tx, meetingId, listingId),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G11 */
  @Post(':meetingId/stop')
  @DandelionAction('meeting.stop', { targetParam: 'meetingId', targetType: 'meeting' })
  async stop(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: DandelionStopMeetingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.stopMeeting(tx, meetingId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G12 */
  @Post(':meetingId/resume')
  @DandelionAction('meeting.resume', { targetParam: 'meetingId', targetType: 'meeting' })
  async resume(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('meetingId', DandelionUuidPipe) meetingId: string,
    @Body() body: DandelionResumeMeetingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.resumeMeeting(tx, meetingId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
