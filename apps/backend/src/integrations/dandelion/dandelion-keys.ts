// 단델리온 연동 키 설정 (ADR-0020 3-2, 3-3). 사람이 확정해야 함: 인증 키 설정·검증.
//
// deploy.sh가 SSM /soine/prod/dandelion/webhook-hmac/<키 id>(와 <키 id>-previous)를 읽어
// backend.env에 DANDELION_HMAC_<키 id 대문자, - → _>(와 _PREVIOUS)로 넣는다.
// 백엔드는 시작할 때 이 값을 읽어 검증한다. 형식이 틀리면 시작하지 않는다(배포 헬스 체크에서 멈춘다).
// 오류 메시지에는 변수 이름만 넣고 값은 넣지 않는다.
import {
  DANDELION_DISABLED_ENV,
  DANDELION_HMAC_ENV_PREFIX,
  DANDELION_KEY_ID_PATTERN,
  DANDELION_PREVIOUS_SUFFIX,
  DANDELION_SECRET_PATTERN,
  type DandelionServiceName,
} from './dandelion-constants';

export type DandelionKey = {
  keyId: string;
  service: DandelionServiceName;
  /** 슬롯 0 = 현재 값, 슬롯 1 = 이전 값(교체 중에만). 값은 비밀 문자열 그대로다. */
  secrets: string[];
  disabled: boolean;
};

export type DandelionKeyConfig = {
  /** 연동 변수가 하나도 없으면 false. 연동 엔드포인트는 모두 503이다. */
  enabled: boolean;
  keys: Map<string, DandelionKey>;
};

export class DandelionKeyConfigError extends Error {
  constructor(message: string) {
    super(`Invalid Dandelion integration config: ${message}`);
    this.name = 'DandelionKeyConfigError';
  }
}

/** 키 id의 서비스. 형식이 틀리면 null. 서비스는 키 id 접두사로만 정한다(코드 상수). */
export function serviceOfKeyId(keyId: string): DandelionServiceName | null {
  const match = DANDELION_KEY_ID_PATTERN.exec(keyId);
  return match ? (match[1] as DandelionServiceName) : null;
}

/** 키 id → 환경변수 이름. dnd-choidolsang-01 → DANDELION_HMAC_DND_CHOIDOLSANG_01 */
export function toHmacEnvName(keyId: string, previous = false): string {
  const base = `${DANDELION_HMAC_ENV_PREFIX}${keyId.toUpperCase().replace(/-/g, '_')}`;
  return previous ? `${base}${DANDELION_PREVIOUS_SUFFIX}` : base;
}

/** 환경변수 이름 → 키 id와 슬롯. 형식이 틀리면 오류. */
function parseHmacEnvName(name: string): { keyId: string; previous: boolean } {
  const rest = name.slice(DANDELION_HMAC_ENV_PREFIX.length);
  const previous = rest.endsWith(DANDELION_PREVIOUS_SUFFIX);
  const idPart = previous ? rest.slice(0, -DANDELION_PREVIOUS_SUFFIX.length) : rest;

  if (!/^[A-Z0-9_]+$/.test(idPart)) {
    throw new DandelionKeyConfigError(`${name} is not a valid key variable name`);
  }

  const keyId = idPart.toLowerCase().replace(/_/g, '-');

  if (!serviceOfKeyId(keyId)) {
    throw new DandelionKeyConfigError(
      `${name} does not name a key id like dnd-choidolsang-01 or dnd-goodplace-01`,
    );
  }

  return { keyId, previous };
}

function parseDisabledKeyIds(value: string | undefined): Set<string> {
  const ids = (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');

  for (const id of ids) {
    if (!serviceOfKeyId(id)) {
      throw new DandelionKeyConfigError(`${DANDELION_DISABLED_ENV} has an invalid key id`);
    }
  }

  return new Set(ids);
}

/** 환경변수에서 연동 키 설정을 읽는다. 틀리면 DandelionKeyConfigError를 던진다. */
/** DANDELION_HMAC_* 변수를 현재 값·이전 값으로 나눈다. */
function readSecrets(env: NodeJS.ProcessEnv) {
  const current = new Map<string, string>();
  const previous = new Map<string, string>();

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith(DANDELION_HMAC_ENV_PREFIX) || value === undefined) {
      continue;
    }

    const parsed = parseHmacEnvName(name);

    if (!DANDELION_SECRET_PATTERN.test(value)) {
      throw new DandelionKeyConfigError(`${name} must be 64 lowercase hex characters`);
    }

    (parsed.previous ? previous : current).set(parsed.keyId, value);
  }

  return { current, previous };
}

export function loadDandelionKeyConfig(env: NodeJS.ProcessEnv = process.env): DandelionKeyConfig {
  const { current, previous } = readSecrets(env);

  for (const [keyId, value] of previous) {
    const now = current.get(keyId);

    if (now === undefined) {
      throw new DandelionKeyConfigError(
        `${toHmacEnvName(keyId, true)} is set without ${toHmacEnvName(keyId)}`,
      );
    }

    if (now === value) {
      throw new DandelionKeyConfigError(
        `${toHmacEnvName(keyId, true)} must differ from ${toHmacEnvName(keyId)}`,
      );
    }
  }

  const disabled = parseDisabledKeyIds(env[DANDELION_DISABLED_ENV]);
  const keys = new Map<string, DandelionKey>();

  for (const [keyId, secret] of current) {
    const old = previous.get(keyId);
    keys.set(keyId, {
      disabled: disabled.has(keyId),
      keyId,
      secrets: old === undefined ? [secret] : [secret, old],
      service: serviceOfKeyId(keyId)!,
    });
  }

  return { enabled: keys.size > 0, keys };
}
