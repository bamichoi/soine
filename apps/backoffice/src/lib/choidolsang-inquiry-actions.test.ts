import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  getInquiryActions,
  getInquiryDeleteMessage,
  isHiddenInquiry,
} from './choidolsang-inquiry-actions.ts';

const HIDDEN_AT = '2026-12-09T03:00:00.000Z';

describe('문의 상세 버튼 (ADR-0030)', () => {
  test('숨기지 않은 문의는 상태마다 [삭제]를 위험 버튼 자리(주 버튼 앞)에 둔다', () => {
    assert.deepEqual(getInquiryActions({ deletedAt: null, status: 'pending' }), [
      'edit',
      'reject',
      'delete',
      'reserve',
    ]);
    assert.deepEqual(getInquiryActions({ deletedAt: null, status: 'rejected' }), [
      'edit',
      'reopen',
      'delete',
      'reserve',
    ]);
    assert.deepEqual(getInquiryActions({ deletedAt: null, status: 'confirmed' }), [
      'edit',
      'delete',
      'reservationInfo',
    ]);
    assert.deepEqual(getInquiryActions({ deletedAt: null, status: 'cancelled' }), [
      'edit',
      'delete',
      'reservationInfo',
    ]);
  });

  test('숨긴 문의는 읽기 전용: 예약확정·취소는 [예약 정보]만, 대기·거절은 버튼 없음', () => {
    assert.deepEqual(getInquiryActions({ deletedAt: HIDDEN_AT, status: 'confirmed' }), [
      'reservationInfo',
    ]);
    assert.deepEqual(getInquiryActions({ deletedAt: HIDDEN_AT, status: 'cancelled' }), [
      'reservationInfo',
    ]);
    assert.deepEqual(getInquiryActions({ deletedAt: HIDDEN_AT, status: 'pending' }), []);
    assert.deepEqual(getInquiryActions({ deletedAt: HIDDEN_AT, status: 'rejected' }), []);
  });

  test('숨김 여부는 deletedAt에 값이 있는지로 본다', () => {
    assert.equal(isHiddenInquiry({ deletedAt: null }), false);
    assert.equal(isHiddenInquiry({ deletedAt: HIDDEN_AT }), true);
  });
});

describe('문의 삭제 확인 문구', () => {
  test('예약이 없으면 한 줄', () => {
    assert.deepEqual(getInquiryDeleteMessage('7K3FQ9AM', null), [
      '문의 7K3FQ9AM을(를) 삭제할까요? 삭제한 문의는 목록과 검색에서 보이지 않고, 되살릴 수 없습니다.',
    ]);
  });

  test('이어진 예약이 있으면 예약이 남는다는 줄을 더한다', () => {
    assert.deepEqual(getInquiryDeleteMessage('7K3FQ9AM', '7K3FQ9AM'), [
      '문의 7K3FQ9AM을(를) 삭제할까요? 삭제한 문의는 목록과 검색에서 보이지 않고, 되살릴 수 없습니다.',
      '이어진 예약은 그대로 남습니다.',
    ]);
  });
});
