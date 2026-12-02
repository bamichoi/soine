import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { PushDispatchService } from './push-dispatch.service';

/** 10분마다(00, 10, 20 … 분), 한국 시각 기준 */
export const PUSH_DISPATCH_CRON = '*/10 * * * *';

/**
 * 웹 푸시 예약 작업 (ADR-0027 4절). 백엔드는 서버 한 대라 DB 잠금 없이 프로세스 안 표시로만 겹침을 막는다.
 * 앞 작업이 아직 돌고 있으면 이번 작업은 건너뛴다. 서버를 여러 대로 늘리면 이 ADR을 다시 본다.
 */
@Injectable()
export class PushDispatchJob {
  private readonly logger = new Logger(PushDispatchJob.name);
  private running = false;

  constructor(private readonly dispatch: PushDispatchService) {}

  @Cron(PUSH_DISPATCH_CRON, { name: 'admin-push-dispatch', timeZone: 'Asia/Seoul' })
  async handleCron(): Promise<void> {
    await this.runOnce();
  }

  /** 겹치면 false(건너뜀). 실패는 로그만 남기고 다음 작업을 막지 않는다. */
  async runOnce(now = new Date()): Promise<boolean> {
    if (this.running) {
      this.logger.warn('push dispatch skipped: the previous run is still going');
      return false;
    }

    this.running = true;

    try {
      const result = await this.dispatch.run(now);

      if (result.processed > 0) {
        this.logger.log(
          `push dispatch: ${result.processed} notifications, ${result.attempted} sends${
            result.skipped ? ` (${result.skipped})` : ''
          }`,
        );
      }
    } catch (error) {
      this.logger.error(
        `push dispatch failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.running = false;
    }

    return true;
  }
}
