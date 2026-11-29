import type { Metadata } from 'next';
import { AccountListPage } from '@/components/admin-account-pages';

export const metadata: Metadata = {
  title: '계정 | 굿플레이스',
};

export default function GoodplaceAccountsPage() {
  return <AccountListPage />;
}
