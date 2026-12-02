// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(VAPID_*)을 그대로 쓴다.
import { loadPushConfig, pickPushSubject } from './push-config';

// 길이만 맞춘 가짜 키
const PUBLIC_KEY = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 1)]).toString('base64url');
const PRIVATE_KEY = Buffer.alloc(32, 2).toString('base64url');

describe('loadPushConfig', () => {
  it('turns push off when no key is set', () => {
    expect(loadPushConfig({})).toEqual({ kind: 'disabled', reason: 'missing' });
  });

  it('turns push off when only one key is set', () => {
    expect(loadPushConfig({ VAPID_PUBLIC_KEY: PUBLIC_KEY })).toEqual({
      kind: 'disabled',
      reason: 'partial',
    });
    expect(loadPushConfig({ VAPID_PRIVATE_KEY: PRIVATE_KEY })).toEqual({
      kind: 'disabled',
      reason: 'partial',
    });
  });

  it('turns push off when a key has the wrong length', () => {
    expect(loadPushConfig({ VAPID_PRIVATE_KEY: PUBLIC_KEY, VAPID_PUBLIC_KEY: PUBLIC_KEY })).toEqual(
      { kind: 'disabled', reason: 'invalid' },
    );
  });

  it('reads both keys and uses the https back office url as the subject', () => {
    expect(
      loadPushConfig({
        BACKOFFICE_URL: 'https://admin.example.test',
        VAPID_PRIVATE_KEY: PRIVATE_KEY,
        VAPID_PUBLIC_KEY: PUBLIC_KEY,
      }),
    ).toEqual({
      config: {
        privateKey: PRIVATE_KEY,
        publicKey: PUBLIC_KEY,
        subject: 'https://admin.example.test',
      },
      kind: 'enabled',
    });
  });
});

describe('pickPushSubject', () => {
  it('prefers VAPID_SUBJECT, then an https back office url, then the production address', () => {
    expect(pickPushSubject({ VAPID_SUBJECT: 'mailto:ops@example.test' })).toBe(
      'mailto:ops@example.test',
    );
    expect(pickPushSubject({ BACKOFFICE_URL: 'http://127.0.0.1:4002,https://admin.x.test' })).toBe(
      'https://admin.x.test',
    );
    expect(pickPushSubject({ BACKOFFICE_URL: 'http://127.0.0.1:4002' })).toBe(
      'https://admin.choidolsang.com',
    );
  });
});
