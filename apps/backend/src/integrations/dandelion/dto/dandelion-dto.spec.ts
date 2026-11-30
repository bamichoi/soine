import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DandelionDeleteConceptDto } from './dandelion-concept.dto';
import {
  DandelionCreateInquiryDto,
  DandelionInquiryStatusDto,
  DandelionUpdateInquiryDto,
} from './dandelion-inquiry.dto';
import { DandelionReservationStatusDto } from './dandelion-reservation.dto';

async function fieldsOf<T extends object>(type: new () => T, input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(type, input), {
    forbidNonWhitelisted: true,
    whitelist: true,
  });
  return errors.map((error) => error.property).sort();
}

const UPDATED_AT = '2026-11-30T01:02:03.123Z';

describe('DandelionCreateInquiryDto (C1)', () => {
  it('does not accept a status or a rejection reason', async () => {
    expect(
      await fieldsOf(DandelionCreateInquiryDto, {
        content: '문의',
        inquiredOn: '2026-11-30',
        rejectionReason: 'x',
        status: 'rejected',
      }),
    ).toEqual(['rejectionReason', 'status']);
  });
});

describe('DandelionUpdateInquiryDto (C2)', () => {
  const complete = {
    desiredConceptId: null,
    desiredReservationAt: null,
    expectedUpdatedAt: UPDATED_AT,
    location: null,
  };

  it('accepts null values when all three keys are sent', async () => {
    expect(await fieldsOf(DandelionUpdateInquiryDto, complete)).toEqual([]);
  });

  it.each([
    'desiredReservationAt',
    'location',
    'desiredConceptId',
    'expectedUpdatedAt',
  ])('requires the %s key', async (key) => {
    const input: Record<string, unknown> = { ...complete };
    delete input[key];

    expect(await fieldsOf(DandelionUpdateInquiryDto, input)).toEqual([key]);
  });

  it('requires a time zone on expectedUpdatedAt', async () => {
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, {
        ...complete,
        expectedUpdatedAt: '2026-11-30T01:02:03.123',
      }),
    ).toEqual(['expectedUpdatedAt']);
  });

  it('still validates values that are not null', async () => {
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, { ...complete, desiredConceptId: 'not-a-uuid' }),
    ).toEqual(['desiredConceptId']);
  });
});

describe('DandelionInquiryStatusDto (C3)', () => {
  it('requires a reason to reject', async () => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, { expectedStatus: 'pending', status: 'rejected' }),
    ).toEqual(['reason']);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        reason: '   ',
        status: 'rejected',
      }),
    ).toEqual(['reason']);
  });

  it('refuses a reason to reopen (D-8)', async () => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'rejected',
        reason: '다시',
        status: 'pending',
      }),
    ).toEqual(['reason']);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, { expectedStatus: 'rejected', status: 'pending' }),
    ).toEqual([]);
  });

  it.each(['confirmed', 'cancelled', 'done'])('refuses the status %s', async (status) => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, { expectedStatus: 'pending', status }),
    ).toEqual(['status']);
  });
});

describe('DandelionReservationStatusDto (C8, C9)', () => {
  it('requires refundAmount to cancel', async () => {
    expect(
      await fieldsOf(DandelionReservationStatusDto, {
        expectedStatus: 'reserved',
        status: 'cancelled',
      }),
    ).toEqual(['refundAmount']);
    expect(
      await fieldsOf(DandelionReservationStatusDto, {
        expectedStatus: 'reserved',
        refundAmount: 0,
        status: 'cancelled',
      }),
    ).toEqual([]);
  });

  it('refuses refundAmount to complete, negative amounts and a reason', async () => {
    expect(
      await fieldsOf(DandelionReservationStatusDto, {
        expectedStatus: 'reserved',
        refundAmount: 0,
        status: 'completed',
      }),
    ).toEqual(['refundAmount']);
    expect(
      await fieldsOf(DandelionReservationStatusDto, {
        expectedStatus: 'reserved',
        refundAmount: -1,
        status: 'cancelled',
      }),
    ).toEqual(['refundAmount']);
    expect(
      await fieldsOf(DandelionReservationStatusDto, {
        expectedStatus: 'reserved',
        reason: '취소',
        refundAmount: 0,
        status: 'cancelled',
      }),
    ).toEqual(['reason']);
  });

  it.each(['reserved', 'pending'])('refuses the target status %s', async (status) => {
    expect(
      await fieldsOf(DandelionReservationStatusDto, { expectedStatus: 'reserved', status }),
    ).toEqual(['status']);
  });
});

describe('DandelionDeleteConceptDto (C12)', () => {
  it('requires expectedUpdatedAt', async () => {
    expect(await fieldsOf(DandelionDeleteConceptDto, {})).toEqual(['expectedUpdatedAt']);
  });
});
