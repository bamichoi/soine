import type { ChoidolsangConceptsService } from '../../../choidolsang/concepts/concepts.service';
import type { ChoidolsangInquiriesService } from '../../../choidolsang/inquiries/inquiries.service';
import * as editPolicy from '../../../choidolsang/reservations/edit-policy';
import type { ChoidolsangReservationsService } from '../../../choidolsang/reservations/reservations.service';
import type { Transaction } from '../../../common/transaction';
import { DandelionError } from '../dandelion-errors';
import { DandelionChoidolsangActions } from './dandelion-choidolsang.actions';

const INQUIRY_ID = '11111111-1111-4111-8111-111111111111';
const RESERVATION_ID = '22222222-2222-4222-8222-222222222222';
const CONCEPT_ID = '33333333-3333-4333-8333-333333333333';
const UPDATED_AT = new Date('2026-11-30T01:02:03.123Z');
const EXPENSE_ID = '44444444-4444-4444-8444-444444444444';
const EXPENSE_UPDATED_AT = new Date('2026-12-09T01:02:03.456Z');

/** 서비스 지출 한 줄 변경 결과(예약중, 떡값 30,000원 → 최종 결제 금액 330,000원) */
const EXPENSE_LINE_RESULT = {
  expense: {
    amount: 30000,
    category: 'rice_cake',
    id: EXPENSE_ID,
    updatedAt: '2026-12-09T01:02:04.000Z',
  },
  reservation: {
    expenseAmount: 30000,
    id: RESERVATION_ID,
    incomeAmount: 300000,
    status: 'reserved',
    totalAmount: 330000,
    updatedAt: '2026-12-09T01:02:04.000Z',
  },
};

const INQUIRY_ROW = {
  code: '7K3FQ9AM',
  deletedAt: null,
  id: INQUIRY_ID,
  status: 'pending',
  updatedAt: UPDATED_AT,
};

const DETAIL = {
  code: '7K3FQ9AM',
  id: INQUIRY_ID,
  inquiredOn: '2026-11-20',
  records: [{ id: 'record-1' }],
  status: 'pending',
  updatedAt: '2026-11-30T01:02:04.000Z',
};

const RESERVATION = {
  cancelledAt: null,
  cancelRevenue: null,
  code: '7K3FQ9AM',
  completedAt: null,
  id: RESERVATION_ID,
  refundAmount: null,
  status: 'reserved',
  updatedAt: '2026-11-30T01:02:05.000Z',
};

const FIELDS = {
  assignees: ['jo_yura' as const],
  babyGender: 'girl' as const,
  babyName: '서윤',
  conceptId: CONCEPT_ID,
  confirmedOn: '2026-11-30',
  customerName: '김고객',
  customerPhone: '01012345678',
  depositAmount: 50000,
  eventAt: '2026-12-20T11:00:00+09:00',
  eventLocation: '서울',
  extraComponents: [],
  guestCount: 10,
  hasSnap: true,
  requests: null,
  totalAmount: 300000,
};

function createTx() {
  return {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    choidolsangConcept: {
      findUnique: jest.fn(
        (): Promise<unknown> =>
          Promise.resolve({ deletedAt: null, id: CONCEPT_ID, updatedAt: UPDATED_AT }),
      ),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ deletedAt: new Date('2026-11-30T02:00:00.000Z') }),
      ),
    },
    choidolsangInquiry: {
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(INQUIRY_ROW)),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ status: 'confirmed', updatedAt: UPDATED_AT }),
      ),
    },
    choidolsangInquiryRecord: {
      findMany: jest.fn(() => Promise.resolve([{ id: 'record-1' }])),
    },
    choidolsangReservation: {
      findUnique: jest.fn((): Promise<unknown> => Promise.resolve(null)),
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({
          code: '7K3FQ9AM',
          id: RESERVATION_ID,
          inquiryId: INQUIRY_ID,
          status: 'reserved',
          updatedAt: UPDATED_AT,
        }),
      ),
    },
    choidolsangReservationExpense: {
      findFirst: jest.fn(
        (): Promise<unknown> => Promise.resolve({ updatedAt: EXPENSE_UPDATED_AT }),
      ),
    },
  };
}

function setup() {
  const tx = createTx();
  const inquiries = {
    addRecord: jest.fn(() =>
      Promise.resolve({ ...DETAIL, records: [{ id: 'record-1' }, { id: 'record-2' }] }),
    ),
    create: jest.fn(() => Promise.resolve(DETAIL)),
    reject: jest.fn(() => Promise.resolve({ ...DETAIL, status: 'rejected' })),
    reopen: jest.fn(() => Promise.resolve(DETAIL)),
    update: jest.fn(() => Promise.resolve(DETAIL)),
    updateRecord: jest.fn(() => Promise.resolve(DETAIL)),
  };
  const reservations = {
    addExpense: jest.fn(() => Promise.resolve(EXPENSE_LINE_RESULT)),
    removeExpense: jest.fn(() =>
      Promise.resolve({
        expense: null,
        reservation: {
          ...EXPENSE_LINE_RESULT.reservation,
          expenseAmount: 0,
          totalAmount: 300000,
        },
      }),
    ),
    updateExpense: jest.fn(() => Promise.resolve(EXPENSE_LINE_RESULT)),
    cancel: jest.fn(() =>
      Promise.resolve({
        ...RESERVATION,
        cancelledAt: '2026-11-30T03:00:00.000Z',
        cancelRevenue: 30000,
        refundAmount: 20000,
        status: 'cancelled',
      }),
    ),
    complete: jest.fn(() =>
      Promise.resolve({
        ...RESERVATION,
        completedAt: '2026-11-30T03:00:00.000Z',
        status: 'completed',
      }),
    ),
    create: jest.fn(() => Promise.resolve(RESERVATION)),
    update: jest.fn(() => Promise.resolve(RESERVATION)),
  };
  const concepts = {
    create: jest.fn(() =>
      Promise.resolve({ id: CONCEPT_ID, updatedAt: '2026-11-30T00:00:00.000Z' }),
    ),
    remove: jest.fn(() => Promise.resolve()),
    update: jest.fn(() =>
      Promise.resolve({ id: CONCEPT_ID, updatedAt: '2026-11-30T00:00:01.000Z' }),
    ),
  };
  const actions = new DandelionChoidolsangActions(
    inquiries as unknown as ChoidolsangInquiriesService,
    reservations as unknown as ChoidolsangReservationsService,
    concepts as unknown as ChoidolsangConceptsService,
  );

  return { actions, concepts, inquiries, reservations, tx, txClient: tx as unknown as Transaction };
}

async function errorOf(run: () => Promise<unknown>): Promise<DandelionError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof DandelionError) {
      return error;
    }

    throw error;
  }

  throw new Error('expected a DandelionError');
}

describe('DandelionChoidolsangActions inquiries', () => {
  it('C1 creates a pending inquiry through the service with the transaction', async () => {
    const { actions, inquiries, txClient } = setup();
    const result = await actions.createInquiry(txClient, {
      content: '문의',
      inquiredOn: '2026-11-30',
      kakaoNickname: '하늘맘',
    });

    expect(inquiries.create).toHaveBeenCalledWith(
      expect.objectContaining({ content: '문의', kakaoNickname: '하늘맘', status: 'pending' }),
      txClient,
    );
    expect(result).toEqual({
      data: {
        code: '7K3FQ9AM',
        inquiryId: INQUIRY_ID,
        recordId: 'record-1',
        status: 'pending',
        updatedAt: DETAIL.updatedAt,
      },
      targetId: INQUIRY_ID,
    });
  });

  // ADR-0028: 닉네임·내용 없이 만들면 기록이 없어 recordId가 null이다.
  it('C1 reports recordId null when the inquiry has no record', async () => {
    const { actions, inquiries, txClient } = setup();
    inquiries.create.mockResolvedValueOnce({ ...DETAIL, records: [] });
    const result = await actions.createInquiry(txClient, { inquiredOn: '2026-11-30' });

    expect(inquiries.create).toHaveBeenCalledWith(
      expect.objectContaining({ content: undefined, kakaoNickname: undefined }),
      txClient,
    );
    expect(result.data.recordId).toBeNull();
  });

  it('C2 passes a null nickname and a null rejection reason to clear them', async () => {
    const { actions, inquiries, txClient } = setup();
    await actions.updateInquiry(txClient, INQUIRY_ID, {
      desiredConceptId: null,
      desiredReservationAt: null,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      kakaoNickname: null,
      location: null,
      rejectionCategory: 'price',
      rejectionReason: null,
    });

    expect(inquiries.update).toHaveBeenCalledWith(
      '7K3FQ9AM',
      expect.objectContaining({ kakaoNickname: null, rejectionReason: null }),
      txClient,
    );
  });

  it('C2 locks the inquiry and rejects a stale expectedUpdatedAt with currentUpdatedAt', async () => {
    const { actions, inquiries, tx, txClient } = setup();
    const error = await errorOf(() =>
      actions.updateInquiry(txClient, INQUIRY_ID, {
        desiredConceptId: null,
        desiredReservationAt: null,
        expectedUpdatedAt: '2026-11-30T01:02:03.124Z',
        kakaoNickname: '하늘맘',
        location: null,
      }),
    );

    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(error.code).toBe('STATE_CHANGED');
    expect(error.details).toEqual({ currentUpdatedAt: UPDATED_AT.toISOString() });
    expect(inquiries.update).not.toHaveBeenCalled();
  });

  it('C2 accepts the same instant written with another offset', async () => {
    const { actions, inquiries, txClient } = setup();
    await actions.updateInquiry(txClient, INQUIRY_ID, {
      desiredConceptId: null,
      desiredReservationAt: null,
      expectedUpdatedAt: '2026-11-30T10:02:03.123+09:00',
      kakaoNickname: '바다맘',
      location: '부산',
    });

    expect(inquiries.update).toHaveBeenCalledWith(
      '7K3FQ9AM',
      {
        desiredConceptId: null,
        desiredReservationAt: null,
        kakaoNickname: '바다맘',
        location: '부산',
        rejectionCategory: undefined,
        rejectionReason: undefined,
      },
      txClient,
    );
  });

  it('answers 404 for a missing or hidden inquiry', async () => {
    const { actions, tx, txClient } = setup();
    tx.choidolsangInquiry.findUnique.mockResolvedValueOnce({
      ...INQUIRY_ROW,
      deletedAt: new Date(),
    });

    const error = await errorOf(() =>
      actions.changeInquiryStatus(txClient, INQUIRY_ID, {
        expectedStatus: 'pending',
        reason: '사유',
        rejectionCategory: 'other',
        status: 'rejected',
      }),
    );

    expect(error.details).toEqual({ resource: 'inquiry' });
  });

  it('C3 answers 409 with currentStatus when expectedStatus differs', async () => {
    const { actions, txClient } = setup();
    const error = await errorOf(() =>
      actions.changeInquiryStatus(txClient, INQUIRY_ID, {
        expectedStatus: 'rejected',
        status: 'pending',
      }),
    );

    expect(error.code).toBe('STATE_CHANGED');
    expect(error.details).toEqual({ currentStatus: 'pending' });
  });

  it('C3 answers 422 INVALID_TRANSITION for a transition the state does not allow', async () => {
    const { actions, inquiries, txClient } = setup();
    const error = await errorOf(() =>
      actions.changeInquiryStatus(txClient, INQUIRY_ID, {
        expectedStatus: 'pending',
        status: 'pending',
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
    expect(inquiries.reopen).not.toHaveBeenCalled();
  });

  it('C3 rejects with the category and the reason and reports the reservation id', async () => {
    const { actions, inquiries, txClient } = setup();
    const result = await actions.changeInquiryStatus(txClient, INQUIRY_ID, {
      expectedStatus: 'pending',
      reason: '일정 불가',
      rejectionCategory: 'schedule_conflict',
      status: 'rejected',
    });

    expect(inquiries.reject).toHaveBeenCalledWith(
      '7K3FQ9AM',
      { category: 'schedule_conflict', reason: '일정 불가' },
      txClient,
    );
    expect(result.data).toMatchObject({ reservationId: null, status: 'rejected' });
  });

  it('C3 rejects with the category only when no reason is sent', async () => {
    const { actions, inquiries, txClient } = setup();
    await actions.changeInquiryStatus(txClient, INQUIRY_ID, {
      expectedStatus: 'pending',
      rejectionCategory: 'price',
      status: 'rejected',
    });

    expect(inquiries.reject).toHaveBeenCalledWith(
      '7K3FQ9AM',
      { category: 'price', reason: null },
      txClient,
    );
  });

  it('C4 reports the id of the record it added', async () => {
    const { actions, inquiries, txClient } = setup();
    const result = await actions.addInquiryRecord(txClient, INQUIRY_ID, {
      content: '추가',
      recordedOn: '2026-11-21',
    });

    expect(inquiries.addRecord).toHaveBeenCalledWith(
      '7K3FQ9AM',
      { content: '추가', recordedOn: '2026-11-21' },
      txClient,
    );
    expect(result.data).toMatchObject({ inquiredOn: '2026-11-20', recordId: 'record-2' });
  });
});

describe('DandelionChoidolsangActions reservations', () => {
  it('C6 answers 409 ALREADY_EXISTS when the inquiry already has a reservation', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ id: RESERVATION_ID });

    const error = await errorOf(() =>
      actions.createReservation(txClient, {
        ...FIELDS,
        expectedInquiryStatus: 'pending',
        inquiryId: INQUIRY_ID,
      }),
    );

    expect(error.code).toBe('ALREADY_EXISTS');
    expect(reservations.create).not.toHaveBeenCalled();
  });

  it('C6 answers 409 STATE_CHANGED when the inquiry status differs', async () => {
    const { actions, txClient } = setup();
    const error = await errorOf(() =>
      actions.createReservation(txClient, {
        ...FIELDS,
        expectedInquiryStatus: 'rejected',
        inquiryId: INQUIRY_ID,
      }),
    );

    expect(error.details).toEqual({ currentStatus: 'pending' });
  });

  it('C6 creates the reservation from the inquiry code, without integration-only fields', async () => {
    const { actions, reservations, txClient } = setup();
    const result = await actions.createReservation(txClient, {
      ...FIELDS,
      expectedInquiryStatus: 'pending',
      inquiryId: INQUIRY_ID,
    });

    expect(reservations.create).toHaveBeenCalledWith(
      { ...FIELDS, inquiryCode: '7K3FQ9AM' },
      txClient,
    );
    expect(result).toEqual({
      data: {
        code: '7K3FQ9AM',
        inquiryId: INQUIRY_ID,
        inquiryStatus: 'confirmed',
        reservationId: RESERVATION_ID,
        status: 'reserved',
        updatedAt: RESERVATION.updatedAt,
      },
      targetId: RESERVATION_ID,
    });
  });

  it('locks the inquiry before the reservation (lock order)', async () => {
    const { actions, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    await actions.changeReservationStatus(txClient, RESERVATION_ID, {
      expectedStatus: 'reserved',
      status: 'completed',
    });

    const sql = tx.$executeRaw.mock.calls.map((call) => (call as unknown[])[0] as string[]);
    expect(sql[0]!.join('')).toContain('"choidolsang"."inquiries"');
    expect(sql[1]!.join('')).toContain('"choidolsang"."reservations"');
  });

  it('answers 404 for a missing reservation', async () => {
    const { actions, txClient } = setup();
    const error = await errorOf(() =>
      actions.changeReservationStatus(txClient, RESERVATION_ID, {
        expectedStatus: 'reserved',
        status: 'completed',
      }),
    );

    expect(error.details).toEqual({ resource: 'reservation' });
  });

  it('C7 answers 422 INVALID_TRANSITION when the reservation is no longer reserved', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    tx.choidolsangReservation.findUniqueOrThrow.mockResolvedValueOnce({
      code: '7K3FQ9AM',
      id: RESERVATION_ID,
      inquiryId: INQUIRY_ID,
      status: 'completed',
      updatedAt: UPDATED_AT,
    });

    const error = await errorOf(() =>
      actions.updateReservation(txClient, RESERVATION_ID, {
        ...FIELDS,
        expectedUpdatedAt: UPDATED_AT.toISOString(),
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
    expect(reservations.update).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', undefined],
    ['null', null],
  ])('C7 keeps the current extraComponents when the key is %s', async (_label, value) => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    tx.choidolsangReservation.findUniqueOrThrow
      .mockResolvedValueOnce({
        code: '7K3FQ9AM',
        id: RESERVATION_ID,
        inquiryId: INQUIRY_ID,
        status: 'reserved',
        updatedAt: UPDATED_AT,
      })
      .mockResolvedValueOnce({ extraComponents: ['풍선', '케이크'] } as never);
    const { extraComponents: _omit, ...rest } = FIELDS;

    await actions.updateReservation(txClient, RESERVATION_ID, {
      ...rest,
      ...(value === undefined ? {} : { extraComponents: value as unknown as string[] }),
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(reservations.update).toHaveBeenCalledWith(
      '7K3FQ9AM',
      expect.objectContaining({ extraComponents: ['풍선', '케이크'] }),
      txClient,
    );
  });

  // ADR-0029: C7은 지출을 넘기지 않으므로 서비스가 지금 지출을 그대로 둔다.
  it('C7 never passes expenses to the service', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });

    await actions.updateReservation(txClient, RESERVATION_ID, {
      ...FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    const calls = reservations.update.mock.calls as unknown as [string, object, unknown][];
    expect(calls[0]?.[1]).not.toHaveProperty('expenses');
  });

  it('C7 replaces extraComponents with an empty list when [] is sent', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });

    await actions.updateReservation(txClient, RESERVATION_ID, {
      ...FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(reservations.update).toHaveBeenCalledWith(
      '7K3FQ9AM',
      expect.objectContaining({ extraComponents: [] }),
      txClient,
    );
  });

  it('C8 completes and reports completedAt and the inquiry status', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    const result = await actions.changeReservationStatus(txClient, RESERVATION_ID, {
      expectedStatus: 'reserved',
      status: 'completed',
    });

    expect(reservations.complete).toHaveBeenCalledWith('7K3FQ9AM', txClient);
    expect(result.data).toMatchObject({
      completedAt: '2026-11-30T03:00:00.000Z',
      inquiryStatus: 'confirmed',
      status: 'completed',
    });
  });

  it('C9 passes the requested refund amount as is (no rule value)', async () => {
    const { actions, reservations, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    tx.choidolsangInquiry.findUniqueOrThrow.mockResolvedValueOnce({
      status: 'cancelled',
      updatedAt: UPDATED_AT,
    });
    const result = await actions.changeReservationStatus(txClient, RESERVATION_ID, {
      expectedStatus: 'reserved',
      refundAmount: 20000,
      status: 'cancelled',
    });

    expect(reservations.cancel).toHaveBeenCalledWith('7K3FQ9AM', { refundAmount: 20000 }, txClient);
    expect(result.data).toMatchObject({
      cancelRevenue: 30000,
      inquiryStatus: 'cancelled',
      refundAmount: 20000,
      status: 'cancelled',
    });
  });

  it('C8 and C9 answer 422 when expectedStatus matches a finished reservation', async () => {
    const { actions, tx, txClient } = setup();
    tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    tx.choidolsangReservation.findUniqueOrThrow.mockResolvedValueOnce({
      code: '7K3FQ9AM',
      id: RESERVATION_ID,
      inquiryId: INQUIRY_ID,
      status: 'cancelled',
      updatedAt: UPDATED_AT,
    });

    const error = await errorOf(() =>
      actions.changeReservationStatus(txClient, RESERVATION_ID, {
        expectedStatus: 'cancelled',
        refundAmount: 0,
        status: 'cancelled',
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
  });
});

describe('DandelionChoidolsangActions reservation expenses (ADR-0029 결정 7-2)', () => {
  /** 잠근 예약의 상태를 정한다 */
  function withStatus(status: string) {
    const context = setup();
    context.tx.choidolsangReservation.findUnique.mockResolvedValueOnce({ inquiryId: INQUIRY_ID });
    context.tx.choidolsangReservation.findUniqueOrThrow.mockResolvedValueOnce({
      code: '7K3FQ9AM',
      id: RESERVATION_ID,
      inquiryId: INQUIRY_ID,
      status,
      updatedAt: UPDATED_AT,
    });
    return context;
  }

  const LINE = { amount: 30000, category: 'rice_cake' as const };
  const LINE_DATA = {
    amount: 30000,
    category: 'rice_cake',
    expenseAmount: 30000,
    expenseId: EXPENSE_ID,
    expenseUpdatedAt: '2026-12-09T01:02:04.000Z',
    incomeAmount: 300000,
    reservationId: RESERVATION_ID,
    reservationStatus: 'reserved',
    reservationUpdatedAt: '2026-12-09T01:02:04.000Z',
    totalAmount: 330000,
  };

  it('C13 adds a line through the service and reports the new id and amounts', async () => {
    const { actions, reservations, txClient } = withStatus('reserved');
    const result = await actions.addReservationExpense(txClient, RESERVATION_ID, {
      ...LINE,
      expectedStatus: 'reserved',
    });

    // 연동 전용 필드(expectedStatus)는 서비스에 넘기지 않는다.
    expect(reservations.addExpense).toHaveBeenCalledWith(RESERVATION_ID, LINE, txClient);
    expect(result).toEqual({ data: LINE_DATA });
  });

  it('C13 accepts a completed reservation while the edit policy allows it', async () => {
    const { actions, reservations, txClient } = withStatus('completed');

    await actions.addReservationExpense(txClient, RESERVATION_ID, {
      ...LINE,
      expectedStatus: 'completed',
    });

    expect(reservations.addExpense).toHaveBeenCalled();
  });

  it('C13 answers 409 with currentStatus when expectedStatus differs', async () => {
    const { actions, reservations, txClient } = withStatus('completed');
    const error = await errorOf(() =>
      actions.addReservationExpense(txClient, RESERVATION_ID, {
        ...LINE,
        expectedStatus: 'reserved',
      }),
    );

    expect([error.code, error.details]).toEqual(['STATE_CHANGED', { currentStatus: 'completed' }]);
    expect(reservations.addExpense).not.toHaveBeenCalled();
  });

  it('C13 answers 422 INVALID_TRANSITION for a cancelled reservation', async () => {
    const { actions, reservations, txClient } = withStatus('cancelled');
    const error = await errorOf(() =>
      actions.addReservationExpense(txClient, RESERVATION_ID, {
        ...LINE,
        expectedStatus: 'cancelled',
      }),
    );

    expect([error.code, error.details]).toEqual([
      'INVALID_TRANSITION',
      { currentStatus: 'cancelled' },
    ]);
    expect(reservations.addExpense).not.toHaveBeenCalled();
  });

  it('C13 answers 422 for a completed reservation once the edit policy is reverted', async () => {
    const policy = jest
      .spyOn(editPolicy, 'isEditableReservationStatus')
      .mockImplementation((status) => status === 'reserved');
    const { actions, txClient } = withStatus('completed');
    const error = await errorOf(() =>
      actions.addReservationExpense(txClient, RESERVATION_ID, {
        ...LINE,
        expectedStatus: 'completed',
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
    policy.mockRestore();
  });

  it('C14 locks the inquiry, the reservation, then the expense line (lock order)', async () => {
    const { actions, reservations, tx, txClient } = withStatus('reserved');
    const result = await actions.updateReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
      ...LINE,
      expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
    });

    const sql = tx.$executeRaw.mock.calls.map((call) => (call as unknown[])[0] as string[]);
    expect(sql.map((parts) => parts.join(''))).toEqual([
      expect.stringContaining('"choidolsang"."inquiries"'),
      expect.stringContaining('"choidolsang"."reservations"'),
      expect.stringContaining('"choidolsang"."reservation_expenses"'),
    ]);
    expect(tx.choidolsangReservationExpense.findFirst).toHaveBeenCalledWith({
      select: { updatedAt: true },
      where: { id: EXPENSE_ID, reservationId: RESERVATION_ID },
    });
    expect(reservations.updateExpense).toHaveBeenCalledWith(
      RESERVATION_ID,
      EXPENSE_ID,
      LINE,
      txClient,
    );
    expect(result).toEqual({ data: LINE_DATA });
  });

  it('C14 answers 409 with the line updatedAt when expectedUpdatedAt is stale', async () => {
    const { actions, reservations, txClient } = withStatus('reserved');
    const error = await errorOf(() =>
      actions.updateReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
        ...LINE,
        expectedUpdatedAt: UPDATED_AT.toISOString(),
      }),
    );

    expect([error.code, error.details]).toEqual([
      'STATE_CHANGED',
      { currentUpdatedAt: EXPENSE_UPDATED_AT.toISOString() },
    ]);
    expect(reservations.updateExpense).not.toHaveBeenCalled();
  });

  it('C14 and C15 answer 404 expense for a line of another reservation', async () => {
    const update = withStatus('reserved');
    update.tx.choidolsangReservationExpense.findFirst.mockResolvedValueOnce(null);
    const remove = withStatus('reserved');
    remove.tx.choidolsangReservationExpense.findFirst.mockResolvedValueOnce(null);
    const expected = EXPENSE_UPDATED_AT.toISOString();

    const errors = [
      await errorOf(() =>
        update.actions.updateReservationExpense(update.txClient, RESERVATION_ID, EXPENSE_ID, {
          ...LINE,
          expectedUpdatedAt: expected,
        }),
      ),
      await errorOf(() =>
        remove.actions.deleteReservationExpense(remove.txClient, RESERVATION_ID, EXPENSE_ID, {
          expectedUpdatedAt: expected,
        }),
      ),
    ];

    expect(errors.map((error) => [error.code, error.details])).toEqual([
      ['NOT_FOUND', { resource: 'expense' }],
      ['NOT_FOUND', { resource: 'expense' }],
    ]);
    expect(update.reservations.updateExpense).not.toHaveBeenCalled();
    expect(remove.reservations.removeExpense).not.toHaveBeenCalled();
  });

  it('C14 answers 404 reservation before looking at the line', async () => {
    const { actions, tx, txClient } = setup();
    const error = await errorOf(() =>
      actions.updateReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
        ...LINE,
        expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
      }),
    );

    expect(error.details).toEqual({ resource: 'reservation' });
    expect(tx.choidolsangReservationExpense.findFirst).not.toHaveBeenCalled();
  });

  it('C15 deletes the line and reports deleted with the new amounts', async () => {
    const { actions, reservations, txClient } = withStatus('reserved');
    const result = await actions.deleteReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
      expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
    });

    expect(reservations.removeExpense).toHaveBeenCalledWith(RESERVATION_ID, EXPENSE_ID, txClient);
    expect(result).toEqual({
      data: {
        deleted: true,
        expenseAmount: 0,
        expenseId: EXPENSE_ID,
        incomeAmount: 300000,
        reservationId: RESERVATION_ID,
        reservationStatus: 'reserved',
        reservationUpdatedAt: '2026-12-09T01:02:04.000Z',
        totalAmount: 300000,
      },
    });
  });

  it('C15 answers 422 INVALID_TRANSITION for a cancelled reservation', async () => {
    const { actions, reservations, txClient } = withStatus('cancelled');
    const error = await errorOf(() =>
      actions.deleteReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
        expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
      }),
    );

    expect(error.code).toBe('INVALID_TRANSITION');
    expect(reservations.removeExpense).not.toHaveBeenCalled();
  });
});

describe('DandelionChoidolsangActions concepts', () => {
  it('C10 creates a concept', async () => {
    const { actions, concepts, txClient } = setup();
    const result = await actions.createConcept(txClient, { name: '한복', price: 1 });

    expect(concepts.create).toHaveBeenCalledWith(
      { components: undefined, name: '한복', price: 1 },
      txClient,
    );
    expect(result.targetId).toBe(CONCEPT_ID);
  });

  it('C11 answers 404 for a hidden concept', async () => {
    const { actions, tx, txClient } = setup();
    tx.choidolsangConcept.findUnique.mockResolvedValueOnce({
      deletedAt: new Date(),
      id: CONCEPT_ID,
      updatedAt: UPDATED_AT,
    });

    const error = await errorOf(() =>
      actions.updateConcept(txClient, CONCEPT_ID, {
        expectedUpdatedAt: UPDATED_AT.toISOString(),
        name: 'x',
        price: 1,
      }),
    );

    expect(error.details).toEqual({ resource: 'concept' });
  });

  it.each([
    ['missing', undefined],
    ['null', null],
  ])('C11 keeps the current components when the key is %s', async (_label, value) => {
    const { actions, concepts, tx, txClient } = setup();
    tx.choidolsangConcept.findUniqueOrThrow.mockResolvedValueOnce({
      components: ['떡', '과일'],
    } as never);

    await actions.updateConcept(txClient, CONCEPT_ID, {
      ...(value === undefined ? {} : { components: value as unknown as string[] }),
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      name: '한복',
      price: 1,
    });

    expect(concepts.update).toHaveBeenCalledWith(
      CONCEPT_ID,
      { components: ['떡', '과일'], name: '한복', price: 1 },
      txClient,
    );
  });

  it('C11 replaces components when a list is sent', async () => {
    const { actions, concepts, tx, txClient } = setup();

    await actions.updateConcept(txClient, CONCEPT_ID, {
      components: [],
      expectedUpdatedAt: UPDATED_AT.toISOString(),
      name: '한복',
      price: 1,
    });

    expect(concepts.update).toHaveBeenCalledWith(
      CONCEPT_ID,
      { components: [], name: '한복', price: 1 },
      txClient,
    );
    expect(tx.choidolsangConcept.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it('C12 soft-deletes and reports deletedAt', async () => {
    const { actions, concepts, txClient } = setup();
    const result = await actions.deleteConcept(txClient, CONCEPT_ID, {
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(concepts.remove).toHaveBeenCalledWith(CONCEPT_ID, txClient);
    expect(result.data).toEqual({ conceptId: CONCEPT_ID, deletedAt: '2026-11-30T02:00:00.000Z' });
  });

  it('C12 rejects a stale expectedUpdatedAt', async () => {
    const { actions, concepts, txClient } = setup();
    const error = await errorOf(() =>
      actions.deleteConcept(txClient, CONCEPT_ID, {
        expectedUpdatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    expect(error.code).toBe('STATE_CHANGED');
    expect(concepts.remove).not.toHaveBeenCalled();
  });
});

// ADR-0030: 숨김 삭제한 문의. 문의 쪽(C2~C6)은 404 inquiry 그대로, 이어진 예약(C7~C9·C13~C15)은 그대로 다룬다.
describe('DandelionChoidolsangActions hidden inquiry (ADR-0030)', () => {
  const HIDDEN_ROW = { ...INQUIRY_ROW, deletedAt: new Date('2026-12-01T03:00:00.000Z') };
  const RECORD_INPUT = { content: '추가', recordedOn: '2026-12-02' };

  /** 숨긴 문의에 이어진 예약(예약중)을 잠글 수 있게 한다. */
  function withHiddenInquiry() {
    const context = setup();
    context.tx.choidolsangInquiry.findUnique.mockResolvedValue(HIDDEN_ROW);
    context.tx.choidolsangReservation.findUnique.mockResolvedValue({ inquiryId: INQUIRY_ID });

    return context;
  }

  it.each([
    [
      'C2',
      (c: ReturnType<typeof setup>) =>
        c.actions.updateInquiry(c.txClient, INQUIRY_ID, {
          desiredConceptId: null,
          desiredReservationAt: null,
          expectedUpdatedAt: UPDATED_AT.toISOString(),
          kakaoNickname: null,
          location: null,
        }),
    ],
    [
      'C3',
      (c: ReturnType<typeof setup>) =>
        c.actions.changeInquiryStatus(c.txClient, INQUIRY_ID, {
          expectedStatus: 'pending',
          rejectionCategory: 'other',
          status: 'rejected',
        }),
    ],
    [
      'C4',
      (c: ReturnType<typeof setup>) =>
        c.actions.addInquiryRecord(c.txClient, INQUIRY_ID, RECORD_INPUT),
    ],
    [
      'C5',
      (c: ReturnType<typeof setup>) =>
        c.actions.updateInquiryRecord(c.txClient, INQUIRY_ID, 'record-1', RECORD_INPUT),
    ],
    [
      'C6',
      (c: ReturnType<typeof setup>) =>
        c.actions.createReservation(c.txClient, {
          ...FIELDS,
          expectedInquiryStatus: 'pending',
          inquiryId: INQUIRY_ID,
        }),
    ],
  ])('%s still answers 404 inquiry', async (_label, run) => {
    const context = setup();
    context.tx.choidolsangInquiry.findUnique.mockResolvedValue(HIDDEN_ROW);

    const error = await errorOf(() => run(context));

    expect([error.code, error.details]).toEqual(['NOT_FOUND', { resource: 'inquiry' }]);
    expect(context.inquiries.update).not.toHaveBeenCalled();
    expect(context.inquiries.reject).not.toHaveBeenCalled();
    expect(context.inquiries.addRecord).not.toHaveBeenCalled();
    expect(context.inquiries.updateRecord).not.toHaveBeenCalled();
    expect(context.reservations.create).not.toHaveBeenCalled();
  });

  it('C7 updates the reservation of a hidden inquiry', async () => {
    const { actions, reservations, txClient } = withHiddenInquiry();

    await actions.updateReservation(txClient, RESERVATION_ID, {
      ...FIELDS,
      expectedUpdatedAt: UPDATED_AT.toISOString(),
    });

    expect(reservations.update).toHaveBeenCalled();
  });

  it('C8 completes the reservation of a hidden inquiry', async () => {
    const { actions, reservations, txClient } = withHiddenInquiry();

    await actions.changeReservationStatus(txClient, RESERVATION_ID, {
      expectedStatus: 'reserved',
      status: 'completed',
    });

    expect(reservations.complete).toHaveBeenCalledWith('7K3FQ9AM', txClient);
  });

  it('C9 cancels the reservation of a hidden inquiry, still locking the inquiry first', async () => {
    const { actions, reservations, tx, txClient } = withHiddenInquiry();

    await actions.changeReservationStatus(txClient, RESERVATION_ID, {
      expectedStatus: 'reserved',
      refundAmount: 0,
      status: 'cancelled',
    });

    expect(reservations.cancel).toHaveBeenCalledWith('7K3FQ9AM', { refundAmount: 0 }, txClient);
    const sql = tx.$executeRaw.mock.calls.map((call) => (call as unknown[])[0] as string[]);
    expect(sql[0]!.join('')).toContain('"choidolsang"."inquiries"');
    expect(sql[1]!.join('')).toContain('"choidolsang"."reservations"');
  });

  it('C13~C15 change expenses of the reservation of a hidden inquiry', async () => {
    const { actions, reservations, txClient } = withHiddenInquiry();
    const line = { amount: 30000, category: 'rice_cake' as const };

    await actions.addReservationExpense(txClient, RESERVATION_ID, {
      ...line,
      expectedStatus: 'reserved',
    });
    await actions.updateReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
      ...line,
      expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
    });
    await actions.deleteReservationExpense(txClient, RESERVATION_ID, EXPENSE_ID, {
      expectedUpdatedAt: EXPENSE_UPDATED_AT.toISOString(),
    });

    expect(reservations.addExpense).toHaveBeenCalled();
    expect(reservations.updateExpense).toHaveBeenCalled();
    expect(reservations.removeExpense).toHaveBeenCalled();
  });
});
