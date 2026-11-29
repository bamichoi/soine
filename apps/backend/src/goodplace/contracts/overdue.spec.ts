import { buildOverdueContractWhere, getContractOverdueSince, isOverdueContract } from './overdue';

const DUE = new Date('2026-11-28T00:00:00.000Z');

describe('isOverdueContract', () => {
  it('is not overdue on the balance due date itself, in Seoul time', () => {
    // 2026-11-28 00:00 ~ 23:59 (한국 시각)
    for (const now of ['2026-11-27T15:00:00.000Z', '2026-11-28T14:59:59.999Z']) {
      expect(isOverdueContract({ balanceDueOn: DUE, status: 'contracting' }, new Date(now))).toBe(
        false,
      );
    }
  });

  it('is overdue from the next day at Seoul midnight', () => {
    // 2026-11-29 00:00 (한국 시각) = 2026-11-28 15:00 UTC: UTC 날짜는 아직 잔금일이다.
    const now = new Date('2026-11-28T15:00:00.000Z');

    expect(isOverdueContract({ balanceDueOn: DUE, status: 'contracting' }, now)).toBe(true);
    expect(getContractOverdueSince(DUE)).toEqual(now);
  });

  it('only counts contracts in progress', () => {
    const now = new Date('2026-12-10T00:00:00.000Z');

    expect(isOverdueContract({ balanceDueOn: DUE, status: 'completed' }, now)).toBe(false);
    expect(isOverdueContract({ balanceDueOn: DUE, status: 'cancelled' }, now)).toBe(false);
  });

  it('builds the same rule as a query: balance due before today in Seoul', () => {
    expect(buildOverdueContractWhere(new Date('2026-11-28T15:00:00.000Z'))).toEqual({
      balanceDueOn: { lt: new Date('2026-11-29T00:00:00.000Z') },
      status: 'contracting',
    });
  });
});
