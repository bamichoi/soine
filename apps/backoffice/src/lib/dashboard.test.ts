import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  barHeight,
  buildInflowShares,
  buildMonthBars,
  currentMonthOf,
  rateAxisMax,
  toDuplicateMonths,
  toRate,
} from './dashboard.ts';

describe('toRate', () => {
  test('반올림한 정수 %', () => {
    assert.equal(toRate(12, 40), 30);
    assert.equal(toRate(1, 3), 33);
    assert.equal(toRate(2, 3), 67);
    assert.equal(toRate(1, 8), 13);
    assert.equal(toRate(0, 5), 0);
    assert.equal(toRate(5, 5), 100);
  });

  test('분모가 0이면 null', () => {
    assert.equal(toRate(0, 0), null);
  });
});

describe('buildMonthBars', () => {
  const months = [
    { converted: 3, month: 1, total: 10 },
    { converted: 0, month: 2, total: 0 },
    { converted: 0, month: 3, total: 4 },
    { converted: 2, month: 4, total: 5 },
  ];

  test('1~12월 열두 칸, 상태와 비율', () => {
    const bars = buildMonthBars(months, 4);

    assert.equal(bars.length, 12);
    assert.deepEqual(
      bars.map((bar) => [bar.month, bar.state, bar.rate]),
      [
        [1, 'past', 30],
        [2, 'empty', null],
        [3, 'past', 0],
        [4, 'current', 40],
        [5, 'future', null],
        [6, 'future', null],
        [7, 'future', null],
        [8, 'future', null],
        [9, 'future', null],
        [10, 'future', null],
        [11, 'future', null],
        [12, 'future', null],
      ],
    );
    assert.equal(bars[3].isCurrent, true);
  });

  test('이번 달 분모가 0이면 empty지만 이번 달로 표시된다', () => {
    const bars = buildMonthBars([{ converted: 0, month: 1, total: 0 }], 1);

    assert.equal(bars[0].state, 'empty');
    assert.equal(bars[0].isCurrent, true);
  });

  test('응답에 빠진 지난 달은 0건(empty)', () => {
    const bars = buildMonthBars([{ converted: 1, month: 3, total: 1 }], 3);

    assert.deepEqual(
      bars.slice(0, 3).map((bar) => bar.state),
      ['empty', 'empty', 'current'],
    );
  });
});

describe('currentMonthOf', () => {
  test('이번 달 항목, 없으면 0건', () => {
    assert.deepEqual(currentMonthOf([{ converted: 1, month: 2, total: 3 }], 2), {
      converted: 1,
      month: 2,
      total: 3,
    });
    assert.deepEqual(currentMonthOf([], 5), { converted: 0, month: 5, total: 0 });
  });
});

describe('toDuplicateMonths', () => {
  test('분모는 전환, 분자는 일정 중복 거절', () => {
    assert.deepEqual(
      toDuplicateMonths([{ converted: 9, month: 12, duplicateRejected: 4, total: 30 }]),
      [{ converted: 4, month: 12, total: 9 }],
    );
  });

  test('중복 예약률: 반올림 정수 %, 100%를 넘을 수 있고 전환 0이면 -', () => {
    const bars = buildMonthBars(
      toDuplicateMonths([
        { converted: 9, month: 1, duplicateRejected: 4, total: 30 },
        { converted: 3, month: 2, duplicateRejected: 4, total: 10 },
        { converted: 0, month: 3, duplicateRejected: 2, total: 5 },
        { converted: 5, month: 4, duplicateRejected: 0, total: 6 },
      ]),
      4,
    );

    assert.deepEqual(
      bars.slice(0, 4).map((bar) => [bar.state, bar.rate]),
      [
        ['past', 44],
        ['past', 133],
        ['empty', null],
        ['current', 0],
      ],
    );
  });
});

describe('rateAxisMax', () => {
  test('100% 이하면 100', () => {
    assert.equal(rateAxisMax([{ rate: 44 }, { rate: null }, { rate: 100 }]), 100);
    assert.equal(rateAxisMax([]), 100);
    assert.equal(rateAxisMax([{ rate: null }]), 100);
  });

  test('100%를 넘으면 최댓값을 50 단위로 올린다', () => {
    assert.equal(rateAxisMax([{ rate: 133 }, { rate: 20 }]), 150);
    assert.equal(rateAxisMax([{ rate: 150 }]), 150);
    assert.equal(rateAxisMax([{ rate: 151 }]), 200);
    assert.equal(rateAxisMax([{ rate: 400 }]), 400);
  });
});

describe('barHeight', () => {
  test('축 위끝에 견준 높이', () => {
    assert.equal(barHeight(50, 100), 50);
    assert.equal(barHeight(150, 200), 75);
    assert.equal(barHeight(null, 100), 0);
  });
});

describe('buildInflowShares', () => {
  test('경로 순서 고정, 반올림 정수 %', () => {
    const { total, items } = buildInflowShares({
      instagram: 36,
      naverLand: 62,
      other: 22,
      unknown: 0,
    });

    assert.equal(total, 120);
    assert.deepEqual(
      items.map((item) => [item.label, item.share, item.count]),
      [
        ['네이버부동산', 52, 62],
        ['인스타그램', 30, 36],
        ['기타', 18, 22],
      ],
    );
  });

  test('반올림 때문에 합이 100이 아닐 수 있다', () => {
    const { items } = buildInflowShares({ instagram: 1, naverLand: 1, other: 1, unknown: 0 });

    assert.equal(
      items.reduce((sum, item) => sum + item.share, 0),
      99,
    );
  });

  test('미입력은 비율에서 빼고 따로 센다 (ADR-0026 D-6)', () => {
    const { total, unknown, items } = buildInflowShares({
      instagram: 10,
      naverLand: 20,
      other: 5,
      unknown: 5,
    });

    assert.equal(total, 35);
    assert.equal(unknown, 5);
    assert.deepEqual(
      items.map((item) => item.share),
      [57, 29, 14],
    );
    // 모두 미입력이면 비율은 0, 미입력 건수만 있다.
    const empty = buildInflowShares({ instagram: 0, naverLand: 0, other: 0, unknown: 3 });
    assert.equal(empty.total, 0);
    assert.equal(empty.unknown, 3);
  });

  test('미팅이 없으면 모두 0', () => {
    const { total, items } = buildInflowShares({
      instagram: 0,
      naverLand: 0,
      other: 0,
      unknown: 0,
    });

    assert.equal(total, 0);
    assert.deepEqual(
      items.map((item) => [item.share, item.width]),
      [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    );
  });
});
