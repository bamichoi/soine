import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findInquiryByCodeOrNickname } from './inquiry-search.ts';

type Item = { code: string; kakaoNickname: string };

function createRequests(details: Map<string, string>, items: Item[], total = items.length) {
  const calls: string[] = [];

  return {
    calls,
    requests: {
      getByCode: (code: string) => {
        calls.push(`code:${code}`);
        return Promise.resolve(details.get(code) ?? null);
      },
      searchByNickname: (nickname: string) => {
        calls.push(`nickname:${nickname}`);
        return Promise.resolve({ items, total });
      },
    },
  };
}

describe('findInquiryByCodeOrNickname', () => {
  test('문의 번호 형식이고 그 번호가 있으면 번호로 찾는다', async () => {
    const { calls, requests } = createRequests(new Map([['7K3FQ9AM', '문의']]), []);

    assert.deepEqual(await findInquiryByCodeOrNickname(' 7k3f-q9am ', requests), {
      inquiry: '문의',
      kind: 'found',
    });
    assert.deepEqual(calls, ['code:7K3FQ9AM']);
  });

  test('번호로 못 찾으면 닉네임으로 찾는다', async () => {
    const { calls, requests } = createRequests(new Map([['AB12CD34', '닉네임 문의']]), [
      { code: 'AB12CD34', kakaoNickname: 'hana' },
    ]);

    assert.deepEqual(await findInquiryByCodeOrNickname('hana', requests), {
      inquiry: '닉네임 문의',
      kind: 'found',
    });
    assert.deepEqual(calls, ['code:HANA', 'nickname:hana', 'code:AB12CD34']);
  });

  test('번호 형식이 아니면 바로 닉네임으로 찾는다', async () => {
    const { calls, requests } = createRequests(new Map(), []);

    assert.deepEqual(await findInquiryByCodeOrNickname('하늘맘', requests), {
      kind: 'not-found',
    });
    assert.deepEqual(calls, ['nickname:하늘맘']);
  });

  test('닉네임이 여러 건 맞으면 고를 목록을 돌려준다', async () => {
    const items = [
      { code: 'AAAA1111', kakaoNickname: '하늘맘' },
      { code: 'BBBB2222', kakaoNickname: '하늘맘2' },
    ];
    const { calls, requests } = createRequests(new Map(), items, 12);

    assert.deepEqual(await findInquiryByCodeOrNickname('하늘', requests), {
      items,
      kind: 'choices',
      total: 12,
    });
    assert.deepEqual(calls, ['nickname:하늘']);
  });

  test('빈 입력은 요청하지 않는다', async () => {
    const { calls, requests } = createRequests(new Map(), []);

    assert.deepEqual(await findInquiryByCodeOrNickname('   ', requests), { kind: 'not-found' });
    assert.deepEqual(calls, []);
  });
});
