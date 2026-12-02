'use client';

import { AccountLockBadge, AccountServiceTags, SelfTag } from '@/components/admin-account-parts';
import { type ListColumn, ListTable } from '@/components/list-table';
import {
  type AdminAccount,
  accountsPath,
  formatAccountDate,
  formatPushServices,
  listAdminAccounts,
} from '@/lib/admin-accounts-api';
import { useCurrentAdmin } from '@/lib/current-admin';

const COLUMNS: ListColumn<AdminAccount>[] = [
  // 첫 열은 ListTable이 rowLink로 그린다(이름 + '나' 태그).
  { key: 'name', label: '이름', render: () => null, sortField: 'name' },
  {
    key: 'email',
    label: '이메일',
    render: (account) => <span className="whitespace-nowrap">{account.email}</span>,
    sortField: 'email',
  },
  {
    key: 'services',
    // 푸시를 받는지는 보기만 한다. 바꾸기는 상세의 '푸시 알림'에서(행 전체가 상세 링크라 스위치를 두지 않는다).
    label: '서비스 권한 · 푸시',
    render: (account) => (
      <AccountServiceTags pushServices={account.pushServices} services={account.services} />
    ),
  },
  {
    key: 'status',
    label: '상태',
    render: (account) => <AccountLockBadge locked={account.locked} />,
  },
  {
    firstOrder: 'desc',
    key: 'createdAt',
    label: '만든 날짜',
    render: (account) => (
      <span className="whitespace-nowrap tabular-nums">{formatAccountDate(account.createdAt)}</span>
    ),
    sortField: 'createdAt',
  },
];

// 계정 목록 (ADR-0015). 두 서비스 백오피스 모두 같은 전체 관리자 계정을 보여 준다.
export function AdminAccountTable() {
  const { admin, service } = useCurrentAdmin();

  return (
    <ListTable
      addLink={{ href: accountsPath(service, '/new'), label: '새 계정' }}
      columns={COLUMNS}
      defaultSort={{ field: 'createdAt', order: 'desc' }}
      emptyText="아직 계정이 없습니다."
      load={listAdminAccounts}
      minWidth="48rem"
      mobileCard={(account) => ({
        badges: <AccountLockBadge locked={account.locked} />,
        details: [`푸시 ${formatPushServices(account.pushServices)}`],
        meta: account.email,
        title: (
          <>
            {account.name}
            {account.id === admin.id ? (
              <>
                {' '}
                <SelfTag />
              </>
            ) : null}
          </>
        ),
      })}
      rowLink={(account, listQuery) => ({
        extra: account.id === admin.id ? <SelfTag /> : null,
        href: accountsPath(service, `/${account.id}${listQuery}`),
        isName: true,
        label: `계정 ${account.name} 상세 보기`,
        text: account.name,
      })}
      searchFields={[
        { label: '이름', value: 'name' },
        { label: '이메일', value: 'email' },
      ]}
      title="계정"
      unit="개"
    />
  );
}
