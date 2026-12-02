import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInquiryDto } from './create-inquiry.dto';

async function validateInput(input: Record<string, unknown>) {
  const dto = plainToInstance(CreateInquiryDto, input);
  const errors = await validate(dto, { forbidNonWhitelisted: true, whitelist: true });
  return { dto, properties: errors.map((error) => error.property) };
}

describe('CreateInquiryDto', () => {
  it('accepts required fields only and trims empty optional fields to null', async () => {
    const { dto, properties } = await validateInput({
      content: '  가격 문의드립니다.  ',
      desiredConceptId: '   ',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      location: '',
    });

    expect(properties).toEqual([]);
    expect(dto.content).toBe('가격 문의드립니다.');
    expect(dto.location).toBeNull();
    expect(dto.desiredConceptId).toBeNull();
  });

  it('requires the inquiry date, content and KakaoTalk nickname', async () => {
    const { properties } = await validateInput({ content: '   ', kakaoNickname: '  ' });

    expect(properties).toEqual(expect.arrayContaining(['inquiredOn', 'content', 'kakaoNickname']));
  });

  it('trims the KakaoTalk nickname and limits it to 50 characters', async () => {
    const trimmed = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '  하늘맘  ',
    });
    const tooLong = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '가'.repeat(51),
    });

    expect(trimmed.properties).toEqual([]);
    expect(trimmed.dto.kakaoNickname).toBe('하늘맘');
    expect(tooLong.properties).toEqual(['kakaoNickname']);
  });

  it('rejects an invalid date', async () => {
    const { properties } = await validateInput({
      content: '문의',
      inquiredOn: '2026-02-30',
      kakaoNickname: '하늘맘',
    });

    expect(properties).toContain('inquiredOn');
  });

  it('requires a time zone on the desired reservation time', async () => {
    const withoutZone = await validateInput({
      content: '문의',
      desiredReservationAt: '2026-12-05T11:00',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
    });
    const withZone = await validateInput({
      content: '문의',
      desiredReservationAt: '2026-12-05T11:00:00+09:00',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
    });

    expect(withoutZone.properties).toContain('desiredReservationAt');
    expect(withZone.properties).toEqual([]);
  });

  it('does not allow creating a cancelled inquiry', async () => {
    const { properties } = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      status: 'cancelled',
    });

    expect(properties).toContain('status');
  });

  it('rejects an unknown status', async () => {
    const { properties } = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      status: 'done',
    });

    expect(properties).toContain('status');
  });
});

describe('CreateInquiryDto desired concept', () => {
  it('accepts a concept ID only in UUID form', async () => {
    const valid = await validateInput({
      content: '문의',
      desiredConceptId: '11111111-1111-4111-8111-111111111111',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
    });
    const invalid = await validateInput({
      content: '문의',
      desiredConceptId: '한복 클래식',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
    });

    expect(valid.properties).toEqual([]);
    expect(invalid.properties).toContain('desiredConceptId');
  });
});

describe('CreateInquiryDto rejection reason', () => {
  it('requires a reason when created as rejected', async () => {
    const withoutReason = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      rejectionReason: '  ',
      status: 'rejected',
    });
    const withReason = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      rejectionCategory: 'schedule_conflict',
      rejectionReason: '일정 불가',
      status: 'rejected',
    });

    expect(withoutReason.properties).toContain('rejectionReason');
    expect(withReason.properties).toEqual([]);
  });

  it('requires a known rejection category when created as rejected', async () => {
    const base = {
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      rejectionReason: '일정 불가',
      status: 'rejected',
    };
    const missing = await validateInput(base);
    const unknown = await validateInput({ ...base, rejectionCategory: 'busy' });

    expect(missing.properties).toEqual(['rejectionCategory']);
    expect(unknown.properties).toEqual(['rejectionCategory']);
  });

  it('does not require a rejection category when not rejected', async () => {
    const { properties } = await validateInput({
      content: '문의',
      inquiredOn: '2026-11-23',
      kakaoNickname: '하늘맘',
      status: 'pending',
    });

    expect(properties).toEqual([]);
  });
});
