import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  conceptTotalText,
  type ExpenseRow,
  formatCompletedMonth,
  getIncomeAmount,
  shiftTotalText,
  sumExpenseRows,
  toExpenseInputs,
  toExpenseRows,
} from './choidolsang-reservation-expenses.ts';

const row = (amountText: string, id?: string): ExpenseRow => ({
  amountText,
  category: 'rice_cake',
  key: id ?? amountText,
  ...(id ? { id } : {}),
});

describe('예약 지출 줄 (ADR-0029)', () => {
  test('저장된 지출이 없으면 빈 줄 하나로 시작한다', () => {
    const [first, ...rest] = toExpenseRows([]);

    assert.deepEqual(rest, []);
    assert.equal(first?.amountText, '');
    assert.equal(first?.category, 'rice_cake');
    assert.equal(first?.id, undefined);
  });

  test('저장된 지출은 id와 함께 순서대로 채운다', () => {
    assert.deepEqual(toExpenseRows([{ amount: 30000, category: 'rice_cake', id: 'a' }]), [
      { amountText: '30,000', category: 'rice_cake', id: 'a', key: 'a' },
    ]);
  });

  test('합계는 빈 줄을 0으로 본다', () => {
    assert.equal(sumExpenseRows([row('30,000'), row(''), row('0')]), 30000);
  });

  test('저장할 때 금액이 빈 줄은 빼고, 0원 줄은 보낸다', () => {
    assert.deepEqual(toExpenseInputs([row('30,000', 'a'), row(''), row('0')]), [
      { amount: 30000, category: 'rice_cake', id: 'a' },
      { amount: 0, category: 'rice_cake' },
    ]);
    assert.deepEqual(toExpenseInputs([row('')]), []);
  });

  // T10: 컨셉 300,000 → 떡값 30,000 → 총액 손으로 380,000 → 떡값 50,000 → 줄 삭제
  test('자동 채움은 컨셉 가격 + 지출, 그 뒤로는 지출 차이만 더하고 뺀다', () => {
    let total = conceptTotalText(300000, 0);
    assert.equal(total, '300,000');
    total = shiftTotalText(total, 0, 30000);
    assert.equal(total, '330,000');
    total = '380,000';
    total = shiftTotalText(total, 30000, 50000);
    assert.equal(total, '400,000');
    total = shiftTotalText(total, 50000, 0);
    assert.equal(total, '350,000');
  });

  test('최종 결제 금액이 비어 있으면 건드리지 않고, 0원 밑으로 내리지 않는다', () => {
    assert.equal(shiftTotalText('', 0, 30000), '');
    assert.equal(shiftTotalText('10,000', 30000, 0), '0');
  });

  test('수입은 최종 결제 금액 − 지출, 최종 결제 금액이 비면 null', () => {
    assert.equal(getIncomeAmount('330,000', 30000), 300000);
    assert.equal(getIncomeAmount('10,000', 30000), -20000);
    assert.equal(getIncomeAmount('', 30000), null);
  });

  test('완료한 달은 한국 시간으로 센다', () => {
    assert.equal(formatCompletedMonth('2026-11-30T15:30:00.000Z'), '2026년 12월');
    assert.equal(formatCompletedMonth('2026-11-15T03:00:00.000Z'), '2026년 11월');
    assert.equal(formatCompletedMonth(null), null);
  });
});
