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
        kakaoNickname: '하늘맘',
        rejectionCategory: 'price',
        rejectionReason: 'x',
        status: 'rejected',
      }),
    ).toEqual(['rejectionCategory', 'rejectionReason', 'status']);
  });
});

describe('DandelionCreateInquiryDto (C1) nickname and content', () => {
  // ADR-0028: 닉네임·문의 내용은 선택이다.
  it('accepts an inquiry without a nickname or content', async () => {
    expect(await fieldsOf(DandelionCreateInquiryDto, { inquiredOn: '2026-11-30' })).toEqual([]);
    expect(
      await fieldsOf(DandelionCreateInquiryDto, {
        content: null,
        inquiredOn: '2026-11-30',
        kakaoNickname: null,
      }),
    ).toEqual([]);
  });

  it('still limits the nickname to 50 characters', async () => {
    expect(
      await fieldsOf(DandelionCreateInquiryDto, {
        inquiredOn: '2026-11-30',
        kakaoNickname: '가'.repeat(51),
      }),
    ).toEqual(['kakaoNickname']);
  });
});

describe('DandelionUpdateInquiryDto (C2)', () => {
  const complete = {
    desiredConceptId: null,
    desiredReservationAt: null,
    expectedUpdatedAt: UPDATED_AT,
    kakaoNickname: '하늘맘',
    location: null,
  };

  it('accepts null values when all keys are sent', async () => {
    expect(await fieldsOf(DandelionUpdateInquiryDto, complete)).toEqual([]);
  });

  it.each([
    'desiredReservationAt',
    'location',
    'desiredConceptId',
    'kakaoNickname',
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

  it('accepts an optional rejection category and refuses an unknown one', async () => {
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, { ...complete, rejectionCategory: 'price' }),
    ).toEqual([]);
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, { ...complete, rejectionCategory: 'busy' }),
    ).toEqual(['rejectionCategory']);
  });

  it('still validates values that are not null', async () => {
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, { ...complete, desiredConceptId: 'not-a-uuid' }),
    ).toEqual(['desiredConceptId']);
  });

  // ADR-0028: 닉네임 키는 필수지만 값은 null·빈 문자열(지움)을 받는다. 거절 사유 글도 null로 지울 수 있다.
  it('accepts a null nickname and a null rejection reason', async () => {
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, {
        ...complete,
        kakaoNickname: null,
        rejectionReason: null,
      }),
    ).toEqual([]);
    const dto = plainToInstance(DandelionUpdateInquiryDto, { ...complete, kakaoNickname: '  ' });

    expect(await validate(dto)).toEqual([]);
    expect(dto.kakaoNickname).toBeNull();
    expect(
      await fieldsOf(DandelionUpdateInquiryDto, { ...complete, kakaoNickname: '가'.repeat(51) }),
    ).toEqual(['kakaoNickname']);
  });
});

describe('DandelionInquiryStatusDto (C3)', () => {
  // ADR-0028: 거절에는 종류만 필수, 사유 글은 선택이다.
  it('requires only a category to reject', async () => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, { expectedStatus: 'pending', status: 'rejected' }),
    ).toEqual(['rejectionCategory']);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        rejectionCategory: 'schedule_conflict',
        status: 'rejected',
      }),
    ).toEqual([]);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        reason: '   ',
        rejectionCategory: 'schedule_conflict',
        status: 'rejected',
      }),
    ).toEqual([]);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        reason: '가'.repeat(1001),
        rejectionCategory: 'schedule_conflict',
        status: 'rejected',
      }),
    ).toEqual(['reason']);
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        reason: '일정 불가',
        rejectionCategory: 'schedule_conflict',
        status: 'rejected',
      }),
    ).toEqual([]);
  });

  it('refuses an unknown rejection category', async () => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'pending',
        reason: '일정 불가',
        rejectionCategory: 'busy',
        status: 'rejected',
      }),
    ).toEqual(['rejectionCategory']);
  });

  it('refuses a rejection category to reopen', async () => {
    expect(
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'rejected',
        rejectionCategory: 'price',
        status: 'pending',
      }),
    ).toEqual(['rejectionCategory']);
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
      await fieldsOf(DandelionInquiryStatusDto, {
        expectedStatus: 'rejected',
        reason: null,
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
