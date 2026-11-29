'use client';

import { createContext, useContext } from 'react';
import type { AdminProfile, AdminService } from '@/lib/admin-auth-api';

export type CurrentAdmin = {
  /** 로그인한 관리자 */
  admin: AdminProfile;
  /** 지금 보고 있는 백오피스 서비스 */
  service: AdminService;
  /** 내 이름·권한이 바뀌었을 때 다시 불러온다 (헤더 이름 등) */
  refresh: () => Promise<void>;
};

// AdminServiceGate가 확인한 로그인 관리자를 화면에 내려 준다. 계정 메뉴의 '나' 표시 등에 쓴다.
export const CurrentAdminContext = createContext<CurrentAdmin | null>(null);

export function useCurrentAdmin(): CurrentAdmin {
  const value = useContext(CurrentAdminContext);

  if (!value) {
    throw new Error('useCurrentAdmin must be used inside AdminServiceGate');
  }

  return value;
}
