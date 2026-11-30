import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { invalidRequest } from './dandelion-errors';

/** 경로의 ID는 내부 UUID다(ADR-0020 1-2). 형식이 아니면 400 INVALID_REQUEST(details.fields에 인자 이름). */
@Injectable()
export class DandelionUuidPipe implements PipeTransform<unknown, string> {
  transform(value: unknown, metadata: ArgumentMetadata): string {
    if (typeof value !== 'string' || !isUUID(value)) {
      throw invalidRequest(metadata.data ? [metadata.data] : []);
    }

    return value.toLowerCase();
  }
}
