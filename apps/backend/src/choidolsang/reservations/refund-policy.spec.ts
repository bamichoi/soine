import { getDefaultRefundAmount, getRefundDeadline, toSeoulDateKey } from './refund-policy';

// 12/10 11:00 (한국 시간) 행사, 예약금 5만 원
const EVENT_AT = new Date('2026-12-10T11:00:00+09:00');
const DEPOSIT = 50_000;

describe('refund policy', () => {
  it('uses the Korean date of a time', () => {
    expect(toSeoulDateKey(new Date('2026-12-02T14:59:59.999Z'))).toBe('2026-12-02');
    expect(toSeoulDateKey(new Date('2026-12-02T15:00:00.000Z'))).toBe('2026-12-03');
  });

  it('sets the deadline seven days before the Korean event date', () => {
    expect(getRefundDeadline(EVENT_AT)).toBe('2026-12-03');
    // 한국 시간 새벽 행사는 UTC로 전날이어도 한국 날짜로 센다.
    expect(getRefundDeadline(new Date('2026-12-10T00:30:00+09:00'))).toBe('2026-12-03');
    // 달이 바뀌는 경우
    expect(getRefundDeadline(new Date('2027-01-03T12:00:00+09:00'))).toBe('2026-12-27');
  });

  it('refunds the whole deposit until the end of the deadline day (7 days before)', () => {
    expect(getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-11-20T10:00:00+09:00'))).toBe(
      DEPOSIT,
    );
    expect(getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-12-03T00:00:00+09:00'))).toBe(
      DEPOSIT,
    );
    expect(
      getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-12-03T23:59:59.999+09:00')),
    ).toBe(DEPOSIT);
  });

  it('refunds nothing from Korean midnight of 6 days before', () => {
    expect(getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-12-04T00:00:00+09:00'))).toBe(
      0,
    );
    expect(getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-12-10T09:00:00+09:00'))).toBe(
      0,
    );
    expect(getDefaultRefundAmount(EVENT_AT, DEPOSIT, new Date('2026-12-12T09:00:00+09:00'))).toBe(
      0,
    );
  });
});
