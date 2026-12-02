import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { normalizeCodeInput } from './code-input.ts';
import { formatMeetingSequence } from './goodplace-format.ts';
import {
  findMeetingByCodeOrCustomer,
  type MeetingSearchField,
  pickMeetingSearch,
} from './goodplace-meeting-search.ts';
import { readScheduleDate, scheduleDayHref } from './goodplace-schedule-links.ts';

type Item = { code: string; name: string; phone: string };

const HONG: Item = { code: '7K3FQ9AM', name: '홍길동', phone: '01012345678' };
const HONG_2: Item = { code: 'X2Y3Z4W5', name: '홍길순', phone: '01098761234' };

/** 가짜 요청: 번호로 읽기와 목록 검색(이름 부분 일치, 연락처 숫자 부분 일치) */
function createRequests(meetings: Item[], total?: number) {
  const calls: string[] = [];

  return {
    calls,
    requests: {
      getByCode: (code: string) => {
        calls.push(`code:${code}`);
        return Promise.resolve(meetings.find((meeting) => meeting.code === code) ?? null);
      },
      search: (field: MeetingSearchField, q: string) => {
        calls.push(`${field}:${q}`);
        const items = meetings.filter((meeting) =>
          field === 'phone' ? meeting.phone.includes(q) : meeting.name.includes(q),
        );
        return Promise.resolve({ items, total: total ?? items.length });
      },
    },
  };
}

describe('normalizeCodeInput', () => {
  test('공백·하이픈을 지우고 대문자, 헷갈리는 글자를 바꾼다', () => {
    assert.equal(normalizeCodeInput('7k3f q9am'), '7K3FQ9AM');
    assert.equal(normalizeCodeInput('7K3F-Q9AM'), '7K3FQ9AM');
    assert.equal(normalizeCodeInput('o1il'), '0111');
    assert.equal(normalizeCodeInput('홍길동'), null);
    assert.equal(normalizeCodeInput('A'.repeat(17)), null);
  });
});

describe('pickMeetingSearch', () => {
  test('숫자 3자리 이상인 연락처 모양이면 연락처, 아니면 고객 이름', () => {
    assert.deepEqual(pickMeetingSearch('010-1234'), { field: 'phone', q: '0101234' });
    assert.deepEqual(pickMeetingSearch('1234'), { field: 'phone', q: '1234' });
    assert.deepEqual(pickMeetingSearch('12'), { field: 'customer', q: '12' });
    assert.deepEqual(pickMeetingSearch('홍길동'), { field: 'customer', q: '홍길동' });
    // 틀린 케이스 번호는 숫자가 섞여 있어도 이름으로 본다.
    assert.deepEqual(pickMeetingSearch('7K3FQ9AX'), { field: 'customer', q: '7K3FQ9AX' });
  });
});

describe('findMeetingByCodeOrCustomer', () => {
  test('케이스 번호를 정리해 먼저 번호로 찾는다', async () => {
    for (const input of ['7k3f q9am', '7K3F-Q9AM', ' 7K3FQ9AM ']) {
      const { calls, requests } = createRequests([HONG]);
      assert.deepEqual(await findMeetingByCodeOrCustomer(input, requests), {
        kind: 'found',
        meeting: HONG,
      });
      assert.deepEqual(calls, ['code:7K3FQ9AM']);
    }
  });

  test('고객 이름·연락처 일부로 한 건이면 바로 고른다', async () => {
    const byName = createRequests([HONG]);
    assert.deepEqual(await findMeetingByCodeOrCustomer('홍길동', byName.requests), {
      kind: 'found',
      meeting: HONG,
    });
    assert.deepEqual(byName.calls, ['customer:홍길동']);

    // 0101234는 번호 모양이라 번호로 먼저 찾고, 없으면 연락처로 찾는다.
    const byPhone = createRequests([HONG]);
    assert.deepEqual(await findMeetingByCodeOrCustomer('010-1234', byPhone.requests), {
      kind: 'found',
      meeting: HONG,
    });
    assert.deepEqual(byPhone.calls, ['code:0101234', 'phone:0101234']);
  });

  test('여러 건이면 고를 목록을 돌려준다', async () => {
    const { requests } = createRequests([HONG, HONG_2], 14);

    assert.deepEqual(await findMeetingByCodeOrCustomer('홍길', requests), {
      items: [HONG, HONG_2],
      kind: 'choices',
      total: 14,
    });
  });

  test('없거나 빈칸이면 not-found', async () => {
    const { calls, requests } = createRequests([HONG]);

    assert.deepEqual(await findMeetingByCodeOrCustomer('김철수', requests), { kind: 'not-found' });
    assert.deepEqual(await findMeetingByCodeOrCustomer('   ', requests), { kind: 'not-found' });
    assert.deepEqual(calls, ['customer:김철수']);
  });
});

describe('formatMeetingSequence', () => {
  test('첫 미팅, N번째 미팅', () => {
    assert.equal(formatMeetingSequence(1), '첫 미팅');
    assert.equal(formatMeetingSequence(2), '2번째 미팅');
    assert.equal(formatMeetingSequence(12), '12번째 미팅');
  });
});

describe('schedule links', () => {
  test('?date=는 실제 있는 YYYY-MM-DD만 받는다', () => {
    assert.equal(readScheduleDate('2026-12-05'), '2026-12-05');
    assert.equal(readScheduleDate('2026-02-30'), null);
    assert.equal(readScheduleDate('2026-12-5'), null);
    assert.equal(readScheduleDate(null), null);
  });

  test('그날 모달이 열린 일정 주소', () => {
    assert.equal(scheduleDayHref('2026-12-05'), '/goodplace/schedule?day=2026-12-05&month=2026-12');
  });
});
