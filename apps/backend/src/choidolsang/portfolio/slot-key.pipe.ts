import { NotFoundException, type PipeTransform } from '@nestjs/common';
import { CATALOG_ID_PATTERN } from './portfolio-catalog';

const SLOT_KEY_MAX_LENGTH = 120;

/** 주소의 자리 키 확인. 모양이 틀리면 없는 자리로 본다(404). */
export class SlotKeyPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (
      typeof value !== 'string' ||
      value.length > SLOT_KEY_MAX_LENGTH ||
      !CATALOG_ID_PATTERN.test(value)
    ) {
      throw new NotFoundException('Slot not found');
    }

    return value;
  }
}
