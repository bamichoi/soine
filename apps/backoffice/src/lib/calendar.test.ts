import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { formatDayHeadingFrom, formatMonthDay, parseDateKey } from './calendar.ts';

describe('parseDateKey', () => {
  test('실제 있는 YYYY-MM-DD는 그대로', () => {
    assert.equal(parseDateKey('2026-12-05'), '2026-12-05');
    assert.equal(parseDateKey('2028-02-29'), '2028-02-29');
  });

  test('없는 날짜는 null', () => {
    assert.equal(parseDateKey('2026-02-29'), null);
    assert.equal(parseDateKey('2026-02-30'), null);
    assert.equal(parseDateKey('2026-13-01'), null);
    assert.equal(parseDateKey('2026-00-10'), null);
    assert.equal(parseDateKey('2026-12-00'), null);
    assert.equal(parseDateKey('2026-12-32'), null);
  });

  test('형식이 틀리면 null', () => {
    assert.equal(parseDateKey('2026-1-5'), null);
    assert.equal(parseDateKey('2026/12/05'), null);
    assert.equal(parseDateKey('2026-12-05T00:00'), null);
    assert.equal(parseDateKey(' 2026-12-05'), null);
    assert.equal(parseDateKey(''), null);
    assert.equal(parseDateKey(null), null);
    assert.equal(parseDateKey(undefined), null);
  });
});

describe('formatMonthDay', () => {
  test('월·일만', () => {
    assert.equal(formatMonthDay('2026-12-07'), '12월 7일');
  });
});

describe('formatDayHeadingFrom', () => {
  test('같은 해면 해를 붙이지 않는다', () => {
    assert.equal(formatDayHeadingFrom('2026-12-05', '2026-12-02'), '12월 5일 (토)');
  });

  test('다른 해면 해를 붙인다', () => {
    assert.equal(formatDayHeadingFrom('2027-01-03', '2026-12-02'), '2027년 1월 3일 (일)');
  });
});
