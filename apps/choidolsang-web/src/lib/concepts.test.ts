import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { normalizeConcepts } from './concepts.ts';

describe('normalizeConcepts', () => {
  test('id·이름이 없는 컨셉은 빼고, 받은 순서와 구성품 순서를 지킨다', () => {
    const result = normalizeConcepts([
      { id: 'b', name: ' 들꽃 ', components: ['떡', ' ', '과일 '] },
      { id: '', name: '이름만', components: [] },
      { id: 'a', name: '', components: [] },
      { id: 'c', name: '백자', components: [] },
    ]);
    assert.deepEqual(result, [
      { id: 'b', name: '들꽃', components: ['떡', '과일'] },
      { id: 'c', name: '백자', components: [] },
    ]);
  });

  test('배열이 아니면 빈 목록', () => {
    assert.deepEqual(normalizeConcepts(null), []);
  });
});
