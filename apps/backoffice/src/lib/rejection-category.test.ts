import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  formatRejection,
  isRejectionCategory,
  REJECTION_CATEGORIES,
  REJECTION_CATEGORY_LABELS,
} from './rejection-category.ts';

describe('거절 사유 종류', () => {
  test('다섯 종류를 화면 순서대로 두고 모두 한국어 라벨이 있다', () => {
    assert.deepEqual(REJECTION_CATEGORIES, [
      'schedule_conflict',
      'price',
      'location',
      'no_response',
      'other',
    ]);
    assert.deepEqual(
      REJECTION_CATEGORIES.map((category) => REJECTION_CATEGORY_LABELS[category]),
      ['일정 중복', '가격', '지역', '연락 끊김', '기타'],
    );
  });

  test('알려진 값만 종류로 받는다', () => {
    assert.equal(isRejectionCategory('price'), true);
    assert.equal(isRejectionCategory('busy'), false);
    assert.equal(isRejectionCategory(null), false);
  });

  test('상세 표시: 종류 · 글', () => {
    assert.equal(
      formatRejection('schedule_conflict', '그날 예약이 차 있어요.'),
      '일정 중복 · 그날 예약이 차 있어요.',
    );
    assert.equal(formatRejection('price', null), '가격');
    assert.equal(formatRejection(null, '  사유  '), '사유');
    assert.equal(formatRejection(null, '   '), null);
  });
});
