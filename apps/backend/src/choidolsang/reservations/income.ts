import { BadRequestException } from '@nestjs/common';
import type { ChoidolsangReservationStatus } from '../../generated/prisma/client';
import { RESERVATION_AMOUNT_MAX } from './dto/create-reservation.dto';

/** 지출 합계보다 최종 결제 금액이 작을 때 메시지. 단델리온 오류 표(dandelion-errors.ts)가 이 글로 찾는다. */
export const EXPENSES_EXCEED_TOTAL_MESSAGE = 'expenses must not exceed totalAmount';
export const DEPOSIT_EXCEEDS_TOTAL_MESSAGE = 'depositAmount must not exceed totalAmount';
/** 지출을 더해 최종 결제 금액이 한도(1억 원)를 넘을 때(단델리온 C13·C14, 예약중 예약) */
export const TOTAL_AMOUNT_TOO_LARGE_MESSAGE = 'totalAmount must not exceed limit';
/** 지출 줄이 이미 한도(20줄)일 때 더하려 함(단델리온 C13) */
export const TOO_MANY_EXPENSES_MESSAGE = 'Too many expenses';

/** 지출 합계(원) */
export function sumExpenses(expenses: readonly { amount: number }[]): number {
  return expenses.reduce((sum, expense) => sum + expense.amount, 0);
}

/**
 * 수입 = 최종 결제 금액 − 지출 합계(ADR-0029 결정 4). 저장하지 않고 여기서만 계산한다.
 * 업무 완료 매출은 이 수입으로 잡힌다(예약 응답·매출이 함께 쓴다).
 * 사람이 확정해야 함: 매출 정의 변경(ADR-0007 결정 1 개정, 2026-12-09 사용자 확정).
 */
export function toIncomeAmount(totalAmount: number, expenseAmount: number): number {
  return totalAmount - expenseAmount;
}

/**
 * 예약 금액 검사(400). 예약금 ≤ 최종 결제 금액, 지출 합계 ≤ 최종 결제 금액.
 * 백오피스 만들기·바로 예약·수정과 단델리온 C7이 함께 쓴다.
 */
export function assertReservationAmounts({
  depositAmount,
  expenseAmount,
  totalAmount,
}: {
  depositAmount: number;
  expenseAmount: number;
  totalAmount: number;
}): void {
  if (depositAmount > totalAmount) {
    throw new BadRequestException(DEPOSIT_EXCEEDS_TOTAL_MESSAGE);
  }

  if (expenseAmount > totalAmount) {
    throw new BadRequestException(EXPENSES_EXCEED_TOTAL_MESSAGE);
  }
}

/**
 * 지출 한 줄을 더하고 고치고 지운 뒤의 최종 결제 금액(ADR-0029 U-7·U-16, 결정 7-2).
 * 예약중이면 지출 합계가 바뀐 만큼 더하고 뺀다. 업무 완료 예약은 고객이 이미 낸 금액이라 그대로 둔다.
 * 백오피스 폼의 자동 채움(화면 shiftTotalText)과 같은 규칙이다. 앱끼리 코드를 나누지 않으므로 서버 쪽은 여기 한 곳에 둔다.
 * 사람이 확정해야 함: 수입(매출) 정의와 맞물린 최종 결제 금액 자동 조정 규칙.
 */
export function totalAfterExpenseChange(
  status: ChoidolsangReservationStatus,
  totalAmount: number,
  expenseDelta: number,
): number {
  return status === 'reserved' ? totalAmount + expenseDelta : totalAmount;
}

/**
 * 지출 한 줄을 바꾼 뒤의 금액 검사(400). 최종 결제 금액 ≤ 한도, 예약금 ≤ 최종 결제 금액, 지출 합계 ≤ 최종 결제 금액.
 * 예약중은 자동 조정으로 지출 합계 조건이 늘 지켜지고, 업무 완료는 최종 결제 금액이 그대로라 지출 합계 조건이 걸린다.
 */
export function assertExpenseLineAmounts(amounts: {
  depositAmount: number;
  expenseAmount: number;
  totalAmount: number;
}): void {
  if (amounts.totalAmount > RESERVATION_AMOUNT_MAX) {
    throw new BadRequestException(TOTAL_AMOUNT_TOO_LARGE_MESSAGE);
  }

  assertReservationAmounts(amounts);
}
