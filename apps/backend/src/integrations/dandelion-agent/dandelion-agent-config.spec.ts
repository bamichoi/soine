// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(DANDELION_AGENT_*)을 그대로 키로 쓴다.
import {
  DandelionAgentConfigError,
  isAgentAvailable,
  loadDandelionAgentConfig,
} from './dandelion-agent-config';

// 가짜 키(형식만 맞춤)
const KEY_A = `dek_aaaaaaaaaaaa_${'A'.repeat(43)}`;
const KEY_B = `dek_bbbbbbbbbbbb_${'B'.repeat(43)}`;
const KEY_C = `dek_cccccccccccc_${'c'.repeat(42)}-`;
const BASE_URL = 'https://agent.example.test/external/v1';

describe('loadDandelionAgentConfig', () => {
  it('reads keys per service with an optional previous key', () => {
    const config = loadDandelionAgentConfig({
      DANDELION_AGENT_BASE_URL: BASE_URL,
      DANDELION_AGENT_KEY_CHOIDOLSANG: KEY_A,
      DANDELION_AGENT_KEY_CHOIDOLSANG_PREVIOUS: KEY_B,
      DANDELION_AGENT_KEY_GOODPLACE: KEY_C,
    });

    expect(config).toEqual({
      baseUrl: BASE_URL,
      keys: { choidolsang: [KEY_A, KEY_B], goodplace: [KEY_C] },
    });
    expect(isAgentAvailable(config, 'choidolsang')).toBe(true);
    expect(isAgentAvailable(config, 'goodplace')).toBe(true);
  });

  it('starts with the agent off when nothing is set', () => {
    const config = loadDandelionAgentConfig({});

    expect(config).toEqual({ baseUrl: null, keys: {} });
    expect(isAgentAvailable(config, 'choidolsang')).toBe(false);
  });

  it('turns off only the service without a key', () => {
    const config = loadDandelionAgentConfig({
      DANDELION_AGENT_BASE_URL: BASE_URL,
      DANDELION_AGENT_KEY_CHOIDOLSANG: KEY_A,
      DANDELION_AGENT_KEY_GOODPLACE: '',
    });

    expect(isAgentAvailable(config, 'choidolsang')).toBe(true);
    expect(isAgentAvailable(config, 'goodplace')).toBe(false);
  });

  it.each([
    [
      'a key with the wrong format',
      { DANDELION_AGENT_BASE_URL: BASE_URL, DANDELION_AGENT_KEY_CHOIDOLSANG: 'not-a-key' },
      /DANDELION_AGENT_KEY_CHOIDOLSANG must look like/,
    ],
    [
      'only a previous key',
      { DANDELION_AGENT_BASE_URL: BASE_URL, DANDELION_AGENT_KEY_GOODPLACE_PREVIOUS: KEY_A },
      /is set without DANDELION_AGENT_KEY_GOODPLACE/,
    ],
    [
      'the same current and previous key',
      {
        DANDELION_AGENT_BASE_URL: BASE_URL,
        DANDELION_AGENT_KEY_CHOIDOLSANG: KEY_A,
        DANDELION_AGENT_KEY_CHOIDOLSANG_PREVIOUS: KEY_A,
      },
      /must differ/,
    ],
    [
      'an unknown key variable',
      { DANDELION_AGENT_BASE_URL: BASE_URL, DANDELION_AGENT_KEY_OTHER: KEY_A },
      /DANDELION_AGENT_KEY_OTHER is not a known key variable/,
    ],
    [
      'a key without a base url',
      { DANDELION_AGENT_KEY_CHOIDOLSANG: KEY_A },
      /DANDELION_AGENT_BASE_URL is required/,
    ],
    [
      'a base url with a trailing slash',
      { DANDELION_AGENT_BASE_URL: `${BASE_URL}/` },
      /must not end with/,
    ],
    [
      'a base url with a query',
      { DANDELION_AGENT_BASE_URL: `${BASE_URL}?x=1` },
      /must be an https:\/\/ URL/,
    ],
    [
      'an http base url on another host',
      { DANDELION_AGENT_BASE_URL: 'http://agent.example.test' },
      /must be an https:\/\/ URL/,
    ],
    [
      'a local http base url in production',
      { DANDELION_AGENT_BASE_URL: 'http://127.0.0.1:4100/external/v1', NODE_ENV: 'production' },
      /must be an https:\/\/ URL$/,
    ],
  ])('refuses %s without printing the value', (_label, env, message) => {
    expect(() => loadDandelionAgentConfig(env)).toThrow(DandelionAgentConfigError);
    expect(() => loadDandelionAgentConfig(env)).toThrow(message);

    try {
      loadDandelionAgentConfig(env);
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(KEY_A);
      expect(String((error as Error).message)).not.toContain('not-a-key');
    }
  });

  it('allows a local http base url outside production', () => {
    const config = loadDandelionAgentConfig({
      DANDELION_AGENT_BASE_URL: 'http://127.0.0.1:4100/external/v1',
      DANDELION_AGENT_KEY_CHOIDOLSANG: KEY_A,
      NODE_ENV: 'development',
    });

    expect(config.baseUrl).toBe('http://127.0.0.1:4100/external/v1');
  });
});
