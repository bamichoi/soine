import type { Metadata } from 'next';
import { AdminLoginForm } from '@/components/admin-login-form';
import { ThemeMenu } from '@/components/theme-menu';
import { isAdminService } from '@/lib/admin-auth-api';

export const metadata: Metadata = {
  title: '로그인 | Soine Backoffice',
};

type LoginPageProps = {
  searchParams: Promise<{ service?: string | string[] }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { service } = await searchParams;
  // ?service= 가 있으면 그 탭을 고른 채로 열고, 이미 로그인했으면 그 서비스로 보낸다(권한이 없으면 권한 있는 첫 서비스).
  const requestedService = isAdminService(service) ? service : null;

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="fixed top-4 right-4">
        <ThemeMenu size="md" />
      </div>
      <section className="w-full max-w-sm rounded-xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-(--shadow-xs)">
        <header className="mb-6">
          <p className="mb-3 text-3xl font-bold tracking-tight text-[var(--brand)]">소이네</p>
          <h1 className="text-xl font-semibold">관리자 로그인</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            비즈니스를 선택하고 관리자 계정으로 로그인해 주세요.
          </p>
        </header>
        <AdminLoginForm requestedService={requestedService} />
      </section>
    </main>
  );
}
