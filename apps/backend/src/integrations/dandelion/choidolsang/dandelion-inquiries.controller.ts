import { Body, Controller, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { InquiryRecordDto } from '../../../choidolsang/inquiries/dto/inquiry-record.dto';
import { DANDELION_SERVICE_ROUTES } from '../dandelion-constants';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionIdempotencyService } from '../dandelion-idempotency.service';
import { sendDandelionReply } from '../dandelion-reply';
import {
  type AuthenticatedDandelionContext,
  DandelionAction,
  DandelionContext,
  DandelionService,
} from '../dandelion-request';
import { DandelionActorGuard } from '../dandelion-actor';
import { DandelionSignatureGuard } from '../dandelion-signature.guard';
import { DandelionUuidPipe } from '../dandelion-uuid.pipe';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import {
  DandelionCreateInquiryDto,
  DandelionInquiryStatusDto,
  DandelionUpdateInquiryDto,
} from '../dto/dandelion-inquiry.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionChoidolsangActions } from './dandelion-choidolsang.actions';

// 문의 삭제는 만들지 않는다(서비스에 없는 동작, D-5).
@Controller(`${DANDELION_SERVICE_ROUTES.choidolsang}/inquiries`)
@DandelionService('choidolsang')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionInquiriesController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionChoidolsangActions,
  ) {}

  /** C1 */
  @Post()
  @DandelionAction('inquiry.create', { targetType: 'inquiry' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: DandelionCreateInquiryDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createInquiry(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C2 */
  @Put(':inquiryId')
  @DandelionAction('inquiry.update', { targetParam: 'inquiryId', targetType: 'inquiry' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('inquiryId', DandelionUuidPipe) inquiryId: string,
    @Body() body: DandelionUpdateInquiryDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateInquiry(tx, inquiryId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C3 */
  @Post(':inquiryId/status')
  @DandelionAction('inquiry.status', { targetParam: 'inquiryId', targetType: 'inquiry' })
  async changeStatus(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('inquiryId', DandelionUuidPipe) inquiryId: string,
    @Body() body: DandelionInquiryStatusDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      action: body.status === 'rejected' ? 'inquiry.reject' : 'inquiry.reopen',
      run: (tx) => this.actions.changeInquiryStatus(tx, inquiryId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C4 */
  @Post(':inquiryId/records')
  @DandelionAction('inquiry.record.add', { targetParam: 'inquiryId', targetType: 'inquiry' })
  async addRecord(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('inquiryId', DandelionUuidPipe) inquiryId: string,
    @Body() body: InquiryRecordDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.addInquiryRecord(tx, inquiryId, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C5 */
  @Put(':inquiryId/records/:recordId')
  @DandelionAction('inquiry.record.update', { targetParam: 'inquiryId', targetType: 'inquiry' })
  async updateRecord(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('inquiryId', DandelionUuidPipe) inquiryId: string,
    @Param('recordId', DandelionUuidPipe) recordId: string,
    @Body() body: InquiryRecordDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateInquiryRecord(tx, inquiryId, recordId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
