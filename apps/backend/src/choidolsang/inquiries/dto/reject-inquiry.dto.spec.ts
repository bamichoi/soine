import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { REJECTION_CATEGORIES, RejectInquiryDto } from './reject-inquiry.dto';
import { UpdateInquiryDto } from './update-inquiry.dto';

async function fieldsOf<T extends object>(type: new () => T, input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(type, input), {
    forbidNonWhitelisted: true,
    whitelist: true,
  });
  return errors.map((error) => error.property).sort();
}

describe('RejectInquiryDto', () => {
  it.each(REJECTION_CATEGORIES)('accepts the category %s with a reason', async (category) => {
    expect(
      await fieldsOf(RejectInquiryDto, { reason: '일정 불가', rejectionCategory: category }),
    ).toEqual([]);
  });

  it('requires a category', async () => {
    expect(await fieldsOf(RejectInquiryDto, { reason: '일정 불가' })).toEqual([
      'rejectionCategory',
    ]);
  });

  it('refuses an unknown category', async () => {
    expect(
      await fieldsOf(RejectInquiryDto, { reason: '일정 불가', rejectionCategory: 'busy' }),
    ).toEqual(['rejectionCategory']);
    expect(
      await fieldsOf(RejectInquiryDto, { reason: '일정 불가', rejectionCategory: null }),
    ).toEqual(['rejectionCategory']);
  });

  it('still requires a reason', async () => {
    expect(
      await fieldsOf(RejectInquiryDto, { reason: '  ', rejectionCategory: 'schedule_conflict' }),
    ).toEqual(['reason']);
  });
});

describe('UpdateInquiryDto rejection category', () => {
  const base = { kakaoNickname: '하늘맘' };

  it('does not need a category when the rejection reason is not sent', async () => {
    expect(await fieldsOf(UpdateInquiryDto, base)).toEqual([]);
  });

  it('requires a category with the rejection reason', async () => {
    expect(await fieldsOf(UpdateInquiryDto, { ...base, rejectionReason: '새 사유' })).toEqual([
      'rejectionCategory',
    ]);
    expect(
      await fieldsOf(UpdateInquiryDto, {
        ...base,
        rejectionCategory: 'price',
        rejectionReason: '새 사유',
      }),
    ).toEqual([]);
  });

  it('refuses an unknown or empty category', async () => {
    expect(
      await fieldsOf(UpdateInquiryDto, {
        ...base,
        rejectionCategory: 'busy',
        rejectionReason: '새 사유',
      }),
    ).toEqual(['rejectionCategory']);
    expect(await fieldsOf(UpdateInquiryDto, { ...base, rejectionCategory: null })).toEqual([
      'rejectionCategory',
    ]);
  });
});
