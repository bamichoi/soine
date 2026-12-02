import {
  isAllowedPushEndpoint,
  isValidAuthSecret,
  isValidP256dh,
  PUSH_ENDPOINT_HOSTS,
  trimUserAgent,
} from './push-subscription-rules';

// 시험용 가짜 키(무작위 값이 아니라 길이만 맞춘 값)
const FAKE_P256DH = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 7)]).toString('base64url');
const FAKE_AUTH = Buffer.alloc(16, 3).toString('base64url');

describe('isAllowedPushEndpoint', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/QAbc',
    'https://wns2-bl2p.notify.windows.com/w/?token=abc',
  ])('allows a browser push service: %s', (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ['http', 'http://fcm.googleapis.com/fcm/send/abc'],
    ['another host', 'https://example.com/push'],
    ['a look-alike host', 'https://fcm.googleapis.com.evil.test/send'],
    ['a bare suffix host', 'https://notify.windows.com/w'],
    ['a port', 'https://fcm.googleapis.com:8443/fcm/send/abc'],
    ['user info', 'https://user@fcm.googleapis.com/fcm/send/abc'],
    ['an internal address', 'https://127.0.0.1/push'],
    ['not a url', 'fcm.googleapis.com/fcm/send/abc'],
    ['too long', `https://fcm.googleapis.com/${'a'.repeat(2048)}`],
  ])('rejects %s', (_label, endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });

  it('keeps the host list in one place', () => {
    expect(PUSH_ENDPOINT_HOSTS).toEqual([
      'fcm.googleapis.com',
      'updates.push.services.mozilla.com',
      'web.push.apple.com',
      '.notify.windows.com',
    ]);
  });
});

describe('subscription keys', () => {
  it('accepts a 65-byte uncompressed p256dh key and a 16-byte auth secret', () => {
    expect(isValidP256dh(FAKE_P256DH)).toBe(true);
    expect(isValidAuthSecret(FAKE_AUTH)).toBe(true);
  });

  it('rejects keys with the wrong length or shape', () => {
    expect(isValidP256dh(Buffer.alloc(65, 5).toString('base64url'))).toBe(false);
    expect(isValidP256dh(Buffer.alloc(33, 4).toString('base64url'))).toBe(false);
    expect(isValidP256dh('not base64!')).toBe(false);
    expect(isValidAuthSecret(Buffer.alloc(15, 3).toString('base64url'))).toBe(false);
    expect(isValidAuthSecret(42)).toBe(false);
  });

  it('keeps at most 300 characters of the user agent', () => {
    expect(trimUserAgent('a'.repeat(400))).toHaveLength(300);
    expect(trimUserAgent(undefined)).toBeNull();
  });
});
