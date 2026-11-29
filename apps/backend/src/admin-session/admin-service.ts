/// 백오피스 서비스. 값은 PostgreSQL 스키마 이름, 백오피스 경로(/choidolsang, /goodplace),
/// 관리자 권한 enum(admin.admin_service)과 같다. 이 순서가 "권한 있는 첫 서비스"의 기준이다.
export const ADMIN_SERVICES = ['choidolsang', 'goodplace'] as const;

export type AdminService = (typeof ADMIN_SERVICES)[number];

export function isAdminService(value: unknown): value is AdminService {
  return typeof value === 'string' && (ADMIN_SERVICES as readonly string[]).includes(value);
}

/// 서비스 목록을 ADMIN_SERVICES 순서로 정리한다(중복·모르는 값은 뺀다).
export function sortAdminServices(services: readonly string[]): AdminService[] {
  return ADMIN_SERVICES.filter((service) => services.includes(service));
}
