import { getSeoulHour, isQuietHours } from './quiet-hours';

/** 한국 시각 HH:mm (2026-12-02) */
function seoul(time: string): Date {
  return new Date(`2026-12-02T${time}:00+09:00`);
}

describe('isQuietHours', () => {
  it.each([
    ['21:59', false],
    ['22:00', true],
    ['00:00', true],
    ['07:59', true],
    ['08:00', false],
    ['12:30', false],
  ])('%s (Seoul) is quiet: %s', (time, quiet) => {
    expect(isQuietHours(seoul(time))).toBe(quiet);
  });

  it('uses Seoul time, not the server time zone', () => {
    expect(getSeoulHour(new Date('2026-12-02T13:00:00.000Z'))).toBe(22);
  });
});
