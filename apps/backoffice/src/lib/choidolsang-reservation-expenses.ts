// 예약 폼 지출 줄 계산(ADR-0029). 순수 함수라 단위 테스트에서 바로 부른다.
import type {
  ExpenseCategory,
  ReservationExpense,
  ReservationExpenseInput,
} from './choidolsang-reservations-api.ts';
import { parseAmountText, toAmountText } from './money.ts';

/** 폼의 지출 한 줄. key는 화면 목록 키, id는 저장된 줄이면 그 id */
export type ExpenseRow = {
  key: string;
  id?: string;
  category: ExpenseCategory;
  /** 금액 입력칸 글(쉼표 포함). 비어 있으면 저장하지 않는다 */
  amountText: string;
};

let rowSequence = 0;

/** 새 빈 줄(떡값, 금액 빈칸) */
export function createExpenseRow(): ExpenseRow {
  rowSequence += 1;
  return { amountText: '', category: 'rice_cake', key: `new-${rowSequence}` };
}

/** 저장된 지출로 폼 줄을 만든다. 없으면 빈 줄 하나 */
export function toExpenseRows(expenses: ReservationExpense[]): ExpenseRow[] {
  if (expenses.length === 0) {
    return [createExpenseRow()];
  }

  return expenses.map((expense) => ({
    amountText: toAmountText(String(expense.amount)),
    category: expense.category,
    id: expense.id,
    key: expense.id,
  }));
}

/** 지출 합계. 금액이 빈 줄은 0으로 본다 */
export function sumExpenseRows(rows: readonly ExpenseRow[]): number {
  return rows.reduce((sum, row) => sum + (parseAmountText(row.amountText) ?? 0), 0);
}

/** 저장할 지출 목록. 금액이 빈 줄은 뺀다(이미 저장된 줄을 비웠으면 서버에서 지워진다) */
export function toExpenseInputs(rows: readonly ExpenseRow[]): ReservationExpenseInput[] {
  return rows.flatMap((row) => {
    const amount = parseAmountText(row.amountText);

    if (amount === null) {
      return [];
    }

    return [{ amount, category: row.category, ...(row.id ? { id: row.id } : {}) }];
  });
}

/**
 * 지출 합계가 바뀐 만큼 최종 결제 금액을 더하고 뺀다(예약중 예약의 자동 채움).
 * 최종 결제 금액이 비어 있으면 그대로 둔다. 0원 밑으로는 내리지 않는다.
 */
export function shiftTotalText(totalText: string, previousSum: number, nextSum: number): string {
  const total = parseAmountText(totalText);

  if (total === null || previousSum === nextSum) {
    return totalText;
  }

  return toAmountText(String(Math.max(0, total + nextSum - previousSum)));
}

/** 컨셉을 고를 때 채울 최종 결제 금액 = 컨셉 가격 + 지출 합계 */
export function conceptTotalText(price: number, expenseSum: number): string {
  return toAmountText(String(price + expenseSum));
}

/** 수입 = 최종 결제 금액 − 지출 합계. 최종 결제 금액이 비어 있으면 null */
export function getIncomeAmount(totalText: string, expenseSum: number): number | null {
  const total = parseAmountText(totalText);
  return total === null ? null : total - expenseSum;
}

/** 완료한 달(한국 시간) 'YYYY년 M월'. 값이 없으면 null */
export function formatCompletedMonth(completedAt: string | null): string | null {
  if (!completedAt) {
    return null;
  }

  const seoul = new Date(new Date(completedAt).getTime() + 9 * 60 * 60 * 1000);
  return `${seoul.getUTCFullYear()}년 ${seoul.getUTCMonth() + 1}월`;
}
