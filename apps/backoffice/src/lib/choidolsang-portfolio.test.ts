import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  focalFromKey,
  focalFromPoint,
  formatShortDate,
  framesForPosition,
  imageMetaText,
  moveItem,
  PORTFOLIO_MESSAGES,
  prefilterFile,
  rowRatio,
  slotCountText,
  slotRowLabel,
  takeRoom,
  uploadFailure,
  warningTag,
  warningText,
} from './choidolsang-portfolio.ts';
import type { PortfolioFrame } from './choidolsang-portfolio-types.ts';

const MB = 1024 * 1024;

describe('portfolio upload prefilter (명세 5-3)', () => {
  test('passes JPEG, PNG and WebP up to 30MB', () => {
    assert.equal(prefilterFile({ name: 'a.jpg', size: 30 * MB, type: 'image/jpeg' }), null);
    assert.equal(prefilterFile({ name: 'a.png', size: 1, type: 'image/png' }), null);
    assert.equal(prefilterFile({ name: 'a.webp', size: 1, type: 'image/webp' }), null);
  });

  test('stops HEIC, other formats and files over 30MB before sending', () => {
    assert.equal(
      prefilterFile({ name: 'IMG_1188.HEIC', size: 1, type: 'image/heic' }),
      PORTFOLIO_MESSAGES.format,
    );
    assert.equal(
      prefilterFile({ name: 'x.heif', size: 1, type: 'image/jpeg' }),
      PORTFOLIO_MESSAGES.format,
    );
    assert.equal(
      prefilterFile({ name: 'a.gif', size: 1, type: 'image/gif' }),
      PORTFOLIO_MESSAGES.format,
    );
    assert.equal(prefilterFile({ name: 'a', size: 1, type: '' }), PORTFOLIO_MESSAGES.format);
    assert.equal(
      prefilterFile({ name: 'a.jpg', size: 30 * MB + 1, type: 'image/jpeg' }),
      PORTFOLIO_MESSAGES.size,
    );
  });
});

describe('portfolio upload failure messages (명세 5-7)', () => {
  test('maps status and reason', () => {
    assert.deepEqual(uploadFailure({ status: 413 }, 8), {
      message: PORTFOLIO_MESSAGES.size,
      retryable: false,
    });
    assert.deepEqual(uploadFailure({ reason: 'Slot is full', status: 409 }, 8), {
      message: '이 자리는 최대 8장이에요.',
      retryable: false,
    });
    assert.equal(uploadFailure({ status: 503 }, 1).retryable, true);
    assert.equal(
      uploadFailure({ reason: 'Image is too small', status: 400 }, 1).message,
      PORTFOLIO_MESSAGES.tooSmall,
    );
    assert.equal(
      uploadFailure({ reason: 'Image has too many pixels', status: 400 }, 1).message,
      PORTFOLIO_MESSAGES.tooLarge,
    );
    assert.equal(
      uploadFailure({ reason: 'Unsupported image format', status: 400 }, 1).message,
      PORTFOLIO_MESSAGES.format,
    );
    assert.deepEqual(uploadFailure(new TypeError('network'), 1), {
      message: PORTFOLIO_MESSAGES.failed,
      retryable: true,
    });
  });
});

describe('portfolio warnings and labels', () => {
  test('writes tags and sentences', () => {
    assert.equal(warningTag('small'), '권장보다 작음');
    assert.equal(warningTag('portrait'), '세로 사진');
    assert.equal(warningTag('landscape'), '가로 사진');
    assert.equal(
      warningText('small', '1200×1500'),
      '권장 크기(1200×1500)보다 작아서 큰 화면에서 흐려 보일 수 있어요.',
    );
    assert.match(warningText('portrait', null), /^가로 자리에 세로 사진/);
    assert.match(warningText('landscape', null), /^세로 자리에 가로 사진/);
  });

  test('writes counts and row labels', () => {
    assert.equal(slotCountText(2, 3), '2 / 3장');
    assert.equal(slotRowLabel('홈 첫 화면', 2, 3), '홈 첫 화면, 3장 중 2장');
    assert.equal(slotRowLabel('공유 미리보기', 0, 1), '공유 미리보기, 비어 있음');
  });

  test('writes the date in Korea time and the uploader', () => {
    assert.equal(formatShortDate('2026-12-16T15:30:00.000Z'), '12월 17일');
    assert.equal(
      imageMetaText({
        createdAt: '2026-12-17T03:00:00.000Z',
        createdByName: '김초이',
        height: 3024,
        id: 'x',
        src: '',
        srcSet: [],
        thumb: '',
        width: 4032,
      }),
      '4032 × 3024 · 12월 17일 김초이',
    );
  });
});

describe('portfolio frames, order and focal point', () => {
  const frames: PortfolioFrame[] = [
    { appliesTo: 'first', label: '첫 장 3:2', ratio: { h: 2, w: 3 } },
    { appliesTo: 'rest', label: '4:5', ratio: { h: 5, w: 4 } },
  ];

  test('picks the frame of the position', () => {
    assert.deepEqual(
      framesForPosition(frames, 1).map((frame) => frame.label),
      ['첫 장 3:2'],
    );
    assert.deepEqual(
      framesForPosition(frames, 2).map((frame) => frame.label),
      ['4:5'],
    );
    assert.deepEqual(rowRatio(frames, 3, { h: 1, w: 1 }), { h: 5, w: 4 });
    assert.deepEqual(rowRatio([], 3, { h: 1, w: 1 }), { h: 1, w: 1 });
  });

  test('moves an item', () => {
    assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
    assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
    const same = ['a'];
    assert.equal(moveItem(same, 0, 1), same);
  });

  test('moves the focal point with keys and stops at the edges', () => {
    assert.deepEqual(focalFromKey('ArrowRight', false, { x: 50, y: 50 }), { x: 55, y: 50 });
    assert.deepEqual(focalFromKey('ArrowUp', true, { x: 50, y: 50 }), { x: 50, y: 49 });
    assert.deepEqual(focalFromKey('ArrowLeft', false, { x: 2, y: 50 }), { x: 0, y: 50 });
    assert.deepEqual(focalFromKey('ArrowDown', false, { x: 50, y: 98 }), { x: 50, y: 100 });
    assert.deepEqual(focalFromKey('Home', false, { x: 10, y: 90 }), { x: 50, y: 50 });
    assert.equal(focalFromKey('Enter', false, { x: 10, y: 90 }), null);
  });

  test('turns a click into a focal point', () => {
    assert.deepEqual(focalFromPoint(100, 50, 400, 200), { x: 25, y: 25 });
    assert.deepEqual(focalFromPoint(-5, 300, 400, 200), { x: 0, y: 100 });
  });

  test('takes only the remaining room', () => {
    assert.deepEqual(takeRoom([1, 2, 3, 4], 2), { dropped: 2, taken: [1, 2] });
    assert.deepEqual(takeRoom([1], 5), { dropped: 0, taken: [1] });
  });
});
