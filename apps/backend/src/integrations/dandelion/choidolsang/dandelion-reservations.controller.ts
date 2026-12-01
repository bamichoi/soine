import { Body, Controller, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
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
  DandelionCreateReservationDto,
  DandelionReservationStatusDto,
  DandelionUpdateReservationDto,
} from '../dto/dandelion-reservation.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionChoidolsangActions } from './dandelion-choidolsang.actions';

// 되돌릴 수 없는 동작: reservation.create(문의 확정), reservation.complete(매출), reservation.cancel(환불·취소 수익).
// 감사 로그 action 값으로 따로 찾을 수 있다.
@Controller(`${DANDELION_SERVICE_ROUTES.choidolsang}/reservations`)
@DandelionService('choidolsang')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionReservationsController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionChoidolsangActions,
  ) {}

  /** C6 */
  @Post()
  @DandelionAction('reservation.create', { targetType: 'reservation' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: DandelionCreateReservationDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createReservation(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C7 */
  @Put(':reservationId')
  @DandelionAction('reservation.update', {
    targetParam: 'reservationId',
    targetType: 'reservation',
  })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('reservationId', DandelionUuidPipe) reservationId: string,
    @Body() body: DandelionUpdateReservationDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateReservation(tx, reservationId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C8 (completed), C9 (cancelled, refundAmount 필수) */
  @Post(':reservationId/status')
  @DandelionAction('reservation.status', {
    targetParam: 'reservationId',
    targetType: 'reservation',
  })
  async changeStatus(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('reservationId', DandelionUuidPipe) reservationId: string,
    @Body() body: DandelionReservationStatusDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      action: body.status === 'completed' ? 'reservation.complete' : 'reservation.cancel',
      run: (tx) => this.actions.changeReservationStatus(tx, reservationId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
