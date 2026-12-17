import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  conceptCoverKey,
  conceptPhotosKey,
  createSlotReader,
  DEFAULT_SLOT_ALT,
  type ImageSlotSource,
  normalizeSlotGroup,
  normalizeSlotImage,
} from './image-slots.ts';

describe('normalizeSlotImage', () => {
  test('원본 주소가 없으면 빈 슬롯(null)', () => {
    assert.equal(normalizeSlotImage(null), null);
    assert.equal(normalizeSlotImage(undefined), null);
    assert.equal(normalizeSlotImage({ src: '' }), null);
    assert.equal(normalizeSlotImage({ src: '   ', alt: '사진' }), null);
  });

  test('초점은 기본 50, 0~100으로 자른다', () => {
    const image = normalizeSlotImage({ src: '/a.jpg', alt: 'a', focalX: 140, focalY: Number.NaN });
    assert.equal(image?.focalX, 100);
    assert.equal(image?.focalY, 50);
    assert.equal(normalizeSlotImage({ src: '/a.jpg', focalX: -3 })?.focalX, 0);
  });

  test('alt가 비면 넘긴 기본 문구, 그것도 없으면 공통 기본 문구', () => {
    assert.equal(normalizeSlotImage({ src: '/a.jpg', alt: ' ' })?.alt, DEFAULT_SLOT_ALT);
    assert.equal(
      normalizeSlotImage({ src: '/a.jpg' }, { defaultAlt: '백자 돌상' })?.alt,
      '백자 돌상',
    );
    assert.equal(normalizeSlotImage({ src: '/a.jpg', alt: '대청 돌상' })?.alt, '대청 돌상');
  });

  test('모바일 사진·크기는 값이 맞을 때만 남긴다', () => {
    const image = normalizeSlotImage({ src: '/a.jpg', srcMobile: '', width: 0, height: 100 });
    assert.equal(image?.srcMobile, undefined);
    assert.equal(image?.width, undefined);
    const full = normalizeSlotImage({ src: '/a.jpg', srcMobile: '/m.jpg', width: 10, height: 20 });
    assert.equal(full?.srcMobile, '/m.jpg');
    assert.deepEqual([full?.width, full?.height], [10, 20]);
  });
});

describe('normalizeSlotGroup', () => {
  test('빈 장을 빼고 order 순(같으면 받은 순)으로 세운다', () => {
    const items = normalizeSlotGroup([
      { id: 'c', src: '/c.jpg', order: 3 },
      { id: 'x', src: '', order: 0 },
      { id: 'a', src: '/a.jpg', order: 1 },
      { id: 'b2', src: '/b2.jpg', order: 2 },
      { id: 'b1', src: '/b1.jpg', order: 2 },
      { id: 'z', src: '/z.jpg' },
    ]);
    assert.deepEqual(
      items.map((item) => item.id),
      ['a', 'b2', 'b1', 'c', 'z'],
    );
  });

  test('묶음 값 기본값과 연월 검사', () => {
    const [item, bad] = normalizeSlotGroup([
      { id: 'a', src: '/a.jpg', order: 1, takenAt: '2026-11', conceptId: ' baekja ' },
      { id: 'b', src: '/b.jpg', order: 2, takenAt: '2026-13', wide: true, conceptId: '' },
    ]);
    assert.equal(item.wide, false);
    assert.equal(item.takenAt, '2026-11');
    assert.equal(item.conceptId, 'baekja');
    assert.equal(bad.takenAt, null);
    assert.equal(bad.wide, true);
    assert.equal(bad.conceptId, null);
  });

  test('배열이 아니면 빈 묶음', () => {
    assert.deepEqual(normalizeSlotGroup(null), []);
  });
});

describe('createSlotReader', () => {
  const source: ImageSlotSource = {
    findSlot: (key) =>
      key === 'about-hero' ? Promise.resolve({ src: '/hero.jpg' }) : Promise.resolve(null),
    findSlotGroup: (key) =>
      key === 'archive'
        ? Promise.resolve([{ id: '1', src: '/1.jpg', order: 1 }])
        : Promise.reject(new Error('network')),
  };
  const reader = createSlotReader(source);

  test('있는 슬롯은 정리해서 돌려준다', async () => {
    const hero = await reader.getSlot('about-hero');
    assert.equal(hero?.src, '/hero.jpg');
    assert.equal(hero?.alt, DEFAULT_SLOT_ALT);
    assert.equal((await reader.getSlotGroup('archive')).length, 1);
  });

  test('없는 슬롯은 null, 소스가 실패한 묶음은 빈 묶음', async () => {
    assert.equal(await reader.getSlot('contact-side'), null);
    assert.deepEqual(await reader.getSlotGroup('home-feature'), []);
  });

  test('컨셉 슬롯 키', () => {
    assert.equal(conceptCoverKey('baekja'), 'concept-baekja-cover');
    assert.equal(conceptPhotosKey('baekja'), 'concept-baekja-photos');
  });
});
