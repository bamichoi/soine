import { applyDecorators } from '@nestjs/common';
import { IsISO8601, Matches, ValidateBy, type ValidationOptions } from 'class-validator';

/**
 * 낙관적 잠금용 수정 시각(ADR-0020 1-4, D-16). ISO 8601, 시간대 필수(예: 2026-11-30T01:02:03.123Z).
 * 시각(Date)으로 바꿔 밀리초까지 같으면 통과한다.
 */
export function ExpectedUpdatedAtField() {
  return applyDecorators(
    IsISO8601({ strict: true }),
    Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'expectedUpdatedAt must include a time zone' }),
  );
}

/** 키는 꼭 보내야 한다(값은 null 가능). JSON에서 키를 빼면 undefined가 된다. */
export function KeyRequired(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'keyRequired',
      validator: {
        defaultMessage: (args) => `${args?.property ?? 'value'} must be sent (null is allowed)`,
        validate: (value: unknown) => value !== undefined,
      },
    },
    options,
  );
}

/** 이 필드는 조건이 맞을 때만 보낼 수 있다(예: 거절일 때만 reason). */
export function AllowedOnlyWhen<T extends object>(
  condition: (object: T) => boolean,
  options?: ValidationOptions,
) {
  return ValidateBy(
    {
      name: 'allowedOnlyWhen',
      validator: {
        defaultMessage: (args) => `${args?.property ?? 'value'} is not allowed here`,
        validate: (_value: unknown, args) => condition(args?.object as T),
      },
    },
    options,
  );
}
