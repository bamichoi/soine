// 단델리온 연동 초이돌상 업무 동작 (ADR-0020 2-1 C1~C12, ADR-0029 결정 7-2 C13~C15). 사람이 확정해야 함: 데이터 변경 동작.
//
// 모든 동작은 DandelionIdempotencyService가 연 트랜잭션(tx) 안에서 돈다.
//  1. 대상 행을 SELECT ... FOR UPDATE로 잠그고 읽는다(초이돌상 잠금 순서: 문의 → 예약 → 지출).
//  2. expectedStatus·expectedUpdatedAt을 비교한다(1-4). 다르면 409 STATE_CHANGED,
//     같지만 그 상태에서 할 수 없는 전환이면 422 INVALID_TRANSITION.
//  3. 기존 서비스 메서드를 같은 tx로 부른다. DB를 직접 고치지 않는다.
//  4. 응답 data를 같은 트랜잭션 안에서 만든다(커밋 전 상태).
// 서비스가 던진 예외는 DandelionIdempotencyService가 오류 코드로 바꾼다(dandelion-errors.ts).
import { Injectable } from '@nestjs/common';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangConceptsService } from '../../../choidolsang/concepts/concepts.service';
import type { ConceptDto } from '../../../choidolsang/concepts/dto/concept.dto';
import type { InquiryRecordDto } from '../../../choidolsang/inquiries/dto/inquiry-record.dto';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangInquiriesService } from '../../../choidolsang/inquiries/inquiries.service';
import type {
  ExpenseFieldsDto,
  ReservationFieldsDto,
} from '../../../choidolsang/reservations/dto/create-reservation.dto';
import { isEditableReservationStatus } from '../../../choidolsang/reservations/edit-policy';
import type { ExpenseLineResult } from '../../../choidolsang/reservations/reservations.service';
// biome-ignore lint/style/useImportType: NestJS needs the runtime value for dependency injection metadata.
import { ChoidolsangReservationsService } from '../../../choidolsang/reservations/reservations.service';
import type { Transaction } from '../../../common/transaction';
import type { ChoidolsangReservationStatus } from '../../../generated/prisma/client';
import { DandelionError } from '../dandelion-errors';
import type {
  DandelionDeleteConceptDto,
  DandelionUpdateConceptDto,
} from '../dto/dandelion-concept.dto';
import type {
  DandelionAddExpenseDto,
  DandelionDeleteExpenseDto,
  DandelionUpdateExpenseDto,
} from '../dto/dandelion-expense.dto';
import type {
  DandelionCreateInquiryDto,
  DandelionInquiryStatusDto,
  DandelionUpdateInquiryDto,
} from '../dto/dandelion-inquiry.dto';
import type {
  DandelionCreateReservationDto,
  DandelionReservationStatusDto,
  DandelionUpdateReservationDto,
} from '../dto/dandelion-reservation.dto';

type Result<T> = { data: T; targetId?: string };

function notFound(resource: string): DandelionError {
  return new DandelionError('NOT_FOUND', { resource });
}

/** CDC 값을 바꿔 보낸 수정 시각과 밀리초까지 같은지(D-16). */
export function assertUpdatedAt(current: Date, expected: string): void {
  if (new Date(expected).getTime() !== current.getTime()) {
    throw new DandelionError('STATE_CHANGED', { currentUpdatedAt: current.toISOString() });
  }
}

export function assertStatus(current: string, expected: string): void {
  if (current !== expected) {
    throw new DandelionError('STATE_CHANGED', { currentStatus: current });
  }
}

/** 예약 입력 항목만 골라 서비스에 넘긴다(연동 전용 필드는 넘기지 않는다). */
function reservationFields(input: ReservationFieldsDto): ReservationFieldsDto {
  return {
    assignees: input.assignees,
    babyGender: input.babyGender,
    babyName: input.babyName,
    conceptId: input.conceptId,
    confirmedOn: input.confirmedOn,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    depositAmount: input.depositAmount,
    eventAt: input.eventAt,
    eventLocation: input.eventLocation,
    extraComponents: input.extraComponents,
    guestCount: input.guestCount,
    hasSnap: input.hasSnap,
    requests: input.requests,
    totalAmount: input.totalAmount,
  };
}

/** 지출을 더하고 고치고 지울 수 있는 상태인지(edit-policy.ts, 지금 예약중·업무 완료). 아니면 422. */
function assertExpensesEditable(status: ChoidolsangReservationStatus): void {
  if (!isEditableReservationStatus(status)) {
    throw new DandelionError('INVALID_TRANSITION', { currentStatus: status });
  }
}

function expenseFields(input: ExpenseFieldsDto): ExpenseFieldsDto {
  return { amount: input.amount, category: input.category };
}

/** C13~C15 응답의 예약 금액 부분(바뀐 뒤 값) */
function reservationAmounts({ reservation }: ExpenseLineResult) {
  return {
    expenseAmount: reservation.expenseAmount,
    incomeAmount: reservation.incomeAmount,
    reservationId: reservation.id,
    reservationStatus: reservation.status,
    reservationUpdatedAt: reservation.updatedAt,
    totalAmount: reservation.totalAmount,
  };
}

/** C13·C14 응답 data */
function expenseLineData(result: ExpenseLineResult) {
  const expense = result.expense!;

  return {
    ...reservationAmounts(result),
    amount: expense.amount,
    category: expense.category,
    expenseId: expense.id,
    expenseUpdatedAt: expense.updatedAt,
  };
}

function conceptFields(input: ConceptDto): ConceptDto {
  return { components: input.components, name: input.name, price: input.price };
}

@Injectable()
export class DandelionChoidolsangActions {
  constructor(
    private readonly inquiries: ChoidolsangInquiriesService,
    private readonly reservations: ChoidolsangReservationsService,
    private readonly concepts: ChoidolsangConceptsService,
  ) {}

  // ─── 잠금 ───

  /** 문의 행을 잠그고 읽는다. 없거나 숨김 삭제됐으면 404. */
  private async lockInquiry(tx: Transaction, inquiryId: string) {
    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."inquiries" WHERE "id" = ${inquiryId}::uuid FOR UPDATE`;
    const inquiry = await tx.choidolsangInquiry.findUnique({
      select: { code: true, deletedAt: true, id: true, status: true, updatedAt: true },
      where: { id: inquiryId },
    });

    if (!inquiry || inquiry.deletedAt) {
      throw notFound('inquiry');
    }

    return inquiry;
  }

  /** 예약 행을 잠그고 읽는다. 예약을 만든 문의가 숨김 삭제됐으면 그 예약도 없는 것으로 본다. */
  private async lockReservation(tx: Transaction, reservationId: string) {
    const head = await tx.choidolsangReservation.findUnique({
      select: { inquiryId: true },
      where: { id: reservationId },
    });

    if (!head) {
      throw notFound('reservation');
    }

    // 잠금 순서: 문의 → 예약 (예약 만들기·취소와 같다)
    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."inquiries" WHERE "id" = ${head.inquiryId}::uuid FOR UPDATE`;
    const inquiry = await tx.choidolsangInquiry.findUnique({
      select: { deletedAt: true },
      where: { id: head.inquiryId },
    });

    if (!inquiry || inquiry.deletedAt) {
      throw notFound('reservation');
    }

    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."reservations" WHERE "id" = ${reservationId}::uuid FOR UPDATE`;

    return tx.choidolsangReservation.findUniqueOrThrow({
      select: { code: true, id: true, inquiryId: true, status: true, updatedAt: true },
      where: { id: reservationId },
    });
  }

  /** 지출 줄을 잠그고 읽는다(예약 다음). 없거나 다른 예약의 줄이면 404 expense. */
  private async lockExpense(tx: Transaction, reservationId: string, expenseId: string) {
    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."reservation_expenses" WHERE "id" = ${expenseId}::uuid FOR UPDATE`;
    const expense = await tx.choidolsangReservationExpense.findFirst({
      select: { updatedAt: true },
      where: { id: expenseId, reservationId },
    });

    if (!expense) {
      throw notFound('expense');
    }

    return expense;
  }

  /** 컨셉 행을 잠그고 읽는다. 없거나 숨김 삭제됐으면 404. */
  private async lockConcept(tx: Transaction, conceptId: string) {
    await tx.$executeRaw`SELECT 1 FROM "choidolsang"."concepts" WHERE "id" = ${conceptId}::uuid FOR UPDATE`;
    const concept = await tx.choidolsangConcept.findUnique({
      select: { deletedAt: true, id: true, updatedAt: true },
      where: { id: conceptId },
    });

    if (!concept || concept.deletedAt) {
      throw notFound('concept');
    }

    return concept;
  }

  private inquiryState(tx: Transaction, inquiryId: string) {
    return tx.choidolsangInquiry.findUniqueOrThrow({
      select: { status: true, updatedAt: true },
      where: { id: inquiryId },
    });
  }

  // ─── 문의 ───

  /** C1 문의 추가(대기). 문의 내용이 있으면 첫 기록이 함께 생긴다(없으면 recordId null, ADR-0028). */
  async createInquiry(tx: Transaction, input: DandelionCreateInquiryDto) {
    const detail = await this.inquiries.create(
      {
        content: input.content,
        desiredConceptId: input.desiredConceptId,
        desiredReservationAt: input.desiredReservationAt,
        inquiredOn: input.inquiredOn,
        kakaoNickname: input.kakaoNickname,
        location: input.location,
        status: 'pending',
      },
      tx,
    );

    return {
      data: {
        code: detail.code,
        inquiryId: detail.id,
        recordId: detail.records[0]?.id ?? null,
        status: detail.status,
        updatedAt: detail.updatedAt,
      },
      targetId: detail.id,
    } satisfies Result<unknown>;
  }

  /** C2 문의 선택 항목 전체 교체 */
  async updateInquiry(tx: Transaction, inquiryId: string, input: DandelionUpdateInquiryDto) {
    const inquiry = await this.lockInquiry(tx, inquiryId);
    assertUpdatedAt(inquiry.updatedAt, input.expectedUpdatedAt);

    const detail = await this.inquiries.update(
      inquiry.code,
      {
        desiredConceptId: input.desiredConceptId,
        desiredReservationAt: input.desiredReservationAt,
        kakaoNickname: input.kakaoNickname,
        location: input.location,
        rejectionCategory: input.rejectionCategory,
        rejectionReason: input.rejectionReason,
      },
      tx,
    );

    return {
      data: {
        code: detail.code,
        inquiryId: detail.id,
        status: detail.status,
        updatedAt: detail.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  /** C3 문의 거절(pending → rejected)·재개(rejected → pending) */
  async changeInquiryStatus(tx: Transaction, inquiryId: string, input: DandelionInquiryStatusDto) {
    const inquiry = await this.lockInquiry(tx, inquiryId);
    assertStatus(inquiry.status, input.expectedStatus);

    const from = input.status === 'rejected' ? 'pending' : 'rejected';

    if (inquiry.status !== from) {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: inquiry.status });
    }

    const detail =
      input.status === 'rejected'
        ? await this.inquiries.reject(
            inquiry.code,
            { category: input.rejectionCategory!, reason: input.reason ?? null },
            tx,
          )
        : await this.inquiries.reopen(inquiry.code, tx);
    const reservation = await tx.choidolsangReservation.findUnique({
      select: { id: true },
      where: { inquiryId },
    });

    return {
      data: {
        code: detail.code,
        inquiryId: detail.id,
        reservationId: reservation?.id ?? null,
        status: detail.status,
        updatedAt: detail.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  /** C4 문의 기록 추가. 문의 날짜는 첫 기록 날짜로 맞춰진다. */
  async addInquiryRecord(tx: Transaction, inquiryId: string, input: InquiryRecordDto) {
    const inquiry = await this.lockInquiry(tx, inquiryId);
    const before = await tx.choidolsangInquiryRecord.findMany({
      select: { id: true },
      where: { inquiryId },
    });
    const known = new Set(before.map((record) => record.id));
    const detail = await this.inquiries.addRecord(
      inquiry.code,
      { content: input.content, recordedOn: input.recordedOn },
      tx,
    );
    const added = detail.records.find((record) => !known.has(record.id));

    return {
      data: {
        inquiredOn: detail.inquiredOn,
        inquiryId: detail.id,
        recordId: added?.id ?? null,
        updatedAt: detail.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  /** C5 문의 기록 수정(잠금 없이 전체 교체, D-7). 다른 문의의 기록이면 404. */
  async updateInquiryRecord(
    tx: Transaction,
    inquiryId: string,
    recordId: string,
    input: InquiryRecordDto,
  ) {
    const inquiry = await this.lockInquiry(tx, inquiryId);
    const detail = await this.inquiries.updateRecord(
      inquiry.code,
      recordId,
      { content: input.content, recordedOn: input.recordedOn },
      tx,
    );

    return {
      data: {
        inquiredOn: detail.inquiredOn,
        inquiryId: detail.id,
        recordId,
        updatedAt: detail.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  // ─── 예약 ───

  /** C6 문의에서 예약 만들기. 문의가 confirmed가 된다(대기로 못 돌린다). */
  async createReservation(tx: Transaction, input: DandelionCreateReservationDto) {
    const inquiry = await this.lockInquiry(tx, input.inquiryId);
    const existing = await tx.choidolsangReservation.findUnique({
      select: { id: true },
      where: { inquiryId: inquiry.id },
    });

    if (existing) {
      throw new DandelionError('ALREADY_EXISTS', { reservationId: existing.id });
    }

    assertStatus(inquiry.status, input.expectedInquiryStatus);

    const reservation = await this.reservations.create(
      { ...reservationFields(input), inquiryCode: inquiry.code },
      tx,
    );
    const after = await this.inquiryState(tx, inquiry.id);

    return {
      data: {
        code: reservation.code,
        inquiryId: inquiry.id,
        inquiryStatus: after.status,
        reservationId: reservation.id,
        status: reservation.status,
        updatedAt: reservation.updatedAt,
      },
      targetId: reservation.id,
    } satisfies Result<unknown>;
  }

  /** C7 예약 수정(예약중일 때만). extraComponents가 없거나 null이면 지금 값을 유지한다. */
  async updateReservation(
    tx: Transaction,
    reservationId: string,
    input: DandelionUpdateReservationDto,
  ) {
    const current = await this.lockReservation(tx, reservationId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    if (current.status !== 'reserved') {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: current.status });
    }

    // extraComponents가 빠졌거나 null이면 지금 값을 그대로 둔다(단델리온 액션은 목록 입력을 null로 보낸다).
    const fields = reservationFields(input);

    if (input.extraComponents == null) {
      const { extraComponents } = await tx.choidolsangReservation.findUniqueOrThrow({
        select: { extraComponents: true },
        where: { id: current.id },
      });
      fields.extraComponents = extraComponents;
    }

    const reservation = await this.reservations.update(current.code, fields, tx);

    return {
      data: {
        code: reservation.code,
        reservationId: reservation.id,
        status: reservation.status,
        updatedAt: reservation.updatedAt,
      },
    } satisfies Result<unknown>;
  }

  /**
   * C8 업무 완료(reserved → completed), C9 취소환불(reserved → cancelled, 문의 cancelled).
   * 둘 다 되돌릴 수 없다. C9의 환불액은 받은 값 그대로 쓴다(규칙값으로 바꾸지 않는다).
   */
  async changeReservationStatus(
    tx: Transaction,
    reservationId: string,
    input: DandelionReservationStatusDto,
  ) {
    const current = await this.lockReservation(tx, reservationId);
    assertStatus(current.status, input.expectedStatus);

    if (current.status !== 'reserved') {
      throw new DandelionError('INVALID_TRANSITION', { currentStatus: current.status });
    }

    const reservation =
      input.status === 'completed'
        ? await this.reservations.complete(current.code, tx)
        : await this.reservations.cancel(current.code, { refundAmount: input.refundAmount! }, tx);
    const inquiry = await this.inquiryState(tx, current.inquiryId);
    const base = {
      code: reservation.code,
      inquiryId: current.inquiryId,
      inquiryStatus: inquiry.status,
      reservationId: reservation.id,
      status: reservation.status,
      updatedAt: reservation.updatedAt,
    };

    return {
      data:
        input.status === 'completed'
          ? { ...base, completedAt: reservation.completedAt }
          : {
              ...base,
              cancelledAt: reservation.cancelledAt,
              cancelRevenue: reservation.cancelRevenue,
              refundAmount: reservation.refundAmount,
            },
    } satisfies Result<unknown>;
  }

  // ─── 예약 지출 (ADR-0029 결정 7-2) ───
  // 가능한 상태는 edit-policy.ts(지금 예약중·업무 완료, 업무 완료는 임시). 취소환불은 422 INVALID_TRANSITION.
  // 예약중이면 최종 결제 금액을 지출 차이만큼 같이 바꾸고, 업무 완료면 바꾸지 않는다(서비스 totalAfterExpenseChange).
  // 어느 경우든 예약 행 updatedAt이 바뀐다.

  /** C13 지출 한 줄 더하기. 잠금은 예약의 expectedStatus. */
  async addReservationExpense(
    tx: Transaction,
    reservationId: string,
    input: DandelionAddExpenseDto,
  ) {
    const current = await this.lockReservation(tx, reservationId);
    assertStatus(current.status, input.expectedStatus);
    assertExpensesEditable(current.status);

    const result = await this.reservations.addExpense(current.id, expenseFields(input), tx);

    return { data: expenseLineData(result) } satisfies Result<unknown>;
  }

  /** C14 지출 한 줄 고치기(전체 교체). 잠금은 그 지출 줄의 expectedUpdatedAt. */
  async updateReservationExpense(
    tx: Transaction,
    reservationId: string,
    expenseId: string,
    input: DandelionUpdateExpenseDto,
  ) {
    const current = await this.lockReservation(tx, reservationId);
    const expense = await this.lockExpense(tx, current.id, expenseId);
    assertUpdatedAt(expense.updatedAt, input.expectedUpdatedAt);
    assertExpensesEditable(current.status);

    const result = await this.reservations.updateExpense(
      current.id,
      expenseId,
      expenseFields(input),
      tx,
    );

    return { data: expenseLineData(result) } satisfies Result<unknown>;
  }

  /**
   * C15 지출 한 줄 지우기. 물리 삭제라 되돌릴 수 없다(C13으로 새로 더하면 id가 새로 생긴다).
   * 사람이 확정해야 함: 데이터 삭제(이력 없음, 2026-12-09 사용자 확정).
   */
  async deleteReservationExpense(
    tx: Transaction,
    reservationId: string,
    expenseId: string,
    input: DandelionDeleteExpenseDto,
  ) {
    const current = await this.lockReservation(tx, reservationId);
    const expense = await this.lockExpense(tx, current.id, expenseId);
    assertUpdatedAt(expense.updatedAt, input.expectedUpdatedAt);
    assertExpensesEditable(current.status);

    const result = await this.reservations.removeExpense(current.id, expenseId, tx);

    return {
      data: { ...reservationAmounts(result), deleted: true, expenseId },
    } satisfies Result<unknown>;
  }

  // ─── 돌상 컨셉 ───

  /** C10 컨셉 추가 */
  async createConcept(tx: Transaction, input: ConceptDto) {
    const concept = await this.concepts.create(conceptFields(input), tx);

    return {
      data: { conceptId: concept.id, updatedAt: concept.updatedAt },
      targetId: concept.id,
    } satisfies Result<unknown>;
  }

  /** C11 컨셉 수정(전체 교체). components가 없거나 null이면 지금 값을 유지한다. 숨김 삭제된 컨셉은 404. */
  async updateConcept(tx: Transaction, conceptId: string, input: DandelionUpdateConceptDto) {
    const current = await this.lockConcept(tx, conceptId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    // components가 빠졌거나 null이면 지금 값을 그대로 둔다(단델리온 액션은 목록 입력을 null로 보낸다).
    const fields = conceptFields(input);

    if (input.components == null) {
      const { components } = await tx.choidolsangConcept.findUniqueOrThrow({
        select: { components: true },
        where: { id: conceptId },
      });
      fields.components = components;
    }

    const concept = await this.concepts.update(conceptId, fields, tx);

    return {
      data: { conceptId: concept.id, updatedAt: concept.updatedAt },
    } satisfies Result<unknown>;
  }

  /** C12 컨셉 숨김 삭제(deletedAt). 행은 남고 되살리기 API는 없다. */
  async deleteConcept(tx: Transaction, conceptId: string, input: DandelionDeleteConceptDto) {
    const current = await this.lockConcept(tx, conceptId);
    assertUpdatedAt(current.updatedAt, input.expectedUpdatedAt);

    await this.concepts.remove(conceptId, tx);
    const deleted = await tx.choidolsangConcept.findUniqueOrThrow({
      select: { deletedAt: true },
      where: { id: conceptId },
    });

    return {
      data: { conceptId, deletedAt: deleted.deletedAt?.toISOString() ?? null },
    } satisfies Result<unknown>;
  }
}
