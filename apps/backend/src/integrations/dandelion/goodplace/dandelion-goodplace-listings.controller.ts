import { Body, Controller, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { ListingDto } from '../../../goodplace/listings/dto/listing.dto';
import { DandelionActorGuard } from '../dandelion-actor';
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
import { DandelionSignatureGuard } from '../dandelion-signature.guard';
import { DandelionUuidPipe } from '../dandelion-uuid.pipe';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { DandelionUpdateListingDto } from '../dto/dandelion-goodplace-listing.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

// 매물 삭제·상태 직접 변경은 만들지 않는다(상태는 계약에서 계산한다, ADR-0022 사실 2).
@Controller(`${DANDELION_SERVICE_ROUTES.goodplace}/listings`)
@DandelionService('goodplace')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionGoodplaceListingsController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionGoodplaceActions,
  ) {}

  /** G3 */
  @Post()
  @DandelionAction('listing.create', { targetType: 'listing' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: ListingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createListing(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G4 */
  @Put(':listingId')
  @DandelionAction('listing.update', { targetParam: 'listingId', targetType: 'listing' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('listingId', DandelionUuidPipe) listingId: string,
    @Body() body: DandelionUpdateListingDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateListing(tx, listingId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
