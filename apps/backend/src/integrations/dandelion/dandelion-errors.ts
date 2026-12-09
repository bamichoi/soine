// biome-ignore-all lint/style/useNamingConvention: 오류 코드는 계약(OpenAPI) 값(대문자)을 그대로 키로 쓴다.
// 단델리온 연동 오류 코드와 서비스 예외 대응표 (ADR-0020 1-6).
// 응답 message는 사용자에게 보일 한국어다. 서비스의 영어 메시지·스택·SQL·Prisma 코드는 응답에 넣지 않는다.
import {
  BadRequestException,
  ConflictException,
  type HttpException,
  NotFoundException,
} from '@nestjs/common';
import {
  DEPOSIT_EXCEEDS_TOTAL_MESSAGE,
  EXPENSES_EXCEED_TOTAL_MESSAGE,
  TOO_MANY_EXPENSES_MESSAGE,
  TOTAL_AMOUNT_TOO_LARGE_MESSAGE,
} from '../../choidolsang/reservations/income';
import { Prisma } from '../../generated/prisma/client';
import {
  SCHEDULE_NOT_FOUND_MESSAGE,
  SCHEDULE_TAKEN_MESSAGE,
} from '../../goodplace/common/meeting-schedules';
import { BALANCE_DUE_BEFORE_CONTRACT_MESSAGE } from '../../goodplace/contracts/dto/contract.dto';

export const DANDELION_ERRORS = {
  ALREADY_EXISTS: { message: '이미 등록되어 있습니다.', status: 409 },
  BUSINESS_RULE_VIOLATION: { message: '입력값이 업무 규칙에 맞지 않습니다.', status: 422 },
  FORBIDDEN: { message: '이 작업을 할 권한이 없습니다.', status: 403 },
  IDEMPOTENCY_IN_PROGRESS: {
    message: '같은 요청을 처리하고 있습니다. 잠시 뒤 다시 시도해 주세요.',
    status: 409,
  },
  IDEMPOTENCY_KEY_REQUIRED: { message: '멱등 키가 필요합니다.', status: 400 },
  IDEMPOTENCY_MISMATCH: { message: '같은 멱등 키로 다른 요청을 보냈습니다.', status: 422 },
  INTERNAL_ERROR: { message: '일시적인 오류가 발생했습니다.', status: 500 },
  INVALID_REQUEST: { message: '요청 형식이 올바르지 않습니다.', status: 400 },
  INVALID_TRANSITION: { message: '지금 상태에서는 할 수 없는 작업입니다.', status: 422 },
  NOT_FOUND: { message: '대상을 찾을 수 없습니다.', status: 404 },
  RATE_LIMITED: { message: '요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.', status: 429 },
  SERVICE_UNAVAILABLE: { message: '지금은 요청을 처리할 수 없습니다.', status: 503 },
  STATE_CHANGED: {
    message: '그사이 상태가 바뀌었습니다. 최신 정보로 다시 시도해 주세요.',
    status: 409,
  },
  UNAUTHORIZED: { message: '인증에 실패했습니다.', status: 401 },
} as const;

export type DandelionErrorCode = keyof typeof DANDELION_ERRORS;

/**
 * 업무 규칙 실패. 롤백한 뒤 따로 멱등 행으로 저장해 같은 키 재요청이 같은 답을 받게 한다(4-3, D-13 A).
 * 400·401·403·429·5xx와 IDEMPOTENCY_*는 저장하지 않는다.
 */
const STORABLE_CODES = new Set<DandelionErrorCode>([
  'NOT_FOUND',
  'STATE_CHANGED',
  'ALREADY_EXISTS',
  'INVALID_TRANSITION',
  'BUSINESS_RULE_VIOLATION',
]);

export type DandelionErrorDetails = Record<string, unknown>;

export type DandelionErrorBody = {
  error: { code: DandelionErrorCode; message: string; details: DandelionErrorDetails };
};

export class DandelionError extends Error {
  readonly status: number;

  constructor(
    readonly code: DandelionErrorCode,
    readonly details: DandelionErrorDetails = {},
    /** Retry-After 헤더(초) */
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
    this.name = 'DandelionError';
    this.status = DANDELION_ERRORS[code].status;
  }

  get storable(): boolean {
    return STORABLE_CODES.has(this.code);
  }

  toBody(): DandelionErrorBody {
    return {
      error: {
        code: this.code,
        details: this.details,
        message: DANDELION_ERRORS[this.code].message,
      },
    };
  }
}

/** DTO 검증(전역 ValidationPipe)·경로 UUID 검사 실패. 400 INVALID_REQUEST, details.fields에 필드 이름만 */
export function invalidRequest(fields: string[] = []): DandelionError {
  return new DandelionError('INVALID_REQUEST', fields.length > 0 ? { fields } : {});
}

// ─── 서비스 예외 → 오류 코드 (1-6) ───
// 서비스는 업무 오류를 메시지로만 구분해 던진다. 메시지가 바뀌면 이 표가 조용히 틀어지므로 시험으로 지킨다
// (dandelion-errors.spec.ts). 나중에 서비스가 종류별 예외를 던지게 바꾼다(ADR 완화 전략 3).

// 굿플레이스 메시지는 ADR-0022 4-1·4-2("실패" 열)를 따른다. 굿플레이스는 같은 메시지를 예외 종류에 따라 다르게 쓴다
// ('Listing is not in this meeting': 미팅 매물 빼기는 404, 기록의 관련 매물은 400 → 422).
const NOT_FOUND_RESOURCES: Record<string, string> = {
  'Concept not found': 'concept',
  // C14·C15: 연동 계층이 먼저 찾아 404를 내므로 보통은 오지 않는다(그사이 바뀐 경우 대비).
  'Expense not found': 'expense',
  'Inquiry not found': 'inquiry',
  'Inquiry record not found': 'inquiryRecord',
  'Reservation not found': 'reservation',
  // 굿플레이스
  'Contract not found': 'contract',
  'Customer not found': 'customer',
  'Listing is not in this meeting': 'meetingListing',
  'Listing not found': 'listing',
  'Meeting not found': 'meeting',
  'Record not found': 'record',
  [SCHEDULE_NOT_FOUND_MESSAGE]: 'schedule',
};

const ALREADY_EXISTS_MESSAGES = new Set([
  'Inquiry already has a reservation',
  // 굿플레이스: 같은 연락처의 고객(G1·G2), 미팅에 계약중·계약완료 계약이 이미 있음(G13)
  'A customer with this phone already exists',
  'Meeting already has a contract in progress or completed',
  // 같은 미팅에 같은 시각 일정(G6·G17·G18, ADR-0026 결정 7). 진행중단 미팅('Meeting is stopped')은 STATE_CHANGED다.
  SCHEDULE_TAKEN_MESSAGE,
]);

const BUSINESS_RULES: Record<string, string> = {
  'Unknown concept': 'concept_not_selectable',
  [DEPOSIT_EXCEEDS_TOTAL_MESSAGE]: 'deposit_exceeds_total',
  // C7: 지출이 있는 예약에 지출 합계보다 작은 최종 결제 금액(ADR-0029 결정 7-1)
  [EXPENSES_EXCEED_TOTAL_MESSAGE]: 'expenses_exceed_total',
  // C13~C15 지출 한 줄 변경(ADR-0029 결정 7-2)
  [TOTAL_AMOUNT_TOO_LARGE_MESSAGE]: 'total_amount_too_large',
  [TOO_MANY_EXPENSES_MESSAGE]: 'expense_limit_reached',
  'refundAmount must be between 0 and depositAmount': 'refund_out_of_range',
  // 굿플레이스
  'desiredPyeongMin must not exceed desiredPyeongMax': 'pyeong_range_invalid',
  'Listing is not in this meeting': 'listing_not_in_meeting',
  'leaseEndOn must not be before leaseStartOn': 'lease_end_before_start',
  [BALANCE_DUE_BEFORE_CONTRACT_MESSAGE]: 'balance_due_before_contract',
  // 연동 계층이 UUID로 먼저 찾아 404를 내므로 보통은 오지 않는다(그사이 바뀐 경우 대비).
  'Unknown customer': 'unknown_customer',
  'Unknown listing': 'unknown_listing',
  'Unknown meeting': 'unknown_meeting',
};

function messageOf(error: HttpException): string {
  const response = error.getResponse();

  if (typeof response === 'string') {
    return response;
  }

  const message = (response as { message?: unknown }).message;
  return typeof message === 'string' ? message : error.message;
}

// 트랜잭션 시간 초과·연결 실패 등 다시 보내면 될 DB 오류
const UNAVAILABLE_PRISMA_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']);
const CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND']);

/** 업무 처리 중 난 오류를 연동 오류로 바꾼다. 모르는 오류는 500(INTERNAL_ERROR). */
export function toDandelionError(error: unknown): DandelionError {
  if (error instanceof DandelionError) {
    return error;
  }

  if (error instanceof NotFoundException) {
    return new DandelionError('NOT_FOUND', {
      resource: NOT_FOUND_RESOURCES[messageOf(error)] ?? 'unknown',
    });
  }

  if (error instanceof ConflictException) {
    return ALREADY_EXISTS_MESSAGES.has(messageOf(error))
      ? new DandelionError('ALREADY_EXISTS')
      : new DandelionError('STATE_CHANGED');
  }

  if (error instanceof BadRequestException) {
    return new DandelionError('BUSINESS_RULE_VIOLATION', {
      rule: BUSINESS_RULES[messageOf(error)] ?? 'unknown',
    });
  }

  return toDatabaseError(error) ?? new DandelionError('INTERNAL_ERROR');
}

/** 다시 보내면 될 DB 오류면 503, 아니면 null */
function toDatabaseError(error: unknown): DandelionError | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // 트랜잭션 안에서는 무작위 코드 충돌을 다시 시도하지 않는다. 같은 멱등 키로 다시 보내면 새 코드로 처리된다(4-4).
    return error.code === 'P2002' || UNAVAILABLE_PRISMA_CODES.has(error.code)
      ? new DandelionError('SERVICE_UNAVAILABLE', {}, 1)
      : null;
  }

  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return new DandelionError('SERVICE_UNAVAILABLE', {}, 5);
  }

  // pg 어댑터의 연결 실패
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && CONNECTION_ERROR_CODES.has(code)
    ? new DandelionError('SERVICE_UNAVAILABLE', {}, 5)
    : null;
}
