import {
  fileNameOf,
  ogFileName,
  originalKey,
  parsePublicFileName,
  publicKey,
  variantFileName,
} from './media-keys';

const ID = '3f2b8c1e-6d4a-4b7e-9a1c-2d3e4f5a6b7c';
const PREFIX = 'choidolsang/portfolio/';

describe('media keys (ADR-0031 결정 5·6)', () => {
  it('builds original, variant and share keys', () => {
    expect(originalKey(PREFIX, ID, 'jpg')).toBe(`${PREFIX}originals/${ID}.jpg`);
    expect(publicKey(PREFIX, ID, variantFileName(960))).toBe(`${PREFIX}public/${ID}/960.webp`);
    expect(publicKey(PREFIX, ID, ogFileName(0, 100))).toBe(`${PREFIX}public/${ID}/og-0-100.jpg`);
    expect(fileNameOf(`${PREFIX}public/${ID}/og-50-50.jpg`)).toBe('og-50-50.jpg');
  });

  it.each([
    ['480.webp', 'variant'],
    ['2560.webp', 'variant'],
    ['og-50-50.jpg', 'og'],
    ['og-0-100.jpg', 'og'],
  ])('accepts the public file name %s', (file, kind) => {
    expect(parsePublicFileName(file)).toMatchObject({ kind });
  });

  it.each([
    '',
    '500.webp',
    '480.WEBP',
    '480.webp.exe',
    ' 480.webp',
    'og.jpg',
    'og-050-50.jpg',
    'og-101-50.jpg',
    'og-50-50.jpeg',
    '../originals/x.jpg',
    '..%2Foriginals%2Fx.jpg',
    'originals',
    `${ID}.jpg`,
    '480.webp/../../x',
    '480.webp%00',
  ])('rejects the public file name %j', (file) => {
    expect(parsePublicFileName(file)).toBeNull();
    expect(() => publicKey(PREFIX, ID, file)).toThrow();
  });

  it('rejects ids that are not lowercase uuids', () => {
    expect(() => publicKey(PREFIX, '../originals', '480.webp')).toThrow();
    expect(() => publicKey(PREFIX, ID.toUpperCase(), '480.webp')).toThrow();
    expect(() => originalKey(PREFIX, 'x', 'jpg')).toThrow();
  });

  it('rejects focal values outside 0~100', () => {
    expect(() => ogFileName(-1, 50)).toThrow();
    expect(() => ogFileName(50, 101)).toThrow();
    expect(() => ogFileName(50.5, 50)).toThrow();
  });
});
