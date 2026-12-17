import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createArchiveReader, normalizeArchiveRecords } from './archive-records.ts';
import { createSlotReader, type ImageSlotSource } from './image-slots.ts';

describe('normalizeArchiveRecords', () => {
  test('id 모양이 틀리거나 제목이 없거나 같은 id면 뺀다', () => {
    const records = normalizeArchiveRecords([
      { id: 'a-1', title: ' 2026.11 Baekja ', conceptId: ' baekja ', desc: '  ' },
      { id: 'A 2', title: '대문자·빈칸 id' },
      { id: 'b', title: '' },
      { id: 'a-1', title: '중복' },
    ]);
    assert.deepEqual(records, [
      { id: 'a-1', title: '2026.11 Baekja', conceptId: 'baekja', desc: null },
    ]);
  });

  test('order 순(같으면 받은 순)으로 세운다', () => {
    const records = normalizeArchiveRecords([
      { id: 'c', title: 'c' },
      { id: 'b', title: 'b', order: 2 },
      { id: 'a', title: 'a', order: 1 },
    ]);
    assert.deepEqual(
      records.map((record) => record.id),
      ['a', 'b', 'c'],
    );
  });

  test('배열이 아니면 빈 목록', () => {
    assert.deepEqual(normalizeArchiveRecords(null), []);
  });
});

describe('createArchiveReader', () => {
  const slotSource: ImageSlotSource = {
    findSlot: (key) =>
      key === 'archive-a-cover' ? Promise.resolve({ src: '/a-cover.jpg' }) : Promise.resolve(null),
    findSlotGroup: (key) =>
      key === 'archive-b-photos'
        ? Promise.resolve([
            { id: '2', src: '/b2.jpg', order: 2 },
            { id: '1', src: '/b1.jpg', order: 1 },
          ])
        : Promise.resolve([]),
  };
  const reader = createArchiveReader(
    {
      listRecords: () =>
        Promise.resolve([
          { id: 'a', title: 'A' },
          { id: 'b', title: 'B' },
          { id: 'c', title: 'C' },
        ]),
    },
    createSlotReader(slotSource),
  );

  test('표지가 없으면 사진 첫 장, 그것도 없으면 빈 표지', async () => {
    const cards = await reader.listRecords();
    assert.deepEqual(
      cards.map((card) => card.cover?.src ?? null),
      ['/a-cover.jpg', '/b1.jpg', null],
    );
    assert.equal(cards[1].cover?.alt, 'B');
  });

  test('기록 한 건과 사진 묶음, 없는 id는 null', async () => {
    const record = await reader.getRecord('b');
    assert.deepEqual(
      record?.photos.map((photo) => photo.src),
      ['/b1.jpg', '/b2.jpg'],
    );
    assert.equal(await reader.getRecord('zzz'), null);
    assert.deepEqual(await reader.listRecordIds(), ['a', 'b', 'c']);
  });

  test('기록 소스가 실패하면 던진다', async () => {
    const failing = createArchiveReader(
      { listRecords: () => Promise.reject(new Error('network')) },
      createSlotReader(slotSource),
    );
    await assert.rejects(failing.listRecords());
  });
});
