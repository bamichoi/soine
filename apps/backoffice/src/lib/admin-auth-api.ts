// 백오피스 관리자 인증 API 클라이언트.
// 요청은 next.config.ts의 rewrite로 백엔드 `/admin/*`에 전달된다.
// 관리자 계정·세션은 하나이고, 계정마다 쓸 수 있는 서비스가 있다.
// 계약: docs/adr/ADR-0014-관리자-계정-통합과-서비스별-권한.md

/** 이 순서가 "권한 있는 첫 서비스"의 기준이다(백엔드 ADMIN_SERVICES와 같다). */
export const ADMIN_SERVICES = ['choidolsang', 'goodplace'] as const;

export type AdminService = (typeof ADMIN_SERVICES)[number];

export const ADMIN_SERVICE_LABELS: Record<AdminService, string> = {
  choidolsang: '초이돌상',
  goodplace: '굿플레이스',
};

export function isAdminService(value: unknown): value is AdminService {
  return typeof value === 'string' && (ADMIN_SERVICES as readonly string[]).includes(value);
}

export type AdminProfile = {
  id: string;
  email: string;
  name: string;
  /** 쓸 수 있는 서비스. ADMIN_SERVICES 순서. 하나 이상 */
  services: AdminService[];
};

/**
 * 로그인한 관리자를 보낼 서비스. 원하는 서비스 권한이 있으면 그곳, 없으면 권한 있는 첫 서비스.
 * 권한이 하나도 없으면(정상이면 없는 경우) null.
 */
export function pickAdminService(
  services: readonly AdminService[],
  preferred?: AdminService | null,
): AdminService | null {
  if (preferred && services.includes(preferred)) {
    return preferred;
  }

  return ADMIN_SERVICES.find((service) => services.includes(service)) ?? null;
}

export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** 백엔드 오류 본문의 message(있을 때만). 같은 상태 코드의 이유를 나눌 때 쓴다(예: 409 두 가지) */
    readonly reason: string | null = null,
  ) {
    super(message);
    this.name = 'AdminApiError';
  }
}

/** 오류 본문 { message } 를 읽는다. 글이 아니거나 읽지 못하면 null */
async function readErrorReason(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { message?: unknown } | null;
    return typeof body?.message === 'string' ? body.message : null;
  } catch {
    return null;
  }
}

export async function requestAdminApi(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/admin/${path}`, { credentials: 'include', ...init });

  if (!response.ok) {
    throw new AdminApiError(response.status, response.statusText, await readErrorReason(response));
  }

  return response;
}

/** 고른 서비스로 로그인한다. 그 서비스 권한이 없으면 403이고 세션은 만들어지지 않는다. */
export async function loginAdmin(
  service: AdminService,
  email: string,
  password: string,
): Promise<AdminProfile> {
  const response = await requestAdminApi('auth/login', {
    body: JSON.stringify({ email, password, service }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });

  return (await response.json()) as AdminProfile;
}

export async function getCurrentAdmin(): Promise<AdminProfile> {
  const response = await requestAdminApi('auth/me');

  return (await response.json()) as AdminProfile;
}

/** 세션이 하나이므로 모든 서비스에서 함께 로그아웃된다. */
export async function logoutAdmin(): Promise<void> {
  await requestAdminApi('auth/logout', { method: 'POST' });
}
