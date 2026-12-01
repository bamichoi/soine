import { Body, Controller, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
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
import {
  DandelionContractStatusDto,
  DandelionCreateContractDto,
  DandelionUpdateContractDto,
} from '../dto/dandelion-goodplace-contract.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

// 계약 삭제는 만들지 않는다(취소만, ADR-0022 4-2 고친 점 7). 사람이 확정해야 함: 돈(수입 반영, G13~G16).
// 되돌릴 수 없는 동작(contract.create, contract.complete, contract.cancel)은 감사 로그 action 값으로 따로 찾는다.
@Controller(`${DANDELION_SERVICE_ROUTES.goodplace}/contracts`)
@DandelionService('goodplace')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionGoodplaceContractsController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionGoodplaceActions,
  ) {}

  /** G13 (되돌릴 수 없음, 예정 수입) */
  @Post()
  @DandelionAction('contract.create', { targetType: 'contract' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: DandelionCreateContractDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createContract(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G14 (계약중일 때만, 수수료가 바뀌면 수입이 바뀜) */
  @Put(':contractId')
  @DandelionAction('contract.update', { targetParam: 'contractId', targetType: 'contract' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('contractId', DandelionUuidPipe) contractId: string,
    @Body() body: DandelionUpdateContractDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateContract(tx, contractId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G15 (completed, 확정 수입), G16 (cancelled, reason 필수, 수입에서 빠짐). 둘 다 되돌릴 수 없음 */
  @Post(':contractId/status')
  @DandelionAction('contract.status', { targetParam: 'contractId', targetType: 'contract' })
  async changeStatus(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('contractId', DandelionUuidPipe) contractId: string,
    @Body() body: DandelionContractStatusDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      action: body.status === 'completed' ? 'contract.complete' : 'contract.cancel',
      run: (tx) => this.actions.changeContractStatus(tx, contractId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
