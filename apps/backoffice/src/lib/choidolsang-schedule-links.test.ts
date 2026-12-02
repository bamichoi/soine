import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  readScheduleDate,
  readScheduleEntryType,
  readScheduleSaved,
  scheduleDayHref,
  scheduleEntryHref,
  toDesiredReservationAt,
} from './choidolsang-schedule-links.ts';

describe('초이돌상 일정 바로 등록 주소 (ADR-0028)', () => {
  test('세 가지 종류만 읽고 나머지는 null', () => {
    assert.equal(readScheduleEntryType('reservation'), 'reservation');
    assert.equal(readScheduleEntryType('rejected'), 'rejected');
    assert.equal(readScheduleEntryType('pending'), 'pending');
    assert.equal(readScheduleEntryType('confirmed'), null);
    assert.equal(readScheduleEntryType(undefined), null);
  });

  test('저장 확인은 거절·예약하지 않은 고객만', () => {
    assert.equal(readScheduleSaved('rejected'), 'rejected');
    assert.equal(readScheduleSaved('pending'), 'pending');
    assert.equal(readScheduleSaved('reservation'), null);
    assert.equal(readScheduleSaved(null), null);
  });

  test('틀린 날짜는 null', () => {
    assert.equal(readScheduleDate('2026-12-05'), '2026-12-05');
    assert.equal(readScheduleDate('2026-02-30'), null);
    assert.equal(readScheduleDate('20261205'), null);
  });

  test('그날 날짜 창 주소와 등록 폼 주소', () => {
    assert.equal(
      scheduleDayHref('2026-12-05'),
      '/choidolsang/schedule?day=2026-12-05&month=2026-12',
    );
    assert.equal(
      scheduleDayHref('2026-12-05', 'rejected'),
      '/choidolsang/schedule?day=2026-12-05&month=2026-12&saved=rejected',
    );
    assert.equal(
      scheduleEntryHref('pending', '2026-12-05'),
      '/choidolsang/schedule/new?date=2026-12-05&type=pending',
    );
  });
});

describe('희망 예약일시 보낼 값 (ADR-0028 Q-5)', () => {
  test('둘 다 비면 null, 둘 다 있으면 한국 시간', () => {
    assert.equal(toDesiredReservationAt('', '', false), null);
    assert.equal(toDesiredReservationAt('2026-12-05', '11:30', false), '2026-12-05T11:30:00+09:00');
  });

  test('시간만 있으면 언제나 막는다', () => {
    assert.equal(toDesiredReservationAt('', '11:30', true), 'invalid');
  });

  test('날짜만 있으면 일정 등록에서는 그날 0시로, 문의 화면에서는 막는다', () => {
    assert.equal(toDesiredReservationAt('2026-12-05', '', true), '2026-12-05T00:00:00+09:00');
    assert.equal(toDesiredReservationAt('2026-12-05', '', false), 'invalid');
  });
});
