import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  type PipeTransform,
  Post,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { AdminSessionGuard, RequireAdminService } from '../../admin-auth/admin-session.guard';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PrismaService } from '../../prisma/prisma.service';
// biome-ignore lint/style/useImportType: ValidationPipe needs the runtime DTO class.
import { ReorderPortfolioPhotosDto, UpdatePortfolioPhotoDto } from './dto/portfolio.dto';
import type { PortfolioActor, UploadedFile as PortfolioUpload } from './portfolio.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangPortfolioService } from './portfolio.service';
import { UPLOAD_MAX_BYTES } from './portfolio-catalog';
import type { PortfolioPhotoView, SlotDetailView, SlotListView } from './portfolio-views';
import { SlotKeyPipe } from './slot-key.pipe';

// 초이돌상 포트폴리오 관리자 API (ADR-0031 결정 10). 세션 + 초이돌상 권한.
// 업로드는 multipart 'file' 한 장. 30MB를 넘으면 multer가 413으로 막는다(파일 내용 검사는 서비스).

/** multer 설정: 저장 위치를 주지 않아 메모리(file.buffer)에 받는다. 파일 하나·작은 글 칸 몇 개만 받는다. */
const UPLOAD_INTERCEPTOR = FileInterceptor('file', {
  limits: { fields: 4, fileSize: UPLOAD_MAX_BYTES, files: 1, parts: 5 },
});

function requireFile(file: Express.Multer.File | undefined): PortfolioUpload {
  if (!file?.buffer || file.buffer.length === 0) {
    throw new BadRequestException('File is required');
  }

  return { buffer: file.buffer };
}

const SLOT_KEY_PIPE: PipeTransform<string, string> = new SlotKeyPipe();

@Controller('admin/choidolsang/portfolio')
@RequireAdminService('choidolsang')
@UseGuards(AdminSessionGuard)
export class ChoidolsangPortfolioController {
  constructor(
    private readonly portfolioService: ChoidolsangPortfolioService,
    private readonly prisma: PrismaService,
  ) {}

  /** 가드를 통과한 관리자. 이름은 그때 값을 남긴다(외래키 없음). */
  private async actor(request: Request): Promise<PortfolioActor> {
    const adminId = request.session?.adminId;

    if (!adminId) {
      return null;
    }

    const admin = await this.prisma.admin.findUnique({
      select: { id: true, name: true },
      where: { id: adminId },
    });

    return admin ? { id: admin.id, name: admin.name } : null;
  }

  @Get('slots')
  listSlots(): Promise<SlotListView> {
    return this.portfolioService.listSlots();
  }

  @Get('slots/:slotKey')
  getSlot(@Param('slotKey', SLOT_KEY_PIPE) slotKey: string): Promise<SlotDetailView> {
    return this.portfolioService.getSlot(slotKey);
  }

  @Post('slots/:slotKey/photos')
  @UseInterceptors(UPLOAD_INTERCEPTOR)
  async addPhoto(
    @Param('slotKey', SLOT_KEY_PIPE) slotKey: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
  ): Promise<PortfolioPhotoView> {
    return this.portfolioService.addPhoto(slotKey, requireFile(file), await this.actor(request));
  }

  @Put('slots/:slotKey/order')
  reorder(
    @Param('slotKey', SLOT_KEY_PIPE) slotKey: string,
    @Body() body: ReorderPortfolioPhotosDto,
  ): Promise<SlotDetailView> {
    return this.portfolioService.reorder(slotKey, body.photoIds);
  }

  @Put('photos/:photoId/image')
  @UseInterceptors(UPLOAD_INTERCEPTOR)
  async replaceImage(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
  ): Promise<PortfolioPhotoView> {
    return this.portfolioService.replaceImage(
      photoId,
      requireFile(file),
      await this.actor(request),
    );
  }

  @Put('photos/:photoId/mobile-image')
  @UseInterceptors(UPLOAD_INTERCEPTOR)
  async putMobileImage(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: Request,
  ): Promise<PortfolioPhotoView> {
    return this.portfolioService.putMobileImage(
      photoId,
      requireFile(file),
      await this.actor(request),
    );
  }

  @Delete('photos/:photoId/mobile-image')
  async deleteMobileImage(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Req() request: Request,
  ): Promise<PortfolioPhotoView> {
    return this.portfolioService.deleteMobileImage(photoId, await this.actor(request));
  }

  @Patch('photos/:photoId')
  async updatePhoto(
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Body() body: UpdatePortfolioPhotoDto,
    @Req() request: Request,
  ): Promise<PortfolioPhotoView> {
    return this.portfolioService.updatePhoto(photoId, body, await this.actor(request));
  }

  /** 사진 삭제. 파일도 지우고 되살리기가 없다. 사람이 확정해야 함 (ADR-0031 결정 4). */
  @Delete('photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deletePhoto(@Param('photoId', ParseUUIDPipe) photoId: string): Promise<void> {
    return this.portfolioService.deletePhoto(photoId);
  }
}
