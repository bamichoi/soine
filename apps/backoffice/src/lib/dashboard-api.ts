import { requestAdminApi } from '@/lib/admin-auth-api';
import type { ChoidolsangDashboard, GoodplaceDashboard } from '@/lib/dashboard';

// 대시보드 API (packages/api-contract/openapi.yaml, Issue #67). 화면 하나에 요청 하나.

export async function getChoidolsangDashboard(): Promise<ChoidolsangDashboard> {
  const response = await requestAdminApi('choidolsang/dashboard');

  return (await response.json()) as ChoidolsangDashboard;
}

export async function getGoodplaceDashboard(): Promise<GoodplaceDashboard> {
  const response = await requestAdminApi('goodplace/dashboard');

  return (await response.json()) as GoodplaceDashboard;
}
