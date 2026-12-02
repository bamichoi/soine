'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';

import {
  AdminApiError,
  type AdminProfile,
  type AdminService,
  getCurrentAdmin,
  logoutAdmin,
  pickAdminService,
} from '@/lib/admin-auth-api';
import { ADMIN_MENUS } from '@/lib/admin-menu';
import { CurrentAdminContext } from '@/lib/current-admin';

type AdminServiceGateProps = {
  service: AdminService;
  children: ReactNode;
};

// 로그인했고 이 서비스 권한이 있는지 확인한 뒤에만 화면을 보여준다 (ADR-0014 결정 6).
// - 로그인 안 됨(401): /login?service=<이 서비스>
// - 이 서비스 권한 없음: 권한 있는 첫 서비스의 첫 화면(권한 없음 화면은 두지 않는다)
// 실제 접근 제어는 백엔드가 강제하며(업무 API는 403), 이 컴포넌트는 화면 이동(UX)만 담당한다.
export function AdminServiceGate({ service, children }: AdminServiceGateProps) {
  const router = useRouter();
  const loginPath = `/login?service=${service}`;
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    let isActive = true;

    getCurrentAdmin()
      .then((profile) => {
        if (!isActive) {
          return;
        }

        if (profile.services.includes(service)) {
          setAdmin(profile);
          return;
        }

        const target = pickAdminService(profile.services);
        router.replace(target ? `/${target}` : loginPath);
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }

        if (error instanceof AdminApiError && error.status === 401) {
          router.replace(loginPath);
          return;
        }

        setErrorMessage('관리자 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
      });

    return () => {
      isActive = false;
    };
  }, [router, service, loginPath]);

  // 내 이름이나 권한을 바꾼 뒤 다시 불러온다. 지금 서비스 권한이 없어졌으면 위와 같이 옮긴다.
  const refresh = useCallback(async () => {
    try {
      const profile = await getCurrentAdmin();

      if (profile.services.includes(service)) {
        setAdmin(profile);
        return;
      }

      const target = pickAdminService(profile.services);
      router.replace(target ? `/${target}` : loginPath);
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 401) {
        router.replace(loginPath);
      }
    }
  }, [router, service, loginPath]);

  async function handleLogout() {
    setIsLoggingOut(true);

    try {
      // 세션이 하나라 두 서비스 모두 로그아웃된다.
      await logoutAdmin();
    } finally {
      router.replace(loginPath);
    }
  }

  if (errorMessage) {
    return (
      <p className="p-8 text-sm text-[var(--error)]" role="alert">
        {errorMessage}
      </p>
    );
  }

  if (!admin) {
    return <p className="p-8 text-sm text-[var(--muted)]">로그인 정보를 확인하고 있습니다.</p>;
  }

  return (
    <AdminShell
      adminId={admin.id}
      adminName={admin.name}
      isLoggingOut={isLoggingOut}
      menuItems={ADMIN_MENUS[service]}
      onLogout={handleLogout}
      service={service}
      services={admin.services}
    >
      <CurrentAdminContext value={{ admin, refresh, service }}>{children}</CurrentAdminContext>
    </AdminShell>
  );
}
