import { Injectable, type PipeTransform } from '@nestjs/common';
import { invalidRequest } from './dandelion-errors';

/**
 * 업무 항목이 없는 요청(G10 미팅 매물 빼기, 빈 본문 DELETE)의 본문 검사.
 * actor·context는 DandelionActorGuard가 이미 떼어 냈으므로, 남은 키가 있으면 400 INVALID_REQUEST(details.fields에 그 키).
 * 본문이 없거나 빈 객체면 통과한다. 객체가 아닌 본문(배열 등)은 400이다.
 */
@Injectable()
export class DandelionEmptyBodyPipe implements PipeTransform<unknown, Record<string, never>> {
  transform(value: unknown): Record<string, never> {
    if (value === undefined || value === null) {
      return {};
    }

    if (typeof value !== 'object' || Array.isArray(value)) {
      throw invalidRequest();
    }

    const fields = Object.keys(value).sort();

    if (fields.length > 0) {
      throw invalidRequest(fields);
    }

    return {};
  }
}
