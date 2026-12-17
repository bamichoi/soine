import { Controller, Get, Header, Param, ParseUUIDPipe, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangPortfolioService } from './portfolio.service';
import type { PublicPortfolioView } from './portfolio-views';

// 초이돌상 포트폴리오 공개 API (ADR-0031 결정 6). 로그인 없음, 읽기 전용. 사람이 확정해야 함.
// - 목록: 고객 웹 서버가 부른다. 원본 키·관리자 정보를 넣지 않는다. 1분 캐시.
// - 사진: imageId는 uuid, 파일 이름은 정해진 모양만(서비스가 확인). {prefix}public/ 아래만 읽는다. 1년 불변 캐시.
// 세션 미들웨어는 admin/* 에만 붙으므로 이 경로에는 쿠키·세션이 없다.

/** 성공 응답에만 붙인다(오류 응답이 1년 캐시되지 않게). */
function setImmutableHeaders(response: Response, etag: string): void {
  response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('ETag', etag);
}

@Controller('choidolsang/public')
export class ChoidolsangPortfolioPublicController {
  constructor(private readonly portfolioService: ChoidolsangPortfolioService) {}

  @Get('portfolio')
  @Header('Cache-Control', 'public, max-age=60')
  getPortfolio(): Promise<PublicPortfolioView> {
    return this.portfolioService.getPublicPortfolio();
  }

  @Get('media/:imageId/:file')
  async getMedia(
    @Param('imageId', new ParseUUIDPipe({ version: '4' })) imageId: string,
    @Param('file') file: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const id = imageId.toLowerCase();
    // 같은 키의 내용은 바뀌지 않으므로 ETag가 맞으면 저장소를 읽지 않는다.
    if (request.headers['if-none-match']) {
      const { etag } = await this.portfolioService.openPublicMedia(id, file, true);

      if (request.headers['if-none-match'] === etag) {
        setImmutableHeaders(response, etag);
        response.status(304).end();
        return;
      }
    }

    const media = await this.portfolioService.openPublicMedia(id, file);
    setImmutableHeaders(response, media.etag);
    response.setHeader('Content-Type', media.contentType);

    if (media.contentLength !== null) {
      response.setHeader('Content-Length', String(media.contentLength));
    }

    response.status(200);
    media.stream.on('error', () => response.destroy());
    media.stream.pipe(response);
  }
}
