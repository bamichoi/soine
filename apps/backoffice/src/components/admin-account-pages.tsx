import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AdminAccountDetailView } from '@/components/admin-account-detail';
import { AdminAccountForm } from '@/components/admin-account-form';

import { AdminAccountTable } from '@/components/admin-account-table';
import { BackToListLink } from '@/components/back-to-list-link';
import { PageHead } from '@/components/page-parts';
import { accountsPath, parseAccountId } from '@/lib/admin-accounts-api';
import type { AdminService } from '@/lib/admin-auth-api';

// 계정 메뉴 화면 (ADR-0015). /choidolsang/accounts, /goodplace/accounts 가 같은 화면을 쓴다.

export function AccountListPage() {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">계정</h1>
      <Suspense>
        <AdminAccountTable />
      </Suspense>
    </div>
  );
}

export function AccountNewPage({ service }: { service: AdminService }) {
  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">계정</h1>
      <div className="max-w-4xl">
        <div className="mb-2 md:hidden">
          <Suspense>
            <BackToListLink href={accountsPath(service)} keepQuery={false} />
          </Suspense>
        </div>
        <PageHead title="새 계정" />
        <AdminAccountForm />
      </div>
    </div>
  );
}

export async function AccountDetailPage({
  service,
  params,
}: {
  service: AdminService;
  params: Promise<{ id: string }>;
}) {
  const id = parseAccountId((await params).id);

  if (!id) {
    notFound();
  }

  return (
    <div className="p-4 md:px-8 md:pt-2 md:pb-8">
      <h1 className="sr-only">계정</h1>
      <div className="max-w-4xl">
        <div className="mb-2 md:hidden">
          <Suspense>
            <BackToListLink href={accountsPath(service)} />
          </Suspense>
        </div>
        <AdminAccountDetailView id={id} />
      </div>
    </div>
  );
}
