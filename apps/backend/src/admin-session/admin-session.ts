// 로그인 후 30일 동안 유지한다. 쓰는 중에 연장되지는 않는다(rolling: false).
export const ADMIN_SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;

// 관리자 세션 쿠키는 하나다. 한 번 로그인하면 권한 있는 모든 서비스에서 쓴다 (ADR-0014).
export const ADMIN_SESSION_COOKIE_NAME = 'soine.admin.sid';

export function getAdminSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;

  if (secret) {
    return secret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('ADMIN_SESSION_SECRET is not defined');
  }

  return 'soine-local-admin-session-secret-change-before-production';
}
