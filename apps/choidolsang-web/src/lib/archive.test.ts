import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  type ArchivePhoto,
  buildConceptChips,
  filterPhotos,
  formatPhotoCaption,
  layoutWideCells,
  parseConceptParam,
  resolvePhotoConcepts,
  stepIndex,
} from './archive.ts';

const concepts = [
  { id: 'a', name: '백자' },
  { id: 'b', name: '들꽃' },
  { id: 'c', name: '모던 화이트' },
];

function photo(id: string, conceptId: string | null, extra: Partial<ArchivePhoto> = {}) {
  return { id, conceptId, wide: false, takenAt: null, ...extra };
}

describe('parseConceptParam', () => {
  test('값이 있으면 그대로, 없거나 비면 null', () => {
    assert.equal(parseConceptParam('a'), 'a');
    assert.equal(parseConceptParam(' a '), 'a');
    assert.equal(parseConceptParam(''), null);
    assert.equal(parseConceptParam(undefined), null);
    assert.equal(parseConceptParam(['b', 'a']), 'b');
  });
});

describe('resolvePhotoConcepts', () => {
  test('공개 컨셉이 아닌 태그는 지운다', () => {
    const result = resolvePhotoConcepts([photo('1', 'a'), photo('2', 'gone')], concepts);
    assert.equal(result[0].conceptId, 'a');
    assert.equal(result[1].conceptId, null);
  });
});

describe('buildConceptChips', () => {
  test('사진이 있는 컨셉만, 컨셉 순서대로', () => {
    const chips = buildConceptChips(concepts, [photo('1', 'b'), photo('2', 'a'), photo('3', null)]);
    assert.deepEqual(
      chips.map((chip) => chip.id),
      ['a', 'b'],
    );
  });

  test('사진이 없으면 칩도 없다', () => {
    assert.deepEqual(buildConceptChips(concepts, []), []);
  });
});

describe('filterPhotos', () => {
  const photos = [photo('1', 'a'), photo('2', 'b'), photo('3', null), photo('4', 'a')];

  test('null이면 전체', () => {
    assert.equal(filterPhotos(photos, null).length, 4);
  });

  test('컨셉으로 거른다 (태그 없는 사진은 빠진다)', () => {
    assert.deepEqual(
      filterPhotos(photos, 'a').map((p) => p.id),
      ['1', '4'],
    );
  });

  test('없는 컨셉이면 0장', () => {
    assert.equal(filterPhotos(photos, 'zzz').length, 0);
  });
});

describe('formatPhotoCaption', () => {
  const names = new Map(concepts.map((c) => [c.id, c.name]));

  test('컨셉 이름 · 연월', () => {
    assert.equal(
      formatPhotoCaption(photo('1', 'a', { takenAt: '2026-11' }), names),
      '백자 · 2026.11',
    );
  });

  test('하나만 있으면 하나만', () => {
    assert.equal(formatPhotoCaption(photo('1', 'b'), names), '들꽃');
    assert.equal(formatPhotoCaption(photo('1', null, { takenAt: '2026-03' }), names), '2026.03');
  });

  test('둘 다 없으면 null', () => {
    assert.equal(formatPhotoCaption(photo('1', null), names), null);
  });
});

describe('layoutWideCells', () => {
  const w = { wide: true };
  const n = { wide: false };

  test('줄 앞에 오는 넓은 사진은 2칸', () => {
    assert.deepEqual(layoutWideCells([w, n, n, n], 3), [true, false, false, false]);
  });

  test('3열 줄 끝에 홀로 남으면 1칸으로 돌린다', () => {
    // n n w → 세 번째 칸에 1칸만 남는다
    assert.deepEqual(layoutWideCells([n, n, w, n], 3), [false, false, false, false]);
  });

  test('2열에서 둘째 칸에 오면 1칸으로 돌린다', () => {
    assert.deepEqual(layoutWideCells([n, w, w], 2), [false, false, true]);
  });

  test('1열이면 넓게 두지 않는다', () => {
    assert.deepEqual(layoutWideCells([w], 1), [false]);
  });
});

describe('stepIndex', () => {
  test('앞뒤로 돌아간다', () => {
    assert.equal(stepIndex(0, -1, 5), 4);
    assert.equal(stepIndex(4, 1, 5), 0);
    assert.equal(stepIndex(2, 1, 5), 3);
    assert.equal(stepIndex(0, 1, 0), 0);
  });
});
