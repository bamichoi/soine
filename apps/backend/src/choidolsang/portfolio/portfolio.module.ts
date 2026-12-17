import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../admin-auth/admin-auth.module';
import { type MediaConfig, readMediaConfig } from './media-config';
import { createMediaStorage } from './media-storage-factory';
import { ChoidolsangPortfolioController } from './portfolio.controller';
import {
  ChoidolsangPortfolioService,
  MEDIA_CONFIG,
  MEDIA_STORAGE,
  PORTFOLIO_CATALOG,
} from './portfolio.service';
import { DEFAULT_PORTFOLIO_CATALOG, validateCatalog } from './portfolio-catalog';
import { ChoidolsangPortfolioPublicController } from './portfolio-public.controller';

@Module({
  controllers: [ChoidolsangPortfolioController, ChoidolsangPortfolioPublicController],
  imports: [AdminAuthModule],
  providers: [
    ChoidolsangPortfolioService,
    {
      provide: PORTFOLIO_CATALOG,
      useFactory: () => {
        const problems = validateCatalog(DEFAULT_PORTFOLIO_CATALOG);

        if (problems.length > 0) {
          throw new Error(`Invalid portfolio catalog: ${problems.join('; ')}`);
        }

        return DEFAULT_PORTFOLIO_CATALOG;
      },
    },
    // 환경변수는 앱이 뜰 때(ConfigModule이 .env를 읽은 뒤) 읽는다. 형식이 틀리면 시작하지 않는다.
    { provide: MEDIA_CONFIG, useFactory: () => readMediaConfig() },
    {
      inject: [MEDIA_CONFIG],
      provide: MEDIA_STORAGE,
      useFactory: (config: MediaConfig) => createMediaStorage(config),
    },
  ],
})
export class ChoidolsangPortfolioModule {}
