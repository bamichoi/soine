import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ChoidolsangConceptsService } from '../../choidolsang/concepts/concepts.service';
import { ChoidolsangInquiriesService } from '../../choidolsang/inquiries/inquiries.service';
import { ChoidolsangReservationsService } from '../../choidolsang/reservations/reservations.service';
import { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { DANDELION_ERRORS, DandelionError, toDandelionError } from './dandelion-errors';

/** 서비스가 실제로 던지는 예외를 받아 대응표가 메시지 변경으로 틀어지지 않았는지 본다. */
async function thrownBy(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }

  throw new Error('expected the service to throw');
}

const RESERVATION_INPUT = {
  assignees: ['jo_yura' as const],
  babyGender: 'boy' as const,
  babyName: '도윤',
  conceptId: '11111111-1111-4111-8111-111111111111',
  confirmedOn: '2026-11-24',
  customerName: '김고객',
  customerPhone: '01012345678',
  eventAt: '2026-12-05T11:00:00+09:00',
  eventLocation: '서울',
  guestCount: 10,
  hasSnap: false,
  inquiryCode: '7K3FQ9AM',
  totalAmount: 300000,
};

describe('toDandelionError: service exceptions (ADR-0020 1-6)', () => {
  it('maps a missing concept to 404 concept', async () => {
    const prisma = {
      choidolsangConcept: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    } as unknown as PrismaService;
    const error = toDandelionError(
      await thrownBy(() =>
        new ChoidolsangConceptsService(prisma).update('id', { name: 'x', price: 1 }),
      ),
    );

    expect(error.toBody().error).toEqual({
      code: 'NOT_FOUND',
      details: { resource: 'concept' },
      message: '대상을 찾을 수 없습니다.',
    });
  });

  it('maps a missing inquiry and inquiry record to their resources', async () => {
    const inquiryPrisma = {
      choidolsangInquiry: { findFirst: jest.fn(() => Promise.resolve(null)) },
    } as unknown as PrismaService;
    const missingInquiry = await thrownBy(() =>
      new ChoidolsangInquiriesService(inquiryPrisma).findByCode('7K3FQ9AM'),
    );
    // tx를 넘기면 서비스는 그 트랜잭션으로만 읽고 쓴다.
    const tx = {
      $executeRaw: jest.fn(() => Promise.resolve(1)),
      choidolsangInquiry: {
        findFirst: jest.fn(() => Promise.resolve({ id: 'inquiry-1', records: [] })),
      },
      choidolsangInquiryRecord: { updateMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    };
    const missingRecord = await thrownBy(() =>
      new ChoidolsangInquiriesService({} as PrismaService).updateRecord(
        '7K3FQ9AM',
        'record-1',
        { content: 'x', recordedOn: '2026-11-20' },
        tx as never,
      ),
    );

    expect(toDandelionError(missingInquiry).details).toEqual({ resource: 'inquiry' });
    expect(toDandelionError(missingRecord).details).toEqual({ resource: 'inquiryRecord' });
  });

  it('maps reservation business rule violations to 422 with a rule name', async () => {
    const service = new ChoidolsangReservationsService({} as PrismaService);
    const deposit = await thrownBy(() =>
      service.create({ ...RESERVATION_INPUT, depositAmount: 400000 }),
    );

    expect(toDandelionError(deposit).toBody().error).toEqual({
      code: 'BUSINESS_RULE_VIOLATION',
      details: { rule: 'deposit_exceeds_total' },
      message: '입력값이 업무 규칙에 맞지 않습니다.',
    });
  });

  it('maps the refund range check and an unknown concept to rule names', async () => {
    const tx = {
      choidolsangConcept: { findFirst: jest.fn(() => Promise.resolve(null)) },
      choidolsangReservation: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            depositAmount: 50000,
            eventAt: new Date('2026-12-05T02:00:00.000Z'),
            inquiryId: 'inquiry-1',
            status: 'reserved',
          }),
        ),
      },
    };
    const service = new ChoidolsangReservationsService({} as PrismaService);
    const refund = await thrownBy(() =>
      service.cancel('7K3FQ9AM', { refundAmount: 60000 }, tx as never),
    );
    const concept = await thrownBy(() =>
      service.update('7K3FQ9AM', RESERVATION_INPUT, {
        ...tx,
        choidolsangReservation: {
          findUnique: jest.fn(() => Promise.resolve({ conceptId: 'other', status: 'reserved' })),
        },
      } as never),
    );

    expect(toDandelionError(refund).details).toEqual({ rule: 'refund_out_of_range' });
    expect(toDandelionError(concept).details).toEqual({ rule: 'concept_not_selectable' });
  });

  it('maps the reservation uniqueness conflict to ALREADY_EXISTS, other conflicts to STATE_CHANGED', () => {
    expect(toDandelionError(new ConflictException('Inquiry already has a reservation')).code).toBe(
      'ALREADY_EXISTS',
    );
    expect(toDandelionError(new ConflictException('Inquiry changed while editing')).code).toBe(
      'STATE_CHANGED',
    );
  });

  it('never exposes the service message', () => {
    const error = toDandelionError(new BadRequestException('internal english detail'));

    expect(JSON.stringify(error.toBody())).not.toContain('internal english detail');
    expect(error.details).toEqual({ rule: 'unknown' });
  });

  it('maps unknown 404 messages to resource unknown', () => {
    expect(toDandelionError(new NotFoundException('Something else')).details).toEqual({
      resource: 'unknown',
    });
  });
});

describe('toDandelionError: other errors', () => {
  it('turns a code collision or transaction timeout into 503 so the same key can be retried', () => {
    for (const code of ['P2002', 'P2028']) {
      const error = toDandelionError(
        new Prisma.PrismaClientKnownRequestError('x', { clientVersion: '7', code }),
      );

      expect(error.code).toBe('SERVICE_UNAVAILABLE');
      expect(error.retryAfterSeconds).toBe(1);
    }
  });

  it('turns a refused connection into 503', () => {
    expect(toDandelionError(Object.assign(new Error('x'), { code: 'ECONNREFUSED' })).code).toBe(
      'SERVICE_UNAVAILABLE',
    );
  });

  it('turns anything else into 500 without details', () => {
    const error = toDandelionError(new Error('SELECT * FROM secret'));

    expect(error.toBody()).toEqual({
      error: { code: 'INTERNAL_ERROR', details: {}, message: '일시적인 오류가 발생했습니다.' },
    });
  });

  it('stores only business rule failures (D-13 A)', () => {
    const storable = (Object.keys(DANDELION_ERRORS) as (keyof typeof DANDELION_ERRORS)[]).filter(
      (code) => new DandelionError(code).storable,
    );

    expect(storable.sort()).toEqual([
      'ALREADY_EXISTS',
      'BUSINESS_RULE_VIOLATION',
      'INVALID_TRANSITION',
      'NOT_FOUND',
      'STATE_CHANGED',
    ]);
  });

  it('has a Korean message for every code', () => {
    for (const { message } of Object.values(DANDELION_ERRORS)) {
      expect(message).toMatch(/[가-힣]/);
    }
  });
});
