// 지출 한 줄 변경(단델리온 C13~C15가 부르는 서비스 메서드, ADR-0029 결정 7-2) 단위 시험.
// 실제 DB 동작(잠금, CHECK, 한 트랜잭션)은 dandelion-choidolsang-expenses.integration.spec.ts가 본다.
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import * as editPolicy from './edit-policy';
import { assertExpenseLineAmounts, totalAfterExpenseChange } from './income';
import { ChoidolsangReservationsService } from './reservations.service';

const RESERVATION_ID = '22222222-2222-4222-8222-222222222222';
const INQUIRY_ID = '11111111-1111-4111-8111-111111111111';
const EXPENSE_A = '33333333-3333-4333-8333-333333333333';
const EXPENSE_B = '44444444-4444-4444-8444-444444444444';
const UPDATED_AT = new Date('2026-12-09T01:00:00.000Z');

type Line = { id: string; category: 'rice_cake'; amount: number; position: number };

function line(id: string, amount: number, position: number): Line {
  return { amount, category: 'rice_cake', id, position };
}

/**
 * 예약(예약금 50,000원)과 지출 줄을 흉내 낸다. 쓰기(create·update·delete·updateMany)를 반영해
 * 마지막 읽기(findUniqueOrThrow)가 바뀐 값을 돌려준다.
 */
function setup({
  status = 'reserved',
  totalAmount = 330000,
  lines = [line(EXPENSE_A, 30000, 0)],
}: {
  status?: string;
  totalAmount?: number;
  lines?: Line[];
} = {}) {
  const state = { lines: [...lines], status, totalAmount };
  const reservation = {
    findUnique: jest.fn(
      (): Promise<unknown> =>
        Promise.resolve({
          depositAmount: 50000,
          id: RESERVATION_ID,
          inquiryId: INQUIRY_ID,
          status: state.status,
          totalAmount: state.totalAmount,
        }),
    ),
    findUniqueOrThrow: jest.fn(() =>
      Promise.resolve({
        expenses: state.lines.map(({ amount, category, id }) => ({
          amount,
          category,
          id,
          updatedAt: UPDATED_AT,
        })),
        id: RESERVATION_ID,
        status: state.status,
        totalAmount: state.totalAmount,
        updatedAt: UPDATED_AT,
      }),
    ),
    updateMany: jest.fn(({ data }: { data: { totalAmount: number } }) => {
      state.totalAmount = data.totalAmount;
      return Promise.resolve({ count: 1 });
    }),
  };
  const expense = {
    create: jest.fn(({ data }: { data: Omit<Line, 'id'> }) => {
      state.lines.push({ ...data, id: 'new-expense' });
      return Promise.resolve({ id: 'new-expense' });
    }),
    delete: jest.fn(({ where }: { where: { id: string } }) => {
      state.lines = state.lines.filter((stored) => stored.id !== where.id);
      return Promise.resolve({});
    }),
    findMany: jest.fn(() => Promise.resolve(state.lines.map((stored) => ({ ...stored })))),
    update: jest.fn(({ data, where }: { data: { amount: number }; where: { id: string } }) => {
      state.lines = state.lines.map((stored) =>
        stored.id === where.id ? { ...stored, amount: data.amount } : stored,
      );
      return Promise.resolve({});
    }),
  };
  const tx = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    choidolsangReservation: reservation,
    choidolsangReservationExpense: expense,
  };
  const prisma = {
    ...tx,
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  };

  return {
    expense,
    reservation,
    tx,
    service: new ChoidolsangReservationsService(prisma as unknown as PrismaService),
  };
}

const riceCake = (amount: number) => ({ amount, category: 'rice_cake' as const });

describe('totalAfterExpenseChange (ADR-0029 U-7·U-16)', () => {
  it('moves the total by the expense change only while reserved', () => {
    expect(totalAfterExpenseChange('reserved', 300000, 30000)).toBe(330000);
    expect(totalAfterExpenseChange('reserved', 330000, -30000)).toBe(300000);
    expect(totalAfterExpenseChange('completed', 300000, 30000)).toBe(300000);
  });

  it('checks the limit, then the deposit and the expenses against the total', () => {
    expect(() =>
      assertExpenseLineAmounts({ depositAmount: 0, expenseAmount: 0, totalAmount: 100_000_001 }),
    ).toThrow('totalAmount must not exceed limit');
    expect(() =>
      assertExpenseLineAmounts({ depositAmount: 50001, expenseAmount: 0, totalAmount: 50000 }),
    ).toThrow('depositAmount must not exceed totalAmount');
    expect(() =>
      assertExpenseLineAmounts({ depositAmount: 0, expenseAmount: 50001, totalAmount: 50000 }),
    ).toThrow('expenses must not exceed totalAmount');
    expect(() =>
      assertExpenseLineAmounts({ depositAmount: 0, expenseAmount: 0, totalAmount: 100_000_000 }),
    ).not.toThrow();
  });
});

describe('ChoidolsangReservationsService expense lines (ADR-0029 결정 7-2)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('addExpense', () => {
    it('adds the line after the last position and raises the total while reserved', async () => {
      const mock = setup({ lines: [line(EXPENSE_A, 30000, 0), line(EXPENSE_B, 0, 3)] });

      const result = await mock.service.addExpense(RESERVATION_ID, riceCake(20000));

      expect(mock.expense.create).toHaveBeenCalledWith({
        data: { amount: 20000, category: 'rice_cake', position: 4, reservationId: RESERVATION_ID },
        select: { id: true },
      });
      expect(mock.reservation.updateMany).toHaveBeenCalledWith({
        data: { totalAmount: 350000, updatedAt: expect.any(Date) },
        where: { id: RESERVATION_ID, status: 'reserved', totalAmount: 330000 },
      });
      expect(result).toEqual({
        expense: {
          amount: 20000,
          category: 'rice_cake',
          id: 'new-expense',
          updatedAt: UPDATED_AT.toISOString(),
        },
        reservation: {
          expenseAmount: 50000,
          id: RESERVATION_ID,
          incomeAmount: 300000,
          status: 'reserved',
          totalAmount: 350000,
          updatedAt: UPDATED_AT.toISOString(),
        },
      });
    });

    it('locks the inquiry, then the reservation, before reading the lines', async () => {
      const mock = setup();
      const order: string[] = [];
      mock.tx.$executeRaw.mockImplementation(((parts: TemplateStringsArray) => {
        order.push(parts.join('').includes('"inquiries"') ? 'inquiry' : 'reservation');
        return Promise.resolve(1);
      }) as never);
      mock.expense.findMany.mockImplementation(() => {
        order.push('expenses');
        return Promise.resolve([]);
      });

      await mock.service.addExpense(RESERVATION_ID, riceCake(1000));

      expect(order).toEqual(['inquiry', 'reservation', 'expenses']);
    });

    it('starts at position 0 for the first line', async () => {
      const mock = setup({ lines: [], totalAmount: 300000 });

      await mock.service.addExpense(RESERVATION_ID, riceCake(0));

      expect(mock.expense.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ amount: 0, position: 0 }) }),
      );
    });

    it('keeps the total of a completed reservation but still touches its updatedAt', async () => {
      const mock = setup({ status: 'completed' });

      const result = await mock.service.addExpense(RESERVATION_ID, riceCake(20000));

      expect(mock.reservation.updateMany).toHaveBeenCalledWith({
        data: { totalAmount: 330000, updatedAt: expect.any(Date) },
        where: { id: RESERVATION_ID, status: 'completed', totalAmount: 330000 },
      });
      expect(result.reservation).toMatchObject({
        expenseAmount: 50000,
        incomeAmount: 280000,
        totalAmount: 330000,
      });
    });

    it('refuses expenses over the total of a completed reservation before writing', async () => {
      const mock = setup({ status: 'completed' });

      await expect(mock.service.addExpense(RESERVATION_ID, riceCake(300001))).rejects.toThrow(
        'expenses must not exceed totalAmount',
      );
      expect(mock.reservation.updateMany).not.toHaveBeenCalled();
      expect(mock.expense.create).not.toHaveBeenCalled();
    });

    it('refuses the 21st line', async () => {
      const lines = Array.from({ length: 20 }, (_, index) => line(`e-${index}`, 1000, index));
      const mock = setup({ lines });

      const error = await mock.service.addExpense(RESERVATION_ID, riceCake(1000)).catch((e) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toBe('Too many expenses');
      expect(mock.expense.create).not.toHaveBeenCalled();
    });

    it('refuses a reserved total over the limit', async () => {
      const mock = setup({ totalAmount: 99_990_000 });

      await expect(mock.service.addExpense(RESERVATION_ID, riceCake(20000))).rejects.toThrow(
        'totalAmount must not exceed limit',
      );
      expect(mock.expense.create).not.toHaveBeenCalled();
    });

    it('refuses a cancelled reservation and a missing one', async () => {
      const cancelled = setup({ status: 'cancelled' });
      const missing = setup();
      missing.reservation.findUnique.mockResolvedValue(null);

      await expect(
        cancelled.service.addExpense(RESERVATION_ID, riceCake(1000)),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(missing.service.addExpense(RESERVATION_ID, riceCake(1000))).rejects.toThrow(
        'Reservation not found',
      );
    });

    it('follows the edit policy constant (reverting to reserved only refuses completed)', async () => {
      jest
        .spyOn(editPolicy, 'isEditableReservationStatus')
        .mockImplementation((status) => status === 'reserved');
      const mock = setup({ status: 'completed' });

      await expect(mock.service.addExpense(RESERVATION_ID, riceCake(1000))).rejects.toThrow(
        'Reservation status completed cannot be edited',
      );
    });

    it('answers 409 when the reservation changed between the read and the write', async () => {
      const mock = setup();
      mock.reservation.updateMany.mockResolvedValue({ count: 0 });

      await expect(mock.service.addExpense(RESERVATION_ID, riceCake(1000))).rejects.toThrow(
        'Reservation changed while editing',
      );
      expect(mock.expense.create).not.toHaveBeenCalled();
    });
  });

  describe('updateExpense', () => {
    it('moves the reserved total by the difference', async () => {
      const mock = setup();

      const result = await mock.service.updateExpense(RESERVATION_ID, EXPENSE_A, riceCake(50000));

      expect(mock.expense.update).toHaveBeenCalledWith({
        data: { amount: 50000, category: 'rice_cake' },
        where: { id: EXPENSE_A },
      });
      expect(result.reservation).toMatchObject({
        expenseAmount: 50000,
        incomeAmount: 300000,
        totalAmount: 350000,
      });
      expect(result.expense).toMatchObject({ amount: 50000, id: EXPENSE_A });
    });

    it('refuses a decrease that puts the reserved total under the deposit', async () => {
      const mock = setup({ totalAmount: 60000, lines: [line(EXPENSE_A, 30000, 0)] });

      await expect(
        mock.service.updateExpense(RESERVATION_ID, EXPENSE_A, riceCake(10000)),
      ).rejects.toThrow('depositAmount must not exceed totalAmount');
      expect(mock.expense.update).not.toHaveBeenCalled();
    });

    it('answers 404 for a line of another reservation', async () => {
      const mock = setup();

      await expect(
        mock.service.updateExpense(RESERVATION_ID, EXPENSE_B, riceCake(1000)),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mock.reservation.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('removeExpense', () => {
    it('deletes the line and lowers the reserved total', async () => {
      const mock = setup();

      const result = await mock.service.removeExpense(RESERVATION_ID, EXPENSE_A);

      expect(mock.expense.delete).toHaveBeenCalledWith({ where: { id: EXPENSE_A } });
      expect(result).toEqual({
        expense: null,
        reservation: expect.objectContaining({
          expenseAmount: 0,
          incomeAmount: 300000,
          totalAmount: 300000,
        }),
      });
    });

    it('keeps the completed total', async () => {
      const mock = setup({ status: 'completed' });

      const result = await mock.service.removeExpense(RESERVATION_ID, EXPENSE_A);

      expect(result.reservation).toMatchObject({ incomeAmount: 330000, totalAmount: 330000 });
    });

    it('refuses a removal that puts the reserved total under the deposit', async () => {
      const mock = setup({ totalAmount: 70000, lines: [line(EXPENSE_A, 30000, 0)] });

      await expect(mock.service.removeExpense(RESERVATION_ID, EXPENSE_A)).rejects.toThrow(
        'depositAmount must not exceed totalAmount',
      );
      expect(mock.expense.delete).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown line', async () => {
      const mock = setup();

      await expect(mock.service.removeExpense(RESERVATION_ID, EXPENSE_B)).rejects.toThrow(
        'Expense not found',
      );
    });
  });
});
