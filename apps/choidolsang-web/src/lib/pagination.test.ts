import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { paginate, readPageParam } from './pagination.ts';

describe('readPageParam', () => {
  test('1 이상 정수만 받고 나머지는 1', () => {
    assert.equal(readPageParam('3'), 3);
    assert.equal(readPageParam(['2', '5']), 2);
    assert.equal(readPageParam(undefined), 1);
    assert.equal(readPageParam('0'), 1);
    assert.equal(readPageParam('-2'), 1);
    assert.equal(readPageParam('1.5'), 1);
    assert.equal(readPageParam('abc'), 1);
  });
});

describe('paginate', () => {
  const items = Array.from({ length: 25 }, (_, i) => i);

  test('쪽 크기만큼 자른다', () => {
    assert.deepEqual(paginate(items, 2, 10), {
      items: items.slice(10, 20),
      page: 2,
      totalPages: 3,
    });
  });

  test('마지막 쪽을 넘으면 마지막 쪽, 비어 있으면 1쪽', () => {
    assert.equal(paginate(items, 9, 10).page, 3);
    assert.deepEqual(paginate([], 4, 10), { items: [], page: 1, totalPages: 1 });
  });
});
