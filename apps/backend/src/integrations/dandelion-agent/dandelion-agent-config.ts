// 단델리온 외부 API 설정 (ADR-0021 결정 3). // 사람이 확정해야 함: 키 보관·교체·검증 규칙.
//
// deploy.sh가 SSM에서 읽어 backend.env에 쓴다.
//   /soine/prod/dandelion/external-key/<service>(-previous)  → DANDELION_AGENT_KEY_<SERVICE>(_PREVIOUS)
//   /soine/prod/dandelion/external-api/BASE_URL              → DANDELION_AGENT_BASE_URL
// 백엔드는 시작할 때 같은 규칙으로 다시 검사한다. 틀리면 시작하지 않는다(배포 헬스 체크에서 멈춘다).
// 키가 없는 서비스는 에이전트·후속 평가 API만 503 agent_unavailable이고 앱은 정상 시작한다.
// 오류 메시지에는 변수 이름만 넣고 값은 넣지 않는다.
import { ADMIN_SERVICES, type AdminService } from '../../admin-session/admin-service';
import {
  agentKeyEnvName,
  DANDELION_AGENT_BASE_URL_ENV,
  DANDELION_AGENT_HTTPS_URL_PATTERN,
  DANDELION_AGENT_KEY_ENV_PREFIX,
  DANDELION_AGENT_KEY_PATTERN,
  DANDELION_AGENT_LOCAL_URL_PATTERN,
} from './dandelion-agent-constants';

export type DandelionAgentConfig = {
  /** 단델리온 외부 API 주소(예: https://…/external/v1). 키가 하나도 없으면 null일 수 있다. */
  baseUrl: string | null;
  /** 서비스별 키. 슬롯 0 = 현재 키, 슬롯 1 = 이전 키(교체 중에만). 키가 없으면 그 서비스는 없음. */
  keys: Partial<Record<AdminService, string[]>>;
};

export class DandelionAgentConfigError extends Error {
  constructor(message: string) {
    super(`Invalid Dandelion agent config: ${message}`);
    this.name = 'DandelionAgentConfigError';
  }
}

/** 빈 문자열은 없는 것으로 본다(.env에서 값을 비워 둔 경우). */
function read(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

const KNOWN_KEY_ENV_NAMES = new Set(
  ADMIN_SERVICES.flatMap((service) => [agentKeyEnvName(service), agentKeyEnvName(service, true)]),
);

function readKey(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = read(env, name);

  if (value !== undefined && !DANDELION_AGENT_KEY_PATTERN.test(value)) {
    throw new DandelionAgentConfigError(`${name} must look like dek_<12 chars>_<43 chars>`);
  }

  return value;
}

function readBaseUrl(env: NodeJS.ProcessEnv): string | null {
  const value = read(env, DANDELION_AGENT_BASE_URL_ENV);

  if (value === undefined) {
    return null;
  }

  const isProduction = env.NODE_ENV === 'production';
  const valid =
    DANDELION_AGENT_HTTPS_URL_PATTERN.test(value) ||
    (!isProduction && DANDELION_AGENT_LOCAL_URL_PATTERN.test(value));

  if (!valid) {
    throw new DandelionAgentConfigError(
      isProduction
        ? `${DANDELION_AGENT_BASE_URL_ENV} must be an https:// URL`
        : `${DANDELION_AGENT_BASE_URL_ENV} must be an https:// URL (or http://127.0.0.1, http://localhost)`,
    );
  }

  if (value.endsWith('/')) {
    throw new DandelionAgentConfigError(`${DANDELION_AGENT_BASE_URL_ENV} must not end with /`);
  }

  return value;
}

/** 모르는 DANDELION_AGENT_KEY_* 이름은 오타일 가능성이 크다. 조용히 넘기지 않는다. */
function assertKnownKeyNames(env: NodeJS.ProcessEnv): void {
  for (const name of Object.keys(env)) {
    if (name.startsWith(DANDELION_AGENT_KEY_ENV_PREFIX) && !KNOWN_KEY_ENV_NAMES.has(name)) {
      throw new DandelionAgentConfigError(`${name} is not a known key variable`);
    }
  }
}

/** 서비스 하나의 [현재 키, 이전 키?]. 키가 없으면 undefined. */
function readServiceKeys(env: NodeJS.ProcessEnv, service: AdminService): string[] | undefined {
  const current = readKey(env, agentKeyEnvName(service));
  const previous = readKey(env, agentKeyEnvName(service, true));

  if (previous !== undefined && current === undefined) {
    throw new DandelionAgentConfigError(
      `${agentKeyEnvName(service, true)} is set without ${agentKeyEnvName(service)}`,
    );
  }

  if (previous !== undefined && previous === current) {
    throw new DandelionAgentConfigError(
      `${agentKeyEnvName(service, true)} must differ from ${agentKeyEnvName(service)}`,
    );
  }

  if (current === undefined) {
    return undefined;
  }

  return previous === undefined ? [current] : [current, previous];
}

/** 환경변수에서 설정을 읽는다. 틀리면 DandelionAgentConfigError를 던진다. */
export function loadDandelionAgentConfig(
  env: NodeJS.ProcessEnv = process.env,
): DandelionAgentConfig {
  assertKnownKeyNames(env);
  const keys: DandelionAgentConfig['keys'] = {};

  for (const service of ADMIN_SERVICES) {
    const serviceKeys = readServiceKeys(env, service);

    if (serviceKeys) {
      keys[service] = serviceKeys;
    }
  }

  const baseUrl = readBaseUrl(env);

  if (Object.keys(keys).length > 0 && baseUrl === null) {
    throw new DandelionAgentConfigError(
      `${DANDELION_AGENT_BASE_URL_ENV} is required when a key is set`,
    );
  }

  return { baseUrl, keys };
}

/** 그 서비스의 에이전트를 쓸 수 있는지(키와 주소가 모두 있음) */
export function isAgentAvailable(config: DandelionAgentConfig, service: AdminService): boolean {
  return config.baseUrl !== null && (config.keys[service]?.length ?? 0) > 0;
}
