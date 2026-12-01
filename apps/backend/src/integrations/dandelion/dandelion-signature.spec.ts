import { createHmac } from 'node:crypto';
import { EMPTY_BODY_SHA256 } from './dandelion-constants';
import {
  buildSigningString,
  computeRequestHash,
  computeSignature,
  formatSignatureHeader,
  isTimestampInRange,
  matchSignature,
  type SignatureInput,
  sha256Hex,
} from './dandelion-signature';

// ADR-0020 3-1 맞춰 보기용 예시(테스트 전용 값). 단델리온 구현도 같은 결과를 내야 한다.
const EXAMPLE_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const EXAMPLE_BODY =
  '{"status":"rejected","expectedStatus":"pending","reason":"일정이 맞지 않습니다."}';
const EXAMPLE: SignatureInput = {
  bodySha256: sha256Hex(Buffer.from(EXAMPLE_BODY, 'utf8')),
  idempotencyKey: '9f1c2d3e-4b5a-4c6d-8e7f-001122334455',
  method: 'POST',
  pathWithQuery:
    '/integrations/dandelion/v1/choidolsang/inquiries/11111111-1111-4111-8111-111111111111/status',
  timestamp: '1796000000',
};
const EXAMPLE_HEADER = 'v1=b0d6fb64c88029f356ba9240196a93bca0ddfe8528cb973bcc111996b4aa8a19';

// 운영 형식(hex 64자)의 가짜 비밀
const SECRET = 'a'.repeat(64);
const OLD_SECRET = 'b'.repeat(64);

describe('dandelion signature (ADR-0020 3-1)', () => {
  it('matches the ADR example body hash and signature', () => {
    expect(EXAMPLE.bodySha256).toBe(
      '6c4c35ffb523eba8c85189600e9511e11c316493c72c3f273953af1e72da218a',
    );
    expect(formatSignatureHeader(EXAMPLE_SECRET, EXAMPLE)).toBe(EXAMPLE_HEADER);
  });

  it('builds the signing string with single newlines and no trailing newline', () => {
    expect(buildSigningString({ ...EXAMPLE, method: 'post' })).toBe(
      [
        'v1',
        '1796000000',
        'POST',
        EXAMPLE.pathWithQuery,
        EXAMPLE.idempotencyKey,
        EXAMPLE.bodySha256,
      ].join('\n'),
    );
  });

  it('hashes an empty body to the well-known SHA-256', () => {
    expect(sha256Hex(Buffer.alloc(0))).toBe(EMPTY_BODY_SHA256);
  });

  it('uses the secret string bytes as the key, not the hex-decoded bytes (D-9)', () => {
    const decodedKey = createHmac('sha256', Buffer.from(SECRET, 'hex'))
      .update(buildSigningString(EXAMPLE))
      .digest('hex');

    expect(computeSignature(SECRET, EXAMPLE)).not.toBe(decodedKey);
    expect(matchSignature([SECRET], `v1=${decodedKey}`, EXAMPLE)).toBeNull();
  });

  it('accepts the current secret as slot 0 and the previous secret as slot 1', () => {
    expect(
      matchSignature([SECRET, OLD_SECRET], formatSignatureHeader(SECRET, EXAMPLE), EXAMPLE),
    ).toBe(0);
    expect(
      matchSignature([SECRET, OLD_SECRET], formatSignatureHeader(OLD_SECRET, EXAMPLE), EXAMPLE),
    ).toBe(1);
  });

  it.each([
    ['timestamp', { timestamp: '1796000001' }],
    ['method', { method: 'PUT' }],
    ['path', { pathWithQuery: `${EXAMPLE.pathWithQuery}x` }],
    ['idempotency key', { idempotencyKey: '9f1c2d3e-4b5a-4c6d-8e7f-001122334456' }],
    ['one body byte', { bodySha256: sha256Hex(EXAMPLE_BODY.replace('rejected', 'rejectee')) }],
  ])('rejects a signature when the %s changes', (_label, change) => {
    const header = formatSignatureHeader(SECRET, EXAMPLE);

    expect(matchSignature([SECRET], header, { ...EXAMPLE, ...change })).toBeNull();
  });

  it('rejects a signature of a different length before comparing', () => {
    expect(matchSignature([SECRET], 'v1=abcd', EXAMPLE)).toBeNull();
  });

  it('never matches an unknown key id (no secrets), even with a dummy computation', () => {
    expect(matchSignature([], formatSignatureHeader(SECRET, EXAMPLE), EXAMPLE)).toBeNull();
  });

  it('fingerprints method, path and body hash for idempotency', () => {
    const hash = computeRequestHash('post', '/a', EMPTY_BODY_SHA256);

    expect(hash).toBe(sha256Hex(`POST\n/a\n${EMPTY_BODY_SHA256}`));
    expect(hash).not.toBe(computeRequestHash('POST', '/b', EMPTY_BODY_SHA256));
  });
});

describe('dandelion timestamp window (ADR-0020 3-7)', () => {
  const now = 1_796_000_000_000;

  it.each([
    [-300, true],
    [300, true],
    [-301, false],
    [301, false],
  ])('offset %i seconds → %s', (offset, expected) => {
    expect(isTimestampInRange(String(1_796_000_000 + offset), now)).toBe(expected);
  });

  it('rejects a timestamp that is not a safe integer', () => {
    expect(isTimestampInRange('99999999999999999999', now)).toBe(false);
    expect(isTimestampInRange('abc', now)).toBe(false);
  });
});
