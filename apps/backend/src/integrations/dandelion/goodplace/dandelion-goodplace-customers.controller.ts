import { Body, Controller, Param, Post, Put, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { CustomerDto } from '../../../goodplace/customers/dto/customer.dto';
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
import { DandelionUpdateCustomerDto } from '../dto/dandelion-goodplace-customer.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { DandelionGoodplaceActions } from './dandelion-goodplace.actions';

// 고객 삭제는 만들지 않는다(서비스에 없는 동작, ADR-0022 4-2 고친 점 7).
@Controller(`${DANDELION_SERVICE_ROUTES.goodplace}/customers`)
@DandelionService('goodplace')
@UseGuards(DandelionSignatureGuard, DandelionActorGuard)
export class DandelionGoodplaceCustomersController {
  constructor(
    private readonly idempotency: DandelionIdempotencyService,
    private readonly actions: DandelionGoodplaceActions,
  ) {}

  /** G1 */
  @Post()
  @DandelionAction('customer.create', { targetType: 'customer' })
  async create(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Body() body: CustomerDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.createCustomer(tx, body),
      successStatus: 201,
    });
    sendDandelionReply(response, ctx, reply);
  }

  /** G2 */
  @Put(':customerId')
  @DandelionAction('customer.update', { targetParam: 'customerId', targetType: 'customer' })
  async update(
    @DandelionContext() ctx: AuthenticatedDandelionContext,
    @Param('customerId', DandelionUuidPipe) customerId: string,
    @Body() body: DandelionUpdateCustomerDto,
    @Res() response: Response,
  ): Promise<void> {
    const reply = await this.idempotency.execute(ctx, {
      run: (tx) => this.actions.updateCustomer(tx, customerId, body),
      successStatus: 200,
    });
    sendDandelionReply(response, ctx, reply);
  }
}
