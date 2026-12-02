import { ADMIN_SERVICE_LABELS, type AdminService, requestAdminApi } from '@/lib/admin-auth-api';
import { type ListQuery, type Paginated, withListParams } from '@/lib/list-query';

// 관리자 계정 메뉴 API (ADR-0015). 계정은 서비스 공통이라 /admin/accounts 하나를 두 서비스가 같이 쓴다.
// 응답에는 비밀번호(해시)가 없다.

/** 새 비밀번호 최소 길이 (백엔드·create-admin 스크립트와 같다) */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_PASSWORD_MAX_LENGTH = 128;

export type AdminAccount = {
  id: string;
  email: string;
  name: string;
  /** ADMIN_SERVICES 순서. 하나 이상 */
  services: AdminService[];
  /** 로그인 잠금 중 */
  locked: boolean;
  createdAt: string;
  /** 푸시를 받을 서비스(관리자별, ADR-0027). 권한 있는 서비스 중 켠 것. 처음엔 모두 */
  pushServices: AdminService[];
  /** 이 관리자가 푸시를 켠 기기 수(기기 자체는 보이지 않는다) */
  pushDeviceCount: number;
  /** 푸시 알림를 마지막으로 바꾼 시각·사람. 바꾼 적이 없으면 null */
  pushUpdatedAt: string | null;
  pushUpdatedBy: { id: string; name: string } | null;
};

export type AdminAccountInput = {
  email: string;
  name: string;
  /** 임시 비밀번호 */
  password: string;
  services: AdminService[];
};

const PATH = 'accounts';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

function accountPath(id: string, rest = ''): string {
  return `${PATH}/${encodeURIComponent(id)}${rest}`;
}

async function sendJson<T>(path: string, method: string, body?: unknown): Promise<T> {
  const response = await requestAdminApi(path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: JSON_HEADERS,
    method,
  });

  return (await response.json()) as T;
}

async function send(path: string, method: string, body?: unknown): Promise<void> {
  await requestAdminApi(path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: JSON_HEADERS,
    method,
  });
}

export async function listAdminAccounts(query: ListQuery): Promise<Paginated<AdminAccount>> {
  const response = await requestAdminApi(withListParams(PATH, query));

  return (await response.json()) as Paginated<AdminAccount>;
}

export async function getAdminAccount(id: string): Promise<AdminAccount> {
  const response = await requestAdminApi(accountPath(id));

  return (await response.json()) as AdminAccount;
}

/** 이메일이 겹치면 AdminApiError(409), 입력이 틀리면 400 */
export function createAdminAccount(input: AdminAccountInput): Promise<AdminAccount> {
  return sendJson(PATH, 'POST', input);
}

export function renameAdminAccount(id: string, name: string): Promise<AdminAccount> {
  return sendJson(accountPath(id), 'PATCH', { name });
}

/**
 * 서비스 권한을 통째로 바꾼다. currentService는 지금 보고 있는 백오피스 서비스로,
 * 자기 계정에서 이 권한을 빼면 409.
 */
export function replaceAdminAccountServices(
  id: string,
  services: AdminService[],
  currentService: AdminService,
): Promise<AdminAccount> {
  return sendJson(accountPath(id, '/services'), 'PUT', { currentService, services });
}

/**
 * 한 관리자의 서비스 하나 푸시 받기 켜기·끄기(ADR-0027). 본인·다른 관리자 모두 같은 API.
 * 그 계정에 그 서비스 권한이 없으면 AdminApiError(400), 계정이 없으면 404.
 */
export function setAdminAccountPushService(
  id: string,
  service: AdminService,
  enabled: boolean,
): Promise<AdminAccount> {
  return sendJson(accountPath(id, `/push-settings/${service}`), 'PUT', { enabled });
}

/** 비밀번호 재설정. 그 계정의 로그인(세션)은 모두 끊긴다. 자기 계정이면 409 */
export function resetAdminAccountPassword(id: string, password: string): Promise<void> {
  return send(accountPath(id, '/password'), 'POST', { password });
}

export function unlockAdminAccount(id: string): Promise<AdminAccount> {
  return sendJson(accountPath(id, '/unlock'), 'POST');
}

/** 계정 삭제(되돌릴 수 없음). 자기 자신이면 409 */
export function deleteAdminAccount(id: string): Promise<void> {
  return send(accountPath(id), 'DELETE');
}

/** 내 비밀번호 바꾸기. 현재 비밀번호가 틀리면 AdminApiError(400). 지금 로그인은 유지된다. */
export function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  return send('auth/password', 'POST', { currentPassword, newPassword });
}

/** 받는 푸시 서비스를 · 로 이은 글. 없으면 '안 받음' (계정 목록 모바일 카드 한 줄) */
export function formatPushServices(pushServices: readonly AdminService[]): string {
  return pushServices.length === 0
    ? '안 받음'
    : pushServices.map((service) => ADMIN_SERVICE_LABELS[service]).join('·');
}

/** 지금 서비스의 계정 메뉴 주소 */
export function accountsPath(service: AdminService, rest = ''): string {
  return `/${service}/accounts${rest}`;
}

/** ISO 일시 → 2026.11.29 (한국 날짜) */
const seoulDateFormatter = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'Asia/Seoul',
  year: 'numeric',
});

export function formatAccountDate(isoDateTime: string): string {
  return seoulDateFormatter.format(new Date(isoDateTime)).replaceAll('-', '.');
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 주소의 계정 ID. 형식이 틀리면 null */
export function parseAccountId(value: string): string | null {
  return UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}
