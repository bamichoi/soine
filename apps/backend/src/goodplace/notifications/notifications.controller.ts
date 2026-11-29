import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
import type { NotificationListResponse } from './notifications.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { GoodplaceNotificationsService } from './notifications.service';

@Controller('admin/goodplace/notifications')
@RequireAdminService('goodplace')
@UseGuards(AdminSessionGuard)
export class GoodplaceNotificationsController {
  constructor(private readonly notificationsService: GoodplaceNotificationsService) {}

  @Get()
  list(): Promise<NotificationListResponse> {
    return this.notificationsService.list();
  }

  // ':id/read'와 겹치지 않도록 먼저 둔다.
  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  readAll(): Promise<void> {
    return this.notificationsService.readAll();
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.notificationsService.read(id);
  }
}
