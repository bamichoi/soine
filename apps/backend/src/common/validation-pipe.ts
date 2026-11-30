import { ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

// 검증 실패 예외 → 틀린 필드 이름. 응답 본문은 기본 ValidationPipe와 같게 두고, 필드 이름만 따로 기억한다.
const FIELDS = new WeakMap<object, string[]>();

function collectFields(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const children = error.children ?? [];

    return children.length > 0 ? collectFields(children, path) : [path];
  });
}

/** AppValidationPipe가 던진 검증 실패 예외의 틀린 필드 이름(중복 없음). 다른 예외면 null. */
export function validationFieldsOf(exception: unknown): string[] | null {
  return typeof exception === 'object' && exception !== null
    ? (FIELDS.get(exception) ?? null)
    : null;
}

/**
 * 전역 ValidationPipe. 응답은 기본 ValidationPipe와 똑같다(화면용 /admin 응답이 바뀌지 않는다).
 * 단델리온 연동 API는 오류 필터에서 필드 이름만 꺼내 `details.fields`로 돌려준다(ADR-0020 1-6).
 */
export class AppValidationPipe extends ValidationPipe {
  createExceptionFactory(): (validationErrors?: ValidationError[]) => unknown {
    const base = super.createExceptionFactory();

    return (errors: ValidationError[] = []) => {
      const exception = base(errors);

      if (typeof exception === 'object' && exception !== null) {
        FIELDS.set(exception, [...new Set(collectFields(errors))]);
      }

      return exception;
    };
  }
}
