// biome-ignore-all lint/style/useNamingConvention: 환경변수 이름(VAPID_*)을 그대로 쓴다.
// VAPID 키 읽기 (ADR-0027 9절). 비밀키는 SSM SecureString에서 backend.env로만 들어온다.
// 값은 로그·응답에 쓰지 않는다. 공개키만 GET /admin/push/config로 내보낸다.
// 사람이 확정해야 함: 비밀키 보관·전달 방식.

export type PushConfig = {
  publicKey: string;
  privateKey: string;
  /** VAPID 주체(https URL 또는 mailto) */
  subject: string;
};

/** 설정이 없거나 틀릴 때의 이유(로그용, 값은 넣지 않는다) */
export type PushConfigResult =
  | { kind: 'enabled'; config: PushConfig }
  | { kind: 'disabled'; reason: 'missing' | 'partial' | 'invalid' };

/**
 * 주체를 정할 수 없을 때 쓰는 백오피스 주소. 로컬 BACKOFFICE_URL은 http라 VAPID 주체로 쓸 수 없다
 * (web-push는 https: 또는 mailto:만 받는다). 이메일을 넣지 않기 위해 운영 백오피스 주소를 쓴다.
 */
const FALLBACK_SUBJECT = 'https://admin.choidolsang.com';

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function decodedLength(value: string): number | null {
  return BASE64URL_PATTERN.test(value) ? Buffer.from(value, 'base64url').length : null;
}

function isValidSubject(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'mailto:' || (url.protocol === 'https:' && url.hostname !== '');
  } catch {
    return false;
  }
}

/** VAPID_SUBJECT → BACKOFFICE_URL 중 https 주소 → 운영 백오피스 주소 순으로 고른다. */
export function pickPushSubject(env: NodeJS.ProcessEnv): string {
  const explicit = env.VAPID_SUBJECT?.trim();

  if (explicit && isValidSubject(explicit)) {
    return explicit;
  }

  const backoffice = (env.BACKOFFICE_URL ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .find((origin) => origin.startsWith('https://') && isValidSubject(origin));

  return backoffice ?? FALLBACK_SUBJECT;
}

/**
 * 환경변수에서 VAPID 설정을 읽는다. 둘 다 없으면 푸시만 꺼진다(앱은 그대로 돈다).
 * 하나만 있거나 형식이 틀려도 꺼진다(공개키 base64url 65바이트, 비밀키 32바이트).
 */
export function loadPushConfig(env: NodeJS.ProcessEnv = process.env): PushConfigResult {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? '';

  if (!(publicKey || privateKey)) {
    return { kind: 'disabled', reason: 'missing' };
  }

  if (!(publicKey && privateKey)) {
    return { kind: 'disabled', reason: 'partial' };
  }

  if (decodedLength(publicKey) !== 65 || decodedLength(privateKey) !== 32) {
    return { kind: 'disabled', reason: 'invalid' };
  }

  return { config: { privateKey, publicKey, subject: pickPushSubject(env) }, kind: 'enabled' };
}
