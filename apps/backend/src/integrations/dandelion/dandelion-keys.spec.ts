// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_*)과 HTTP 헤더 이름을 그대로 키로 쓴다.
import {
  DandelionKeyConfigError,
  loadDandelionKeyConfig,
  serviceOfKeyId,
  toHmacEnvName,
} from './dandelion-keys';

// 가짜 비밀(hex 64자). 운영 값이 아니다.
const A = 'a'.repeat(64);
const B = 'b'.repeat(64);

describe('dandelion key config (ADR-0020 3-2, 3-3)', () => {
  it('maps key id prefixes to services', () => {
    expect(serviceOfKeyId('dnd-choidolsang-01')).toBe('choidolsang');
    expect(serviceOfKeyId('dnd-goodplace-01')).toBe('goodplace');
    expect(serviceOfKeyId('dnd-other-01')).toBeNull();
    expect(serviceOfKeyId('dnd-choidolsang-1')).toBeNull();
  });

  it('converts key ids to variable names', () => {
    expect(toHmacEnvName('dnd-choidolsang-01')).toBe('DANDELION_HMAC_DND_CHOIDOLSANG_01');
    expect(toHmacEnvName('dnd-choidolsang-01', true)).toBe(
      'DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS',
    );
  });

  it('is disabled when no key variable is set', () => {
    const config = loadDandelionKeyConfig({ DATABASE_URL: 'x' });

    expect(config.enabled).toBe(false);
    expect(config.keys.size).toBe(0);
  });

  it('reads current and previous secrets as slots 0 and 1', () => {
    const config = loadDandelionKeyConfig({
      DANDELION_HMAC_DND_CHOIDOLSANG_01: A,
      DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS: B,
      DANDELION_HMAC_DND_GOODPLACE_01: B,
    });

    expect(config.enabled).toBe(true);
    expect(config.keys.get('dnd-choidolsang-01')).toEqual({
      disabled: false,
      keyId: 'dnd-choidolsang-01',
      secrets: [A, B],
      service: 'choidolsang',
    });
    expect(config.keys.get('dnd-goodplace-01')?.service).toBe('goodplace');
  });

  it('marks keys listed in DANDELION_DISABLED_KEY_IDS', () => {
    const config = loadDandelionKeyConfig({
      DANDELION_DISABLED_KEY_IDS: ' dnd-goodplace-01 , ',
      DANDELION_HMAC_DND_CHOIDOLSANG_01: A,
      DANDELION_HMAC_DND_GOODPLACE_01: B,
    });

    expect(config.keys.get('dnd-goodplace-01')?.disabled).toBe(true);
    expect(config.keys.get('dnd-choidolsang-01')?.disabled).toBe(false);
  });

  it.each([
    ['an unknown service prefix', { DANDELION_HMAC_DND_OTHER_01: A }],
    ['a malformed key id', { DANDELION_HMAC_DND_CHOIDOLSANG_1: A }],
    ['a lowercase variable name', { DANDELION_HMAC_dnd_choidolsang_01: A }],
    ['a value that is not 64 hex characters', { DANDELION_HMAC_DND_CHOIDOLSANG_01: 'abc' }],
    ['an uppercase hex value', { DANDELION_HMAC_DND_CHOIDOLSANG_01: A.toUpperCase() }],
    ['an empty value', { DANDELION_HMAC_DND_CHOIDOLSANG_01: '' }],
    ['only a previous value', { DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS: A }],
    [
      'the same current and previous value',
      { DANDELION_HMAC_DND_CHOIDOLSANG_01: A, DANDELION_HMAC_DND_CHOIDOLSANG_01_PREVIOUS: A },
    ],
    [
      'an invalid disabled key id',
      { DANDELION_DISABLED_KEY_IDS: 'choidolsang', DANDELION_HMAC_DND_CHOIDOLSANG_01: A },
    ],
  ])('refuses to start with %s', (_label, env) => {
    expect(() => loadDandelionKeyConfig(env)).toThrow(DandelionKeyConfigError);
  });

  it('never puts a secret value in the error message', () => {
    const secretLike = 'c'.repeat(63);

    expect(() => loadDandelionKeyConfig({ DANDELION_HMAC_DND_CHOIDOLSANG_01: secretLike })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(secretLike) }),
    );
  });
});
