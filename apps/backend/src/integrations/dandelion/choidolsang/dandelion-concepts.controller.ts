import { Body, Controller, Delete, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { ConceptDto } from '../../../choidolsang/concepts/dto/concept.dto';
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
import { DandelionDeleteConceptDto, DandelionUpdateConceptDto } from '../dto/dandelion-concept.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionChoidolsangActions } from './dandelion-choidolsang.actions';

@Controller(`${DANDELION_SERVICE_ROUTES.choidolsang}/concepts`)
@DandelionService('choidolsang')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionConceptsController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionChoidolsangActions,
  ) {}

  /** C10 */
  @Post()
  @DandelionAction('concept.create', { targetType: 'concept' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: ConceptDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createConcept(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C11 */
  @Put(':conceptId')
  @DandelionAction('concept.update', { targetParam: 'conceptId', targetType: 'concept' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('conceptId', DandelionUuidPipe) conceptId: string,
    @Body() body: DandelionUpdateConceptDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateConcept(tx, conceptId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** C12 숨김 삭제(되돌릴 수 없음) */
  @Delete(':conceptId')
  @DandelionAction('concept.delete', { targetParam: 'conceptId', targetType: 'concept' })
  async remove(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('conceptId', DandelionUuidPipe) conceptId: string,
    @Body() body: DandelionDeleteConceptDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.deleteConcept(tx, conceptId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
